# Retired GPU VM experiment

GPU capacity attempts did not produce a serving VM. The Terraform destroy
plan removed 14 dedicated resources: one VPC, five subnets, five internal
addresses, one firewall rule, one runtime account, and its Registry reader
grant. The state is retained. Using this route again would require
re-provisioning its network and identity and obtaining GPU capacity.
See the [active deployment](../model-service/README.md).
