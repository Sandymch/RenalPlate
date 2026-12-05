# FastAPI on Cloud Run

## Singapore production

The production FastAPI service runs in `asia-southeast1` at
`https://renalplate-backend-i4tw7ngntq-as.a.run.app`. Use the
`singapore_backend_uri` Terraform output for `VITE_API_BASE_URL`. Sign in with
the Firebase web app in `renalplate-ff553`, whose default Firestore database
also runs in Singapore. The fresh database started without an import.

FastAPI loads its pinned image from the Singapore `renalplate-images`
repository. The Cloud Run GPU origin and IAM audience are both
`https://renalplate-model-i4tw7ngntq-as.a.run.app`. The GPU checkpoint loads
offline from the image, with a rebuild copy in the Singapore
`project-cf7216ca-4949-4861-9d5-models-sg` bucket.

The legacy US FastAPI service was retired after the Singapore cutover.
`retain_us_backend` defaults to false. Keep the shared backend runtime account
and the Singapore Firebase IAM grants. For GPU recovery, use the tested
[Singapore model rollback](../model-service/README.md#build-plan-and-rollback).

Verify health, CORS, Firebase sign-in, Firestore read/write, and live photo
recognition after updating the frontend configuration. For save/reopen
acceptance, verify the record after reloading and record the data source used.

## Runtime IAM

Principal `renalplate-backend@project-cf7216ca-4949-4861-9d5.iam.gserviceaccount.com`
receives the following grants.

| Scope | Grant | Purpose |
| --- | --- | --- |
| Cloud Run service `renalplate-model` | `roles/run.invoker` | Invoke the protected Singapore GPU model. |
| Firebase project `renalplate-ff553` | Custom role with `firebaseauth.users.get` | Check whether the signed-in Firebase user is disabled or the token revoked. |
| Firestore database `projects/renalplate-ff553/databases/(default)` | Custom role with `datastore.databases.get` and `datastore.entities.get`, `.create`, `.update` | Begin or roll back transactions and read or write documents in the existing goal and dietary routes. |

The GPU model root owns the service-level invoker grant for the backend account.
This root owns the backend account and its Firebase permissions.
The deployer needs permission to manage the new service and service account,
attach the runtime account (`iam.serviceAccounts.actAs`), set the model's
service IAM policy, and create custom roles and update project IAM in
`renalplate-ff553`. The image publisher needs Artifact Registry write access on
`renalplate-images`. Cloud Run's service agent pulls the same-project image.

## Request timeouts

| Layer | Budget |
| --- | ---: |
| Model Cloud Run request | 180 s |
| FastAPI model call, including token acquisition | 900 s total, 5 s upstream connect |
| Browser per-photo wait, including Firebase token acquisition | 960 s (`VITE_RECOGNITION_TIMEOUT_MS=960000`) |
| FastAPI Cloud Run request | 1,020 s |

The browser stops waiting before the FastAPI ingress limit. The model
inference may continue after the browser cancels. The timeout budgets allow
for initial cold-start latency. Verify latency with a real inference after
deployment. Use the direct FastAPI service URL for initial acceptance so that
the request does not traverse an additional proxy with a shorter limit.

## Plan and review

Publish the new image to the Singapore repository and generate a digest-pinned plan:

```powershell
$image = 'asia-southeast1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend'
gcloud auth configure-docker asia-southeast1-docker.pkg.dev
docker buildx build --platform linux/amd64 -t "${image}:RELEASE_TAG" --push backend
docker buildx imagetools inspect "${image}:RELEASE_TAG"

$env:TF_VAR_singapore_backend_image = "${image}@sha256:REPLACE_WITH_PUBLISHED_DIGEST"
$env:TF_VAR_cors_origins = '["http://localhost:5173","http://127.0.0.1:5173"]'
terraform '-chdir=infra/backend-cpu' init
terraform '-chdir=infra/backend-cpu' plan -input=false -out=backend.tfplan
terraform '-chdir=infra/backend-cpu' show -no-color backend.tfplan
```

After deployment, set `VITE_API_BASE_URL` to the `singapore_backend_uri` output,
`VITE_AUTH_MODE=firebase`, `VITE_RECOGNITION_MODE=live`, and
`VITE_RECOGNITION_TIMEOUT_MS=960000` for the acceptance build. Verify that
anonymous requests to the model return 403 and that unauthenticated FastAPI
`POST /recognize` returns 401. Sign in through Firebase and submit the
authorized meal photo once through FastAPI. Record HTTP status, total wait,
`meta.inferenceSeconds`, and whether returned items match the schema and the
photo. Leave the meal as an unsaved draft.
