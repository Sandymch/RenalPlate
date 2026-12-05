# G2 deployment options after the us-central1 stockout

On 2026-12-04 Taiwan time, the late-night attempt in `us-central1-a`
returned `STOCKOUT`. The checked Compute Engine project had a global GPU
limit of 1 and usage of 0. An available quota permits allocation if the zone
has the requested hardware. Google reports that capacity changes frequently;
these results do not establish a time-of-day pattern. The VM count is zero
and the VM Terraform root retains its six existing managed resources.
[Compute Engine availability errors](https://docs.cloud.google.com/compute/docs/troubleshooting/troubleshooting-resource-availability)

## Quota snapshot

Source: project `project-cf7216ca-4949-4861-9d5` via `gcloud compute regions list`
and `gcloud compute machine-types list --filter='name=g2-standard-4'`.
The table uses the standard `NVIDIA_L4_GPUS` limit. Available equals limit
minus usage, subject to the separate global one-GPU cap.
[Compute Engine GPU locations](https://docs.cloud.google.com/compute/docs/regions-zones/gpu-regions-zones)

| Region | Supported zone suffixes | Limit | Used | Available |
| --- | --- | ---: | ---: | ---: |
| `us-central1` | a, b, c | 1 | 0 | 1 |
| `us-east4` | a, c | 1 | 0 | 1 |
| `us-east1` | b, c, d | 1 | 0 | 1 |
| `us-west4` | a, c | 1 | 0 | 1 |
| `us-west1` | a, b, c | 1 | 0 | 1 |
| `northamerica-northeast1` | b, c | 1 | 0 | 1 |
| `northamerica-northeast2` | a, b | 1 | 0 | 1 |
| `europe-west1` | b, c | 1 | 0 | 1 |
| `europe-west2` | a, b | 1 | 0 | 1 |
| `europe-west3` | a, b | 1 | 0 | 1 |
| `europe-west4` | a, b, c | 1 | 0 | 1 |
| `europe-west6` | b, c | 1 | 0 | 1 |
| `me-central2` | a, c | 1 | 0 | 1 |
| `asia-east1` | a, b, c | 1 | 0 | 1 |
| `asia-northeast1` | a, b, c | 1 | 0 | 1 |
| `asia-northeast3` | a, b | 1 | 0 | 1 |
| `asia-south1` | a, b, c | 1 | 0 | 1 |
| `asia-southeast1` | a, b, c | 1 | 0 | 1 |

## Minimal U.S. cross-region deployment

`us-east4` is a nearby first candidate based on location and quota. The quota
snapshot gives no reason to assume it has more free hardware than the other
regions. Preserve the global VPC and `us-central1` subnet for the FastAPI
Direct VPC egress attachment with `PRIVATE_RANGES_ONLY`. Add a subnet with a
non-overlapping CIDR, Private Google Access and a new regional private IP in
the VM's destination region. Keep the existing resources and their Terraform
addresses. The current ingress rule uses the central subnet CIDR as the
source and the VM service account as the target. Those identifiers can stay
the same in the shared VPC.
[VPC networks](https://docs.cloud.google.com/vpc/docs/vpc)
[Cloud Run Direct VPC egress](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc)

Keep `g2-standard-4`, 1 L4, the COS boot script, 50 GiB disk, existing Artifact
Registry repository and digest pins. After the remote VM is healthy, load
its public IP-SAN TLS certificate into FastAPI and set both URL and audience
to the new private HTTPS origin. The gateway still verifies the Google ID
token subject of the backend service account. This path requires no public
IPv4, NAT, VPN, load balancer or connector.

Budget about $0.02/GiB for US-to-US inter-region request and response bytes
sent and $0.01/GiB for pulling the centrally stored image to the remote
region, about $0.07 for the checkpoint layer alone and more for other layers.
The compute and disk prices depend on the chosen region; the prior Iowa
baseline was about $0.7068 per running hour and $5 per month for disk.
[VPC pricing](https://cloud.google.com/vpc/pricing)
[Cloud Run pricing](https://cloud.google.com/run/pricing)
[Artifact Registry pricing](https://cloud.google.com/artifact-registry/pricing)
[Compute pricing](https://cloud.google.com/products/compute/pricing/accelerator-optimized)
[Disk pricing](https://cloud.google.com/compute/disks-image-pricing)
