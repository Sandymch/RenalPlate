# Retired CPU model service

The dedicated Cloud Run CPU endpoint and FastAPI invoker grant were removed
by their owning Terraform roots. The local state is retained. A CPU failover
requires a new deployment, IAM grant, and backend endpoint change.
The pinned CPU checkpoint image remains in Artifact Registry because the
Singapore GPU base build reads it. See the [active deployment](../model-service/README.md).

The baked CPU revision reached application readiness in 62.86 s from instance
start. Model and processor loading took 20.05 s, including 19.306 s in
`from_pretrained`. The GCS FUSE revision timed out before completing the load.
The largest observed memory samples were 16.84 GiB for the baked revision and
2.86 GiB for the incomplete FUSE load. Neither single-observation sample
establishes a peak.
