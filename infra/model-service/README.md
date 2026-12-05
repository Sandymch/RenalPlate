# RenalPlate model service infrastructure

This Terraform root manages the Cloud Run v2 GPU service in `asia-southeast1` and
additive IAM members. It references the existing runtime service account,
weights bucket, repository and pinned image. The bucket and Artifact Registry
are managed elsewhere. The root leaves project API enablement to the project
operator.

| Terraform address | Ownership |
| --- | --- |
| `google_cloud_run_v2_service.model` | Cloud Run GPU service, including the revision template and service-wide scaling. |
| `google_storage_bucket_iam_member.runtime_weights` | The single unconditional `roles/storage.objectViewer` binding for the runtime identity on the weights bucket. |
| `google_cloud_run_v2_service_iam_member.backend_invoker` | One additive `roles/run.invoker` grant per configured backend service account. The default set is empty. |
| `data.google_service_account.runtime` | Read-only lookup of the existing runtime account. |

The service uses IAM invoker checks and grants no public principals. Ingress
is intentionally `INGRESS_TRAFFIC_ALL`, so the service URL is reachable from
the internet. IAM authenticates the caller separately from network ingress.
Existing IAM grants, including inherited grants, are outside the scope of this
root. Review effective invocation permissions before using an existing service.
If a backend is later authorized, add its service account email to
`backend_invoker_service_accounts`. Coordinate ownership before adopting a
grant already managed elsewhere.
This root owns the `renalplate-backend` invoker member on `renalplate-model`.
`infra/backend-cpu` owns the separate invoker member on `renalplate-model-cpu`.
Keep the CPU member so FastAPI can route back to the CPU service.

## Check existing resources

The operator needs access to read the project resources and Terraform needs
Application Default Credentials (ADC). An active gcloud CLI login alone does
not establish ADC. Run commands with the intended account and project without
changing the global gcloud settings.

From the repository root in PowerShell:

```powershell
Set-Location infra/model-service
if (-not (Test-Path -LiteralPath 'terraform.tfvars')) {
  Copy-Item terraform.tfvars.example terraform.tfvars -ErrorAction Stop
}
terraform init -backend=false
terraform fmt -check
terraform validate

$projectId = 'project-cf7216ca-4949-4861-9d5'
$region = 'asia-southeast1'
$service = 'renalplate-model'
$bucket = "${projectId}-models"
$runtime = "${service}@${projectId}.iam.gserviceaccount.com"

gcloud run services describe $service --project=$projectId --region=$region --format='value(metadata.name,status.url)'
gcloud iam service-accounts describe $runtime --project=$projectId --format='value(email,disabled)'
gcloud storage buckets describe "gs://$bucket" --project=$projectId --format='value(name,location)'
gcloud storage ls "gs://$bucket/qwen3-vl-4b/config.json" --project=$projectId
gcloud artifacts repositories describe renalplate-images --project=$projectId --location=$region --format='value(name,format)'
gcloud services list --enabled --project=$projectId --filter='config.name=(run.googleapis.com storage.googleapis.com artifactregistry.googleapis.com iam.googleapis.com)' --format='value(config.name)'

$policy = gcloud storage buckets get-iam-policy "gs://$bucket" --project=$projectId --format=json | ConvertFrom-Json
$policy.bindings |
  Where-Object { $_.role -eq 'roles/storage.objectViewer' -and $_.members -contains "serviceAccount:$runtime" } |
  Select-Object role, condition
```

If `terraform.tfvars` already exists, skip the copy and review it. Distinguish
a confirmed missing resource from an authorization or network error. If the
runtime account is missing, an authorized operator must first create the
account named `renalplate-model` in the stated project. The Terraform data
source will then resolve it. The bucket reader member below is its only grant
in this root. A later deployer must be able to attach that runtime identity
(`iam.serviceAccounts.actAs`). No service account keys are needed. If a
required API is missing, coordinate enablement with the project owner.

## Adopt resources before planning

Use the existing owning state if a resource is already managed by Terraform.
For unmanaged resources, confirm the destination state first and import each
matching resource once. These conditional commands are for a separately
authorized state adoption.

- The bucket already has the unconditional reader member for the model runtime.
  For a new local state, import that member before the first plan:

  ```powershell
  terraform import google_storage_bucket_iam_member.runtime_weights "b/$bucket roles/storage.objectViewer serviceAccount:$runtime"
  ```

- If the service exists at the time you recheck, import it using the full v2 ID:

  ```powershell
  terraform import google_cloud_run_v2_service.model "projects/$projectId/locations/$region/services/$service"
  ```

  Review any proposed changes to the revision, traffic, ingress and IAM checks
  after import. A confirmed absent service needs no import. A conditional
  bucket grant has different semantics and must be reviewed before adoption.

After verifying ownership and existing resources, use `terraform state list`
and run:

```powershell
terraform plan -out=model-service.tfplan
terraform show -no-color model-service.tfplan
```

For an absent service and the existing bucket grant imported, the expected
release plan adds one Cloud Run service and one GPU service invoker member.
The bucket reader remains owned by this root and is used by the CPU service's
mount. Review the plan for replacements, deletions, or unexpected IAM changes.

## State and retirement

This root uses local state. Keep one designated operator and a single working
state lineage. Separate checkouts with separate local state files cannot
coordinate locks. Back up `terraform.tfstate` after each authorized state
change to restricted, encrypted storage. Keep the backup outside version
control and retain it with the configuration revision that produced it. A
lost state can leave a billable service running and can make Terraform propose
a duplicate create. Locate the owning state or import the existing resources
before continuing. Treat plans and backups as restricted files. Commit the
provider lock file and the non-secret example settings.

The service has both provider deletion protection and Terraform
`prevent_destroy`. To retire it in a separately authorized change, keep the
resource block, set `deletion_protection = false`, and apply that reviewed
protection change first. Then remove `prevent_destroy` in a separate reviewed
change before planning deletion. Check invoker grants and whether the bucket
reader member should remain before approving any removals. The bucket,
repository, runtime account and shared APIs have separate owners and are
outside this deletion scope.

## Capacity, billing and compatibility

The service uses a single NVIDIA L4, 4 vCPU, 16 GiB RAM, Gen2 and
instance-based billing. The service-level autoscaler has a minimum of zero and
a maximum of one across revisions receiving traffic. Concurrency is one.
Running instances can incur charges while idle before scaling to zero. The
maximum instance setting is a scaling limit and Cloud Run can temporarily
exceed it under some conditions. GPU zonal redundancy is disabled. Bucket
storage, object reads and Artifact Registry storage are separate costs.
See [Cloud Run maximum instances](https://cloud.google.com/run/docs/configuring/max-instances)
and [Cloud Run billing](https://cloud.google.com/run/docs/configuring/billing-settings).

`Dockerfile.baked` reuses the pinned CUDA/FP16 runtime and copies the exact
packaged checkpoint used by CPU revision `renalplate-model-cpu-00004-756`.
The container uses the injected `PORT` (8080) and starts one Uvicorn worker.
The offline loader reads the checkpoint from `/opt/baked-models/qwen3-vl-4b`
in the image. The GPU revision has no GCS FUSE volume.

The Singapore release adds the CUDA 12.8 `torchvision` wheel through
`Dockerfile.baked-processor`. The build checks that `AutoProcessor` can load
the packaged checkpoint offline as the runtime user.

### Singapore meal-photo acceptance, 2026-12-05

The signed-in request returned HTTP 200 and its candidate reached the food
editor. Chrome Network recorded 38.89 s and the original response reported
`meta.inferenceSeconds = 33.16`. Cloud Run recorded 36.16 s at FastAPI and
33.58 s at the Singapore GPU model revision `renalplate-model-00002-hv6`.
The earlier CPU request's 816.72 s makes the browser GPU observation about
21 times shorter as a preliminary comparison. The measurement points and
instance startup conditions differ.

The editor showed a suggested name and left serving, energy and protein
for the user. The model returned one candidate for the entire meal even
though its description listed separate foods. Future nutrition mapping
should present identifiable foods separately, retain alternate candidates
for uncertain items, and use the user's confirmations before estimating
nutrition. The mixed meal name alone does not provide precise nutrition.

The Review and save regression suite passed with a recognition test double,
including saving without photo data. The user chose to leave this meal unsaved
because the recognition flow did not offer a protein estimate. Live Review and
save acceptance for this meal remains pending that product change.

#### Prompt refinement retest, 2026-12-05

Sandy confirmed that both deployment tests used `chicken-rice-bento.jpg`,
the first photo in the November 21 Colab report. Prompt D in that report
returned five items for this photo. The deployment retest returned HTTP 200
in 37.29 s in Chrome Network, compared with 38.89 s for the deployment
baseline. The response reported `meta.inferenceSeconds = 31.10`, compared
with 33.16 s for the deployment baseline. The Colab and deployment runs
used different environments and measurement boundaries.

The API response and editor both showed one candidate, `Chicken teriyaki rice bowl`, for
the whole meal. Its description asserted teriyaki sauce and beef without
expressing uncertainty, and both candidate and uncertainty arrays were
empty. The visible components remained grouped and no
duplicate whole-meal and component entries appeared. The candidate still
required confirmation, with amount, energy and protein unfilled. This
test did not demonstrate the intended separation or uncertainty handling.

#### Distinct-food wording A/B, 2026-12-05

Both authenticated requests uploaded the original `chicken-rice-bento.jpg`
directly to the Singapore model service. The image SHA-256 was
`bd589415264ac62a7bf1cfd0a1688f1ee0a626d19c8439ff51008e4fe891f6a4`.
The two revision specs matched apart from the image. B reused all A image
layers and added only `/app/prompt.txt`, changing the three separation and
deduplication rules from distinguishable servings to distinct visible foods.

| Version | Revision | Image digest | HTTP | Inference | Client total |
| --- | --- | --- | ---: | ---: | ---: |
| A | `renalplate-model-00003-dbj` | `sha256:28d29b20b28ef859f86a3ed4ab245fcd76148db485068ee13c793900dcdf9a1e` | 200 | 32.84 s | 59.95 s |
| B | `renalplate-model-ab-distinct-7ffbbd` | `sha256:c718eb48e1c992ab7b5f6e3443d72d77cf80c2b67ef39260237dcdb8bf798a74` | 200 | 40.43 s | 43.50 s |

Both returned one whole-meal item and described the rice, two meat portions,
egg and salad within it. Neither duplicated entries. Both asserted beef and
teriyaki with empty alternative and uncertainty lists, and left estimated
grams null. This one-photo comparison did not demonstrate better separation
or uncertainty handling. Client totals include upload and service overhead,
and the two requests did not control instance warm-up.

A serves 100% of production traffic. B has zero production traffic and is
reachable via the IAM-protected `ab-distinct` revision tag. If traffic is
later moved, restore A with the following command:

```powershell
gcloud run services update-traffic renalplate-model --project=project-cf7216ca-4949-4861-9d5 --region=asia-southeast1 --to-revisions=renalplate-model-00003-dbj=100
```

#### November 21 prompt D diagnostic, 2026-12-05

Revision `renalplate-model-diag-prompt-d` used image digest
`sha256:2ef413620c29743b4bbfa8f7f8f1c27c30206b066b1248ced8c208f349efc865`.
It served zero production traffic. The IAM-protected `diag-prompt-d` tag
exposed `/diagnostics/prompt-d/recognize`, where the model output was validated
against the five original fields without changing the production schema.
The run used prompt D verbatim, the same original image verified by SHA-256,
and the same inference settings and revision spec apart from the image.

The diagnostic returned HTTP 200 in 44.39 s, with 41.32 s of inference.
It listed chicken, sliced meat and salad with egg as three candidates.
Rice had no separate item and was mentioned in both meat descriptions.
The egg remained grouped with the salad. The response still asserted teriyaki
and beef, with empty alternative and uncertainty arrays. This comparison
changed the full prompt and its output fields together, so it cannot isolate
which change led to partial separation on this photo.

#### Prompt D with two additional rules, 2026-12-05

Revision `renalplate-model-diag-two-rules` used image digest
`sha256:1ca55a9c825f6f1a04131b15aacc8d3f0414c5414a737bbe439c892100be876a`
and served zero production traffic via the IAM-protected diagnostic tag.
The image comparison verified that only the two requested rules were added
to C's prompt. The diagnostic schema and other revision settings matched C.

Both requests returned HTTP 200. The bento returned five items in 46.66 s
of inference and 49.86 s total. Rice, egg and salad were split into separate
items. The rice description incorrectly extended into the salad compartment,
and the salad description repeated egg yolk. The sauce was described as a
glaze, but the output still asserted beef. The fried noodles returned three
items in 20.48 s of inference and 20.87 s total. It split visible noodles,
meat and vegetables into separate entries, with the noodles description
also referring to the mixture. This did not meet the mixed-dish criterion.

#### Dish and serving boundaries, 2026-12-05

Revision `renalplate-model-diag-dish-boundary-r1` used image digest
`sha256:a5660910b4aaf9c6a0c8da97e691bb4a8cf8148b67a122ce5e4f647c0c2de810`
and served zero production traffic. The first revision hit the regional GPU
quota. The retry used the same digest and matched the preceding diagnostic
revision spec apart from the image. The prompt replaced the two separation
rules while retaining the sauce and meat wording and the diagnostic schema.

| Photo | Items | Inference | Client total | Boundary observation |
| --- | ---: | ---: | ---: | --- |
| `chicken-rice-bento.jpg` | 3 | 39.57 s | 42.71 s | Rice was included in both meat candidates. The egg was grouped with salad. |
| `fridenoodle.jpg` | 1 | 17.61 s | 18.04 s | The fried noodles stayed together as a single dish. |
| `plates.jpg` | 7 | 32.80 s | 33.01 s | Separate dishes were listed individually and the mixed stir-fry stayed together. The cup contents were speculative. |

All requests returned HTTP 200. On these photos the prompt improved the
mixed-dish boundary while losing the bento separation seen in the preceding
test. Stop tuning against the same photos and evaluate an optional user
hint for mixed dishes or separately served components on other photos.

#### Holdout serving-boundary samples

The expected serving boundaries below were marked from the photos before
running inference. Food names may vary when the portion match is clear.

| Sample | Expected boundaries | Source |
| --- | --- | --- |
| Bento | Rice, the meat-and-vegetable dish, and the small green side are independent portions. Keep the meat-and-vegetable dish together. | [Grilled chicken lunch box of Origin Bento, 毒島みるく](https://commons.wikimedia.org/wiki/File:Grilled_chicken_lunch_box_of_Origin_Bento.jpg) |
| Mixed dish | Keep the fried rice together. Its visible ingredients are mixed throughout. | [Fried rice, ProjectManhattan](https://commons.wikimedia.org/wiki/File:Fried_rice.jpg) |
| Set meal | Plate of fish, rice bowl, soup bowl, and the partly visible upper-left side are distinct. Treat the cropped back plate and drinking glass as uncertain. Keep the soup ingredients together. | [Sanma, miso soup and rice, jetalone](https://commons.wikimedia.org/wiki/File:Sanma,_miso_soup_and_rice_by_jetalone.jpg) |

For paired testing, use the same photo, prompt, schema, model and generation
settings. Add only a serving-style hint such as `The user reports that this
is a mixed dish.` or `The user reports that this meal has separately served
components.` Keep the annotations outside model input. Compare omissions,
duplicate portions and over-splitting per photo. Record unsupported meat
species and sauce names separately from the boundary score.

The existing zero-traffic `diag-dish-boundary` revision returned HTTP 200
for all three photos without a hint:

| Sample | Items | Inference | Client total | Boundary result |
| --- | ---: | ---: | ---: | --- |
| Bento | 3 | 48.02 s | 48.91 s | All three marked portions matched. The stir-fry remained together. |
| Mixed dish | 1 | 34.21 s | 35.92 s | The fried rice remained together. |
| Set meal | 5 | 27.29 s | 27.73 s | All four marked portions matched. The cropped back plate was also listed, and the glass was omitted. |

No clear boundary omission, duplicate portion or over-splitting was observed
in these three baseline cases. The set-meal soup was described as containing
noodles, which the photo does not establish. The paired arm remains pending:
the existing diagnostic route has no hint input, and deployment is paused.

#### Holdout bentos with touching or partly obscured sides

The following visual labels were recorded before inference. Packaging and
small garnishes are excluded as required food items.

| Sample | Expected boundaries | Source |
| --- | --- | --- |
| Grocery-store bento | White rice, leafy salad with tomato, fish, broccoli, round glazed main, yellow slices on top of the main, red side, egg block, and mushroom side are visible portions. Keep the salad together. Exact fillings and dressing are unconfirmed. | [Bento box from a grocery store, Dllu, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Bento_box_from_a_grocery_store.jpg). Resized to 1600 × 1214 for the diagnostic upload limit. |
| Indonesian bento | White rice, breaded cutlet, sliced meat with onion, and the mixed shredded-vegetable side are distinct portions. Keep the meat and onion together and the shredded vegetables together. A sealed condiment packet is optional and its contents are unconfirmed. | [Rice box bento in Indonesia, Bajinra, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Rice_box_bento_in_Indonesia.jpg). Original image. |

These annotations and any subsequent results apply to the isolated
`diag-dish-boundary` revision at 0% production traffic. Revision
`renalplate-model-00003-dbj` remains the production A baseline. Its acceptance
record is separate and is not updated by these tests.

| Sample | HTTP | Inference | Client total | No-hint result |
| --- | ---: | ---: | ---: | --- |
| Grocery-store bento | 200 | 55.53 s | 56.04 s | Returned nine items. Duplicated the whole bento and its components, split the salad, and omitted the glazed main, egg block and mushroom side as distinct portions. The red and yellow sides were grouped in one description and the bottom-right garnish also overlapped that area. |
| Indonesian bento | 502 | Unavailable | 40.52 s | The diagnostic returned `The model could not produce a usable result.` No candidate list was available for scoring. |

The grocery-store result meets the condition for a paired hint comparison.
The existing diagnostic route accepts photos only. A separate batch runner
can supply hints without an API or frontend change and can repeat both arms
on these photos and the original three holdouts. Track unscorable responses
separately from serving-boundary errors.

#### Serving-style hint paired batch, 2026-12-05

Cloud Run Job execution `renalplate-serving-hint-batch-jm86d` ran the ten
conditions sequentially on one L4 using the pinned dish-boundary diagnostic
image and a batch runner. Each pair used the same JPEG bytes, model,
processor, preprocessing, and generation parameters. The hinted arm only
appended the serving-style sentence documented above. The model saw no
annotation, food name, or expected item count. Conditions alternated order
across samples. Times below measure local generation inside the job.

| Sample | Without hint | With hint | Boundary comparison |
| --- | --- | --- | --- |
| Grilled-chicken bento | 3 items, 46.14 s | 3 items, 45.86 s | Both matched the three portions and kept the mixed main together. |
| Fried rice | 1 item, 32.02 s | 1 item, 31.91 s | Both kept the dish together. |
| Fish set meal | 5 items, 25.67 s | 5 items, 24.41 s | Both kept the marked servings and the partly visible back plate as independent entries. The soup stayed whole. |
| Grocery-store bento | 9 items, 53.72 s | 7 items, 47.60 s | The hint merged tomato and greens into one salad and removed the overlapping garnish entry. Both duplicated the whole bento and its components and omitted distinct portions, including the glazed main, egg block and mushroom side. |
| Indonesian bento | Output failure | Output failure | Neither arm yielded candidates to score. |

The first three samples showed no serving-boundary regression. The hint
helped one case but did not resolve the omissions or whole-meal duplication.
The Indonesian bento reached EOS in both arms at 299 and 315 generated
tokens, below the 1536-token limit. Replaying both arms in execution
`renalplate-serving-hint-batch-z74p4` located both exceptions at the post-schema
single-photo check in `inference.py:102`, which rejects nonzero `photoIndex`.
These results apply to the isolated job. Production A continued serving 100%
of model-service traffic. No frontend changes or hint API were deployed.

The 180-second request timeout is separate from the startup probe. The TCP
probe attempts every five seconds with a one-second attempt timeout and 48
failures, giving a nominal 240-second startup budget. Uvicorn opens the
listening port after application startup has loaded the model.

Terraform schema and validation do not exercise the Cloud Run API or the
container. Before a later deployment, verify the non-zonally-redundant L4
quota in `asia-southeast1`, usable weight files and image platform. After
authorization, measure weight load time from the image, startup probe success,
RAM and VRAM usage with the pinned digest, and request latency. After the GPU
revision is Ready and rejects anonymous invocations, set both FastAPI's model
URL and audience to this root's `service_uri` output in a separate backend
rollout. Keep the CPU URL as the rollback target for both settings. Verify one
authorized photo through the signed-in FastAPI route before saving any draft.
