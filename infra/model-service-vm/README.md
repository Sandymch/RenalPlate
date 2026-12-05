# Single L4 model VM

This root owns at most one private `g2-standard-4` VM in the selected US zone, its VPC,
subnets, internal IPs, ingress rule, VM service account and Artifact Registry
reader member. The existing `us-central1` subnet remains the FastAPI Direct
VPC egress attachment. Each destination region uses its own private subnet
and fixed address. `vm_zone` selects the VM location, and `additional_regions`
retains the regional subnets and addresses created during placement attempts.
Keep the local `placement.auto.tfvars.json` alongside the owning state so
later plans preserve those resources and the selected zone.
The machine type includes one NVIDIA L4. The model image is
pinned by digest and contains the same packaged checkpoint as the Ready CPU
revision. Release `gpu-baked-reused-v1` appends the existing OCI checkpoint
blob to the verified CUDA/FP16 base without recompressing the weights.
The boot disk caches Docker layers across stops. This root reads
the Cloud Run backend identity without managing it or its IAM grants.

The COS startup script activates the pinned NVIDIA driver on each boot,
starts the model on a Docker-only network, and waits for its health
endpoint before starting the HTTPS gateway. The gateway verifies the Google
token signature, expiry, issuer, exact endpoint audience and the backend
service account's immutable subject before reading a photo. The VM service
account only reads the existing image repository. Private Google Access lets
the guest reach Google APIs. There is no public VM IP, NAT, load balancer,
connector, or service account key. The firewall admits TCP 8443 from the
dedicated subnet, and the gateway enforces the caller identity even inside it.

## Private bootstrap dependencies

The pinned COS build includes Docker, systemd and `docker-credential-gcr`.
`cos-extensions` uses Google's COS installer image under `gcr.io/cos-cloud`
and Google-hosted driver assets in Cloud Storage. Driver `580.196.11` is
listed for NVIDIA L4 in the pinned build's driver catalog. No custom driver
URL or unsigned installer is configured. The model and gateway digests
already contain their Python and CUDA user-space packages and the model
checkpoint. Startup runs no `apt`, `pip` or external repository checkout.

The private subnet enables Private Google Access, uses the VPC's default
route and Google service DNS names. Downloads use Google endpoints for the
COS installer and driver objects, `us-central1-docker.pkg.dev` for both
container images, and `www.googleapis.com` for Google token signing
certificates. Docker's COS credential helper uses the VM metadata service
account, a storage read-only OAuth scope and the repository-scoped reader
grant. This needs no added NAT, external IPv4, or network appliance.

Bootstrap records `starting`, `failed:<stage>`, or `ready` through guest
attributes and serial output. A command failure shuts down the guest. An
independent 30-minute timer requests a guest shutdown if bootstrap hangs.
The timer is canceled only after model health, gateway TLS, anonymous HTTP
401 and Google signing-certificate reachability from the gateway pass.
This bounds bootstrap compute charges once the guest starts the script.

## Apply and verify

Review and apply the saved VM plan from the repo root after the Registry
confirms that the packaged image digest is available.

```powershell
terraform '-chdir=infra/model-service-vm' plan -input=false '-var-file=release.tfvars' '-out=vm-next.tfplan'
terraform '-chdir=infra/model-service-vm' show -no-color vm-next.tfplan
terraform '-chdir=infra/model-service-vm' apply vm-next.tfplan
$project = 'project-cf7216ca-4949-4861-9d5'
$vm = 'renalplate-model-vm'
$zone = gcloud compute instances list --project=$project --filter="name=$vm" --format='value(zone.basename())'
gcloud compute instances get-serial-port-output $vm --project=$project --zone=$zone
gcloud compute instances get-guest-attributes $vm --project=$project --zone=$zone --query-path=renalplate/status --format='value(value)'
```

Wait for the GPU model health and the gateway's TLS and anonymous-401 check.
Confirm that the VM has no external IP. The gateway TLS key is generated on
the guest and remains on its boot disk. Obtain only the public certificate
through the Compute Engine guest-attributes API. The boot script publishes
its public PEM as one Base64 line under `renalplate/tls-cert-base64`.
A VM replacement or annual
certificate rotation requires refreshing the public certificate in FastAPI.

## Switch FastAPI after VM readiness

Build and publish the updated FastAPI image from `backend/` and set its
digest in the existing `infra/backend-cpu` release settings. Save the
following as `infra/backend-cpu/vm-cutover.tfvars.json` using PowerShell.

```powershell
$url = terraform '-chdir=infra/model-service-vm' output -raw model_url
$network = terraform '-chdir=infra/model-service-vm' output -raw network
$subnetwork = terraform '-chdir=infra/model-service-vm' output -raw subnetwork
$encoded = gcloud compute instances get-guest-attributes $vm --project=$project --zone=$zone --query-path=renalplate/tls-cert-base64 --format='value(value)'
if (-not $encoded) { throw 'Missing VM public certificate' }
$cert = [Text.Encoding]::ASCII.GetString([Convert]::FromBase64String($encoded.Trim()))
if ($cert -notmatch '-----BEGIN CERTIFICATE-----') { throw 'Missing VM certificate' }
@{private_model=@{url=$url; certificate=$cert; network=$network; subnetwork=$subnetwork}} |
  ConvertTo-Json -Depth 4 | Set-Content -Encoding ascii infra/backend-cpu/vm-cutover.tfvars.json
terraform '-chdir=infra/backend-cpu' plan -input=false '-var-file=release.tfvars' '-var-file=vm-cutover.tfvars.json' '-out=vm-cutover.tfplan'
terraform '-chdir=infra/backend-cpu' show -no-color vm-cutover.tfplan
```

The cutover adds Direct VPC egress with `PRIVATE_RANGES_ONLY`, and uses the
same private HTTPS origin for model URL and audience. FastAPI verifies the
VM certificate against the supplied public PEM and checks the private IP SAN.
Apply the reviewed
backend plan, verify health and Firebase sign-in, and submit one authorized
photo from the local frontend. Record browser wait, `meta.inferenceSeconds`,
candidate results and errors without saving the draft or logging tokens or
photo bytes. To roll back, generate a new backend plan using only
`release.tfvars`; its null `private_model` routes to Cloud Run CPU and removes
Direct VPC egress. The CPU and Cloud Run GPU roots retain their own state.

## Stop and restart

Route FastAPI back to CPU before stopping the VM if it is serving traffic.

```powershell
gcloud compute instances stop $vm --project=$project --zone=$zone
gcloud compute instances start $vm --project=$project --zone=$zone
```

Northern Virginia on-demand list price is about USD 0.7045 per running hour
with the L4, plus USD 5.50 per month for the 50 GiB balanced disk. Stopping the VM
stops VM compute charges; the disk and Registry storage remain billable.
There are no connector, NAT, load balancer, or external IPv4 hourly charges.
Budget USD 0.02/GiB for US cross-region private traffic and USD 0.01/GiB for
cross-region pulls from the existing Artifact Registry repository. Normal
Cloud Run processing and browser response egress still apply.
