terraform {
  required_version = ">= 1.6.0, < 2.0.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 7.18.0"
    }
  }
}

provider "google" {
  project = local.project
  region  = local.region
  zone    = local.zone
}

variable "model_image" {
  type        = string
  description = "Artifact Registry digest of the packaged CUDA model image."
  validation {
    condition     = can(regex("^us-central1-docker[.]pkg[.]dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-model@sha256:[a-f0-9]{64}$", var.model_image))
    error_message = "Use a digest-pinned renalplate-model image in the existing Artifact Registry repository."
  }
}

variable "vm_zone" {
  type        = string
  description = "Zone for the single L4 VM."
  default     = "us-east4-a"

  validation {
    condition     = contains(["us-east4-a", "us-east4-c", "us-east1-b", "us-east1-c", "us-east1-d", "us-west4-a", "us-west4-c", "us-west1-a", "us-west1-b", "us-west1-c"], var.vm_zone)
    error_message = "Select a supported L4 zone in the configured US regions."
  }
}

variable "additional_regions" {
  type        = set(string)
  description = "Regional VM subnets to retain, including any already provisioned by earlier placement attempts."
  default     = []

  validation {
    condition     = alltrue([for region in var.additional_regions : contains(["us-east1", "us-west4", "us-west1"], region)])
    error_message = "Additional regions must be us-east1, us-west4, or us-west1."
  }
}

locals {
  project       = "project-cf7216ca-4949-4861-9d5"
  region        = "us-central1"
  zone          = var.vm_zone
  name          = "renalplate-model-vm"
  gateway_image = "us-central1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend@sha256:04cdffc656637d78b9c5a43a9cb78b0155623987600286699dae27fe5ff2445a"
  vm_region     = trimsuffix(var.vm_zone, substr(var.vm_zone, -2, 2))
  endpoint      = "https://${local.vm_address.address}:8443"
  vm_address    = local.vm_region == "us-east4" ? google_compute_address.east4 : google_compute_address.regional[local.vm_region]
  vm_subnet     = local.vm_region == "us-east4" ? google_compute_subnetwork.east4 : google_compute_subnetwork.regional[local.vm_region]
  regional_cidrs = {
    us-east1 = "10.77.16.128/26"
    us-west4 = "10.77.16.192/26"
    us-west1 = "10.77.17.0/26"
  }
  cos_build = "18867-757-6"
  driver    = "580.196.11"
}

data "google_service_account" "backend" {
  account_id = "renalplate-backend"
}

resource "google_compute_network" "model" {
  name                    = local.name
  auto_create_subnetworks = false
}

resource "google_compute_subnetwork" "model" {
  name                     = local.name
  ip_cidr_range            = "10.77.16.0/26"
  network                  = google_compute_network.model.id
  private_ip_google_access = true
}

resource "google_compute_address" "model" {
  name         = local.name
  address_type = "INTERNAL"
  subnetwork   = google_compute_subnetwork.model.id
  address      = cidrhost(google_compute_subnetwork.model.ip_cidr_range, 4)
}

resource "google_compute_subnetwork" "east4" {
  name                     = "${local.name}-east4"
  region                   = "us-east4"
  ip_cidr_range            = "10.77.16.64/26"
  network                  = google_compute_network.model.id
  private_ip_google_access = true
}

resource "google_compute_address" "east4" {
  name         = "${local.name}-east4"
  region       = google_compute_subnetwork.east4.region
  address_type = "INTERNAL"
  subnetwork   = google_compute_subnetwork.east4.id
  address      = cidrhost(google_compute_subnetwork.east4.ip_cidr_range, 4)
}

resource "google_compute_subnetwork" "regional" {
  for_each                 = var.additional_regions
  name                     = "${local.name}-${each.key}"
  region                   = each.key
  ip_cidr_range            = local.regional_cidrs[each.key]
  network                  = google_compute_network.model.id
  private_ip_google_access = true
}

resource "google_compute_address" "regional" {
  for_each     = google_compute_subnetwork.regional
  name         = each.value.name
  region       = each.value.region
  address_type = "INTERNAL"
  subnetwork   = each.value.id
  address      = cidrhost(each.value.ip_cidr_range, 4)
}

resource "google_service_account" "model" {
  account_id   = local.name
  display_name = "RenalPlate model VM artifact reader"
}

resource "google_artifact_registry_repository_iam_member" "image_reader" {
  location   = local.region
  repository = "renalplate-images"
  role       = "roles/artifactregistry.reader"
  member     = google_service_account.model.member
}

resource "google_compute_firewall" "gateway" {
  name                    = "${local.name}-https"
  network                 = google_compute_network.model.id
  source_ranges           = [google_compute_subnetwork.model.ip_cidr_range]
  target_service_accounts = [google_service_account.model.email]

  allow {
    protocol = "tcp"
    ports    = ["8443"]
  }
}

resource "google_compute_instance" "model" {
  name                = local.name
  machine_type        = "g2-standard-4"
  deletion_protection = true

  boot_disk {
    initialize_params {
      image = "projects/cos-cloud/global/images/cos-stable-121-${local.cos_build}"
      size  = 50
      type  = "pd-balanced"
    }
  }

  network_interface {
    subnetwork = local.vm_subnet.id
    network_ip = local.vm_address.address
  }

  scheduling {
    provisioning_model  = "STANDARD"
    on_host_maintenance = "TERMINATE"
    automatic_restart   = true
  }

  service_account {
    email  = google_service_account.model.email
    scopes = ["https://www.googleapis.com/auth/devstorage.read_only"]
  }

  metadata = {
    enable-guest-attributes = "TRUE"
    enable-oslogin          = "TRUE"
    block-project-ssh-keys  = "TRUE"
    startup-script = templatefile("${path.module}/startup.sh.tftpl", {
      model_image    = var.model_image
      gateway_image  = local.gateway_image
      private_ip     = local.vm_address.address
      audience       = local.endpoint
      backend_sub    = data.google_service_account.backend.unique_id
      gateway_code   = file("${path.module}/gateway.py")
      driver_version = local.driver
      driver_catalog = "https://storage.googleapis.com/cos-tools/${replace(local.cos_build, "-", ".")}/lakitu/gpu_driver_versions.textproto"
    })
  }

  depends_on = [google_artifact_registry_repository_iam_member.image_reader]
}

output "model_url" {
  value = local.endpoint
}

output "network" {
  value = google_compute_network.model.name
}

output "subnetwork" {
  value = google_compute_subnetwork.model.name
}
