# FastAPI on Cloud Run

The Singapore GPU rollout uses `gpu-singapore.tfvars` in addition to
`release.tfvars`. Keep both inputs for subsequent plans while routing to
Singapore. To roll back to CPU, plan with `release.tfvars` alone. Both targets
use Cloud Run IAM and the selected origin as the model token audience.

This Terraform root proposes `renalplate-backend` in
`project-cf7216ca-4949-4861-9d5`, `us-central1`, with 1 vCPU, 512 MiB, and
0–2 instances. FastAPI uses `GOOGLE_CLOUD_PROJECT=renalplate` for both
Firebase ID token verification and Firestore. The Cloud Run service account
supplies Application Default Credentials and obtains a model ID token from
the metadata server. The Docker build context is `backend/`.

The FastAPI endpoint accepts browser requests and CORS preflights without a
Cloud Run IAM token. Protected FastAPI routes still verify Firebase ID tokens
and check revocation. Supply exact browser origins in `cors_origins`.
The model endpoint continues to enforce Cloud Run IAM. The backend uses
`https://renalplate-model-cpu-i4tw7ngntq-uc.a.run.app` for both its model URL
and token audience. The recognition route returns suggestions without writing
the photo or a meal record. The existing dietary and goal routes keep their
Firestore behavior.

## Runtime IAM

Principal `renalplate-backend@project-cf7216ca-4949-4861-9d5.iam.gserviceaccount.com`
receives the following grants.

| Scope | Grant | Purpose |
| --- | --- | --- |
| Cloud Run service `renalplate-model-cpu` | `roles/run.invoker` | Invoke the protected CPU model. |
| Firebase project `renalplate` | Custom role with `firebaseauth.users.get` | Check whether the signed-in Firebase user is disabled or the token revoked. |
| Firestore database `projects/renalplate/databases/(default)` | Custom role with `datastore.databases.get` and `datastore.entities.get`, `.create`, `.update` | Begin or roll back transactions and read or write documents in the existing goal and dietary routes. |

This root owns the individual CPU model invoker grant for the new account.
Keep that account out of `backend_invoker_service_accounts` in the model root
to avoid two states managing the same grant. Keep the model IAM check enabled.
The deployer needs permission to manage the new service and service account,
attach the runtime account (`iam.serviceAccounts.actAs`), set the model's
service IAM policy, and create custom roles and update project IAM in
`renalplate`. The image publisher needs Artifact Registry write access on
`renalplate-images`. Cloud Run's service agent pulls the same-project image.

## Request timeouts

| Layer | Budget |
| --- | ---: |
| Model Cloud Run request | 840 s |
| FastAPI model call, including token acquisition | 900 s total, 5 s upstream connect |
| Browser per-photo wait, including Firebase token acquisition | 960 s (`VITE_RECOGNITION_TIMEOUT_MS=960000`) |
| FastAPI Cloud Run request | 1,020 s |

The browser stops waiting before the FastAPI ingress limit. The model
inference may continue after the browser cancels. The timeout budgets allow
for initial cold-start latency. Verify latency with a real inference after
deployment. Use the direct FastAPI service URL for initial acceptance so that
the request does not traverse an additional proxy with a shorter limit.

## Plan and review

The first release uses the `cpu-04cdffc65663` image in the existing
`renalplate-images` repository. The local `release.tfvars` pins the published
digest and allows `http://localhost:5173` and `http://127.0.0.1:5173` for
browser acceptance. The plan adds the backend service, runtime account, model
invoker grant, and two custom roles with one binding each. The saved plan
reports **7 additions, 0 changes, 0 deletions**.

Review the saved release plan from the repository root before applying it:

```powershell
terraform '-chdir=infra/backend-cpu' show -no-color backend.tfplan
terraform '-chdir=infra/backend-cpu' apply backend.tfplan
```

For a later image release, publish the new image and regenerate the plan:

```powershell
$image = 'us-central1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend'
gcloud auth configure-docker us-central1-docker.pkg.dev
docker buildx build --platform linux/amd64 -t "${image}:RELEASE_TAG" --push backend
docker buildx imagetools inspect "${image}:RELEASE_TAG"

$env:TF_VAR_image = "${image}@sha256:REPLACE_WITH_PUBLISHED_DIGEST"
$env:TF_VAR_cors_origins = '["http://localhost:5173","http://127.0.0.1:5173"]'
terraform '-chdir=infra/backend-cpu' init
terraform '-chdir=infra/backend-cpu' plan -input=false -out=backend.tfplan
terraform '-chdir=infra/backend-cpu' show -no-color backend.tfplan
```

After deployment, set `VITE_API_BASE_URL` to the `backend_uri` output,
`VITE_AUTH_MODE=firebase`, `VITE_RECOGNITION_MODE=live`, and
`VITE_RECOGNITION_TIMEOUT_MS=960000` for the acceptance build. Verify that
anonymous requests to the model return 403 and that unauthenticated FastAPI
`POST /recognize` returns 401. Sign in through Firebase and submit the
authorized meal photo once through FastAPI. Record HTTP status, total wait,
`meta.inferenceSeconds`, and whether returned items match the schema and the
photo. Leave the meal as an unsaved draft.
