# RenalPlate Cloud Run CPU model

This root owns only the new `renalplate-model-cpu` service and any explicitly
selected backend invoker member. The GPU root and state continue to own their
resources, including the existing bucket reader grant. The CPU service reuses
that grant, the runtime account, and the read-only bucket mount at `/opt/models`.
Use separate local state, one designated operator, and restricted backups.
The Cloud Run endpoint is internet-reachable and requires IAM authentication.
No unauthenticated or project-wide invoker grant is configured.

## Review and deploy

The release example pins the published CPU image digest. If the CPU service
already exists and has no owning Terraform state, adopt it before planning
using ID
`projects/project-cf7216ca-4949-4861-9d5/locations/us-central1/services/renalplate-model-cpu`
at address `google_cloud_run_v2_service.model`. If already managed, use the
owning state. The CPU service is already tracked at that address. Its failed
initial deployment left a taint marker, which was cleared with `terraform
untaint google_cloud_run_v2_service.model` to plan an in-place update. The
startup plan grants no invoker to an unidentified backend. Once the FastAPI runtime service account is known,
set `backend_invoker_service_accounts` in a copy of the example, pass that
copy to `-var-file`, and regenerate the plan before routing live traffic. IAM grants are additive.

Run from the repository root in PowerShell with the intended ADC:

```powershell
terraform '-chdir=infra/model-service-cpu' init
terraform '-chdir=infra/model-service-cpu' plan -input=false '-var-file=terraform.tfvars.example' '-out=cpu-startup.tfplan'
terraform '-chdir=infra/model-service-cpu' show -no-color cpu-startup.tfplan
# After authorizing the reviewed CPU plan and its Cloud Run charges:
terraform '-chdir=infra/model-service-cpu' apply cpu-startup.tfplan
terraform '-chdir=infra/model-service-cpu' output -raw service_uri
```

The service starts with 8 vCPU, 32 GiB, concurrency 1, and service scaling 0-1.
Deletion protection and prevent_destroy are enabled. The one-worker image
uses float32 on CPU, with the existing model, prompt and output validation.
Weight loading occurs during app startup before the port opens. The service
logs model/processor load time. The TCP startup probe allows 60 checks at
ten-second intervals, with a one-second timeout per check. The Cloud Run v2
validate-only endpoint accepted this nominal 600-second probe budget without
creating a revision. The probe guidance documents 600 seconds for CPU while
the runtime contract still lists a four-minute startup requirement. Confirm
the actual startup window on the next revision. Until the existing loader
finishes, the application keeps the listening port closed. If the revision
still times out, measure weight file reads, model loading, and processor
loading separately in Cloud Run.
See the [startup probe guidance](https://cloud.google.com/run/docs/configuring/healthchecks)
and [runtime contract](https://cloud.google.com/run/docs/container-contract).

Set FastAPI's model URL and audience to the CPU service URI, in IAM mode.
Use its own authorized runtime service account:

```text
MODEL_SERVICE_AUTH_MODE=iam
MODEL_SERVICE_URL=<CPU service_uri>
MODEL_SERVICE_AUDIENCE=<CPU service_uri>
MODEL_SERVICE_TIMEOUT_SECONDS=900
MODEL_SERVICE_CONNECT_SECONDS=5
VITE_RECOGNITION_TIMEOUT_MS=960000
```

Set the Vite variable in the frontend build. The initial budgets leave
headroom at successive layers:

| Layer | Initial budget |
| --- | --- |
| CPU model Cloud Run request | 840 seconds, configured in Terraform |
| FastAPI outbound model request | `MODEL_SERVICE_TIMEOUT_SECONDS=900`, with connect budget 5 seconds |
| FastAPI hosting ingress | At least 1,020 seconds, subject to the actual hosting platform |
| Browser live request | `VITE_RECOGNITION_TIMEOUT_MS=960000` |

Stop waiting closes the browser-side wait, keeps ready suggestions and stops
subsequent uploads. An active inference may continue to completion. Deploy the
FastAPI and frontend revisions with the timeout configuration when enabling
live CPU recognition. Sample/Demo and other storage settings are independent.

## Cloud acceptance

From the authenticated web flow, send an authorized real meal photo after the
service has scaled to zero. Record time to ready from logs, first and warm
request end-to-end timings, reported inference time, container memory and any
OOM or startup failures. Compare responses against the existing output schema.
Verify an anonymous direct request is denied, capture timeout and busy behavior,
and verify Stop waiting and manual entry. Keep test photos and tokens out of
logs. The 8 vCPU/32 GiB configuration is a starting point.

The initial instance-based list rate in `us-central1` is about USD 0.7488
per billed instance-hour before free tier, discounts, registry, storage,
network and other services. Startup and idle time before scale-to-zero can be
billable. See [Cloud Run pricing](https://cloud.google.com/run/pricing).

## CPU startup diagnostics

The diagnostic image runs the same loader and readiness path. Build it
separately, with the opt-in argument:

```powershell
docker build --platform linux/amd64 --build-arg MODEL_STARTUP_DIAGNOSTICS=1 -f model-service/Dockerfile.cpu -t renalplate-model:cpu-startup-diagnostics model-service
```

The published `cpu-startup-diagnostics-v1` image has
`MODEL_STARTUP_DIAGNOSTICS=1` baked in. The digest in `terraform.tfvars.example`
points to this image, so Cloud Run needs no additional environment override.
Review and apply only the saved `cpu-diagnostics.tfplan` for this release.

```powershell
terraform '-chdir=infra/model-service-cpu' show -no-color cpu-diagnostics.tfplan
terraform '-chdir=infra/model-service-cpu' apply cpu-diagnostics.tfplan
```

By default the CPU Dockerfile leaves the instrumentation disabled. The
diagnostic build logs the exact local model path, prompt read, model
constructor, checkpoint-open operations and mmap backend, checkpoint
materialization and assignment, model finalization and processor loading.
It suppresses the Transformers progress bar, emits flushed stage logs, and
reports active phases and completed operations every 15 seconds while Python
can run the heartbeat. Cloud Logging ingestion latency can still vary.
`sum_worker_s` sums timings across operations and can exceed wall time.
`cgroup_memory_bytes` is the container cgroup's current use when available.

The existing local-only loader uses the mounted path directly. Transformers
5.23.0 opens safetensors shards and defers reads of their tensor slices through
mmap on Linux in the normal GCS FUSE path. The diagnostic measures slice
materialization and dtype conversion separately. With mmap, first page
touches can also occur inside the conversion call, so that timing can include
storage stalls. The previous `Loading weights: 0/713` progress line counts
parameter work and is insufficient to diagnose where loading stalled.

This image keeps the listening port closed until model and processor loading
complete. It leaves the weight path, dtype and readiness unchanged, and does
not stage shards to the container filesystem. Cloud Run's writable filesystem
uses instance memory, so copying weights there would require measuring
checkpoint bytes, resident model memory and overlapping load overhead.

### Diagnostic revision 00003 result

Cloud Run operation `bf167f73-6bfc-401c-8ea5-1d268afe4f30` ended with a
10-minute startup timeout. Revision `renalplate-model-cpu-00003-mhj` did
not become ready. At 560.9 seconds the tracked instance reported 60
completed tensor slices and 56 completed FP32 conversions. The processor
had not started. The largest Cloud Monitoring revision sample was
3,073,167,360 bytes (2.86 GiB), with one observation in that sample.
The metric lacks an instance ID and can miss transient peaks. Instance
heartbeats did not report cgroup memory.

The refreshed `cpu-diagnostics-reconcile.tfplan` showed zero resource
changes. The plan JSON recorded refreshed service status and metadata drift, including the failed Ready condition, with no planned resource action. The old
apply command above records the diagnostic release step and should be
treated as historical.

For a controlled comparison, derive a new image from the diagnostic
digest with the same checkpoint objects, pinned by generation and verified
by checksum, in a read-only image layer. Set only the model path to the
baked directory outside the FUSE mount. Retain CPU FP32, loader and diagnostic
settings, probes and resources. Compare startup, tensor conversion progress,
and memory. The 38 objects total 8,880,255,068 bytes. The current amd64
image has 378,009,574 bytes of compressed layers. Actual compressed size
and startup memory for the baked image require measurement.

### B comparison with a packaged checkpoint

`Dockerfile.baked-diagnostics` adds one read-only checkpoint layer to the
unchanged linux/amd64 diagnostic base. Build with the checksum-verified
`weights/` directory as part of the build context. For B, use the pushed
image digest and set `model_path = "/opt/baked-models/qwen3-vl-4b"` in the
CPU root. The default remains the FUSE path for A. Keep the existing bucket
mount in both runs.

Compare the final Ready condition, time from instance start to application
readiness, `from_pretrained` duration, completed slice and cast counts at
the same elapsed times, and sampled memory by revision. If B becomes
Ready, time one authorized meal photo through the existing authenticated
recognition flow. Record elapsed time, HTTP status, and whether the output
matches the recognition contract.

The B image was published as `cpu-startup-diagnostics-baked-v1`, digest
`sha256:c84bf9f3a1768f24f947107d9201eb9ec9d5638813308c1009de94293131c10e`.
The linux/amd64 manifest has 7,348,963,614 compressed layer bytes,
including 6,970,954,040 bytes for the added checkpoint layer.

The saved `cpu-diagnostics-baked.tfplan` updates the CPU service in place
with only the image and `MODEL_PATH` changes. From the repo root:

```powershell
terraform '-chdir=infra/model-service-cpu' show -no-color cpu-diagnostics-baked.tfplan
terraform '-chdir=infra/model-service-cpu' apply cpu-diagnostics-baked.tfplan
```

### Packaged checkpoint result for revision 00004

Revision `renalplate-model-cpu-00004-756` is Ready and serves 100% of CPU
service traffic. The deployment instance logged application readiness 62.86 s
after Cloud Run reported instance start and passed its TCP startup probe after
66.40 s. The application loaded the model and processor in 20.05 s, including
19.306 s in model `from_pretrained` and 0.729 s in processor loading.
Checkpoint materialization and assignment took 18.354 s. At 15.1 s the
loader had completed 357 tensor slices and 355 FP32 conversions. It finished
all 713 slices and conversions. The FUSE revision timed out at 10 minutes,
with 60 slices and 56 conversions at 560.9 s and no completed load time.

In Cloud Monitoring, the largest packaged-revision memory sample between
02:13 and 02:25 Taiwan time on 2026-12-04 was 18,085,416,960 bytes (16.84 GiB)
at 02:16. The FUSE revision's largest recorded sample was 2.86 GiB while
loading was incomplete. Both maxima were single-observation samples.
Neither revision's diagnostic heartbeat reported cgroup memory, so these
samples cannot establish peak memory during startup.

Use `https://renalplate-model-cpu-i4tw7ngntq-uc.a.run.app` for both
`MODEL_SERVICE_URL` and `MODEL_SERVICE_AUDIENCE` with IAM mode. The CPU service
IAM policy had no bindings when checked, and an anonymous direct GET returned
HTTP 403. Live routing and the meal-photo test are pending identification of
the FastAPI runtime service account and an authenticated test session with an
authorized photo.
