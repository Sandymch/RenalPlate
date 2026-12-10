# Singapore GPU model service

Terraform in this root owns the IAM-protected Cloud Run service in
`asia-southeast1`, its FastAPI invoker grant, and the existing weights-bucket
reader grant. The service uses one NVIDIA L4 per instance, 4 vCPU, 16 GiB
RAM, min 0, max 1, concurrency 1, and a 180-second request timeout.
The checkpoint and processor load offline from the image.

| Purpose | Revision | Registry digest |
| --- | --- | --- |
| Production | `renalplate-model-serving-boundary-sg-registry` | `sha256:32e00874771c3d2c9fe588934231062c17ee9685ecf8925139a0d7bf66970b95` |
| Rollback A | `renalplate-model-rollback-sg-registry` | `sha256:28d29b20b28ef859f86a3ed4ab245fcd76148db485068ee13c793900dcdf9a1e` |

Cloud Run resolved the production linux/amd64 manifest to
`sha256:ecacfbeea5a937c83d9e1e1b1038747a5a41faf2aa8e8ff1ed21a65a48cd2fd6`.
FastAPI uses `https://renalplate-model-i4tw7ngntq-as.a.run.app` for both the
model origin and IAM audience. The runtime invoker is
`renalplate-backend@project-cf7216ca-4949-4861-9d5.iam.gserviceaccount.com`.
Firebase Auth and Firestore use project `renalplate-ff553`.
See the [FastAPI Singapore migration runbook](../backend-cpu/README.md#singapore-migration)
for the parallel backend rollout and its Firestore, Registry, and bucket dependencies.

## Build, plan and rollback

Build from the repository root with the production Dockerfile. It layers
the prompt and single-photo index handling onto the immutable A image. The
baked-checkpoint and processor Dockerfiles document the retained base-image
chain. The CPU checkpoint image used by that chain is a build artifact.

```powershell
docker build --platform linux/amd64 -f infra/model-service/Dockerfile.serving-boundary -t renalplate-model:serving-boundary model-service
terraform '-chdir=infra/model-service' init
terraform '-chdir=infra/model-service' plan -out=production.tfplan
terraform '-chdir=infra/model-service' show -no-color production.tfplan
```

Use the existing Terraform state, review the plan, and apply the saved plan
only after checking production image, IAM and traffic. The checked-in defaults
and example pin the production image. Local variable files can override that
pin. Update `image` and `revision` together for the next release.
For a new release, test a zero-production-traffic tagged revision before
routing requests. Keep the prior Ready revision and its image for rollback.

Execute this command only to restore A:

```powershell
gcloud run services update-traffic renalplate-model --project=project-cf7216ca-4949-4861-9d5 --region=asia-southeast1 --to-revisions=renalplate-model-rollback-sg-registry=100
```

## Acceptance and known limits

- Five real photos returned HTTP 200 on the release candidate and passed the
  FastAPI response schema, including null and numeric `estimatedGrams` ranges,
  `portionUncertainty`, and service-assigned `photoIndex: 0`. The Indonesian
  bento had failed in the diagnostic version because the model supplied a
  nonzero index after valid JSON generation. The production release returned
  five candidates for that photo.
- The signed-in browser test uploaded a photo, renamed the candidate to
  `Stir-fried noodles (QA)`, entered 150 g, reviewed and saved it, then reloaded
  and reopened the record. The edited name and portion persisted. Energy and
  protein stayed blank. Authenticated model health returned 200, anonymous
  model access returned 403, and FastAPI health returned 200.
- The zero-traffic experiments found that forcing named ingredient categories
  splits mixed dishes. Boundary-based wording kept fried rice together but
  still missed or grouped components in complex bentos. A five-photo paired
  hint test improved one salad grouping, with no regression on three correct
  baselines. Whole-meal duplication, missed dishes, and overconfident species
  and sauce claims remain. The release uses no serving-style hint and requires
  user review. Weight accuracy was outside the acceptance check.

## Retired infrastructure

Only the production revision and Ready rollback A remain on the Singapore
service. The tagged diagnostics, their batch job, and the two older GPU
revisions were retired. Diagnostic photo objects are absent from the active
bucket listing. The shared weights bucket, kept build inputs, and production
IAM bindings remain in place. The separate [CPU](../model-service-cpu/README.md)
and [VM](../model-service-vm/README.md) state files were retained after
their Terraform-managed resources were removed. A CPU or VM fallback now
requires a new deployment. The one-command rollback in this runbook remains
within the Singapore GPU service.

## Singapore Registry

The target repository is
`asia-southeast1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images`.
The migration copies the pinned production FastAPI and GPU images, rollback A,
and the four packaged checkpoint and GPU build inputs. Compare the registry
digest and the linux/amd64 manifest digest on both sides before deploying.
Keep the US repository while an active revision or a retained rollback path
still refers to it.

The three GPU Dockerfiles default to the Singapore Registry. Set `--build-arg REGISTRY=<target repository>`
to build against the Singapore copies. Each base image still pins its original
digest. Plan the Singapore FastAPI image change with `singapore_backend_image`
in the backend Terraform root. It keeps the US FastAPI image input separate.
Plan the GPU image change in this root with the Singapore `image` URL and a
new `revision` name. Review both saved plans before applying any live change.

### Public test photos

- [Grilled chicken lunch box of Origin Bento by 毒島みるく](https://commons.wikimedia.org/wiki/File:Grilled_chicken_lunch_box_of_Origin_Bento.jpg), CC0 1.0.
- [Fried rice by ProjectManhattan](https://commons.wikimedia.org/wiki/File:Fried_rice.jpg), CC BY-SA 3.0 as listed on the file page.
- [Sanma, miso soup and rice by jetalone](https://commons.wikimedia.org/wiki/File:Sanma,_miso_soup_and_rice_by_jetalone.jpg), CC BY 2.0.
- [Bento box from a grocery store by Dllu](https://commons.wikimedia.org/wiki/File:Bento_box_from_a_grocery_store.jpg), CC BY-SA 4.0. Resized to 1600 × 1214 for upload.
- [Rice box bento in Indonesia by Bajinra](https://commons.wikimedia.org/wiki/File:Rice_box_bento_in_Indonesia.jpg), CC BY-SA 4.0.
