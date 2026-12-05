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
  project = local.backend_project
  region  = local.region
}

variable "image" {
  type        = string
  description = "Digest-pinned linux/amd64 image for the retired US backend, if enabled."
  default     = null

  validation {
    condition     = var.image == null || can(regex("^(us-central1|asia-southeast1)-docker\\.pkg\\.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend@sha256:[a-f0-9]{64}$", var.image))
    error_message = "Use a digest-pinned renalplate-backend image in the existing renalplate-images repository."
  }
}

variable "cors_origins" {
  type        = set(string)
  description = "Exact origins of the browser clients allowed to call FastAPI."

  validation {
    condition = length(var.cors_origins) > 0 && alltrue([
      for origin in var.cors_origins : can(regex("^(https://[a-zA-Z0-9.-]+|http://(localhost|127\\.0\\.0\\.1))(:[0-9]+)?$", origin))
    ])
    error_message = "Specify exact HTTPS origins or HTTP localhost origins without paths or wildcards."
  }
}

variable "cloud_run_model_url" {
  type        = string
  description = "IAM-protected Cloud Run model origin used when private_model is null."
  default     = "https://renalplate-model-i4tw7ngntq-as.a.run.app"

  validation {
    condition     = can(regex("^https://[a-z0-9-]+([.][a-z0-9-]+)*[.]run[.]app$", var.cloud_run_model_url))
    error_message = "Use a Cloud Run HTTPS service origin without a path."
  }
}

variable "private_model" {
  description = "Optional private model endpoint after its TLS and readiness checks pass. Null routes to the Cloud Run model."
  type = object({
    url         = string
    certificate = string
    network     = string
    subnetwork  = string
  })
  default = null
}

locals {
  backend_project  = "project-cf7216ca-4949-4861-9d5"
  firebase_project = "renalplate"
  region           = "us-central1"
  model_url        = var.private_model == null ? var.cloud_run_model_url : var.private_model.url

  environment = merge({
    GOOGLE_CLOUD_PROJECT          = local.firebase_project
    GOAL_CORS_ORIGINS             = join(",", sort(tolist(var.cors_origins)))
    MODEL_SERVICE_AUTH_MODE       = "iam"
    MODEL_SERVICE_URL             = local.model_url
    MODEL_SERVICE_AUDIENCE        = local.model_url
    MODEL_SERVICE_TIMEOUT_SECONDS = "900"
    MODEL_SERVICE_CONNECT_SECONDS = "5"
  }, var.private_model == null ? {} : { MODEL_SERVICE_TLS_CERT = var.private_model.certificate })
}

resource "google_service_account" "backend" {
  account_id   = "renalplate-backend"
  display_name = "RenalPlate FastAPI runtime"
}

resource "google_project_iam_custom_role" "firebase_auth" {
  project     = local.firebase_project
  role_id     = "renalplateBackendAuthLookup"
  title       = "RenalPlate backend Auth lookup"
  permissions = ["firebaseauth.users.get"]
}

resource "google_project_iam_member" "firebase_auth" {
  project = local.firebase_project
  role    = google_project_iam_custom_role.firebase_auth.name
  member  = google_service_account.backend.member
}

resource "google_project_iam_custom_role" "firestore" {
  project = local.firebase_project
  role_id = "renalplateBackendFirestore"
  title   = "RenalPlate backend Firestore transactions"
  permissions = [
    "datastore.databases.get",
    "datastore.entities.get",
    "datastore.entities.create",
    "datastore.entities.update",
  ]
}

resource "google_project_iam_member" "firestore" {
  project = local.firebase_project
  role    = google_project_iam_custom_role.firestore.name
  member  = google_service_account.backend.member

  condition {
    title      = "default-firestore-database"
    expression = "resource.name == 'projects/${local.firebase_project}/databases/(default)'"
  }
}

variable "retain_us_backend" {
  type        = bool
  description = "Enable the retired legacy US FastAPI service explicitly."
  default     = false
}

variable "us_backend_deletion_protection" {
  type        = bool
  description = "Use false for the legacy service retirement plan."
  default     = true
}

moved {
  from = google_cloud_run_v2_service.backend
  to   = google_cloud_run_v2_service.backend[0]
}

resource "google_cloud_run_v2_service" "backend" {
  count                = var.retain_us_backend ? 1 : 0
  name                 = "renalplate-backend"
  location             = local.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = true
  deletion_protection  = var.us_backend_deletion_protection

  scaling {
    min_instance_count = 0
    max_instance_count = 2
  }

  template {
    service_account                  = google_service_account.backend.email
    timeout                          = "1020s"
    max_instance_request_concurrency = 8

    dynamic "vpc_access" {
      for_each = var.private_model == null ? [] : [var.private_model]
      content {
        egress = "PRIVATE_RANGES_ONLY"
        network_interfaces {
          network    = vpc_access.value.network
          subnetwork = vpc_access.value.subnetwork
        }
      }
    }

    containers {
      image = var.image

      ports {
        container_port = 8080
      }

      resources {
        cpu_idle = true
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      dynamic "env" {
        for_each = local.environment
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }

  lifecycle {
    precondition {
      condition     = var.image != null
      error_message = "Provide an immutable image when enabling the retired US backend."
    }
  }

  depends_on = [
    google_project_iam_member.firebase_auth,
    google_project_iam_member.firestore,
  ]
}

output "backend_uri" {
  value = one(google_cloud_run_v2_service.backend[*].uri)
}
