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
