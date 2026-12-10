locals {
  singapore_firebase_project = "renalplate-ff553"
}

variable "singapore_backend_image" {
  type        = string
  description = "Digest-pinned image from the Singapore Registry for the Singapore FastAPI service."
  default     = "asia-southeast1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend@sha256:b1ebcf2b082e28c275bb8155225fa44600d81932ab38090635cffc6418a9716d"

  validation {
    condition = can(regex(
      "^asia-southeast1-docker[.]pkg[.]dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-backend@sha256:[a-f0-9]{64}$",
      var.singapore_backend_image,
    ))
    error_message = "Use an immutable renalplate-backend digest in the Singapore Registry."
  }
}

resource "google_project_iam_custom_role" "singapore_firebase_auth" {
  project     = local.singapore_firebase_project
  role_id     = google_project_iam_custom_role.firebase_auth.role_id
  title       = google_project_iam_custom_role.firebase_auth.title
  permissions = google_project_iam_custom_role.firebase_auth.permissions
}

resource "google_project_iam_member" "singapore_firebase_auth" {
  project = local.singapore_firebase_project
  role    = google_project_iam_custom_role.singapore_firebase_auth.name
  member  = google_service_account.backend.member
}

resource "google_project_iam_custom_role" "singapore_firestore" {
  project     = local.singapore_firebase_project
  role_id     = google_project_iam_custom_role.firestore.role_id
  title       = google_project_iam_custom_role.firestore.title
  permissions = google_project_iam_custom_role.firestore.permissions
}

resource "google_project_iam_member" "singapore_firestore" {
  project = local.singapore_firebase_project
  role    = google_project_iam_custom_role.singapore_firestore.name
  member  = google_service_account.backend.member

  condition {
    title      = "default-firestore-database"
    expression = "resource.name == 'projects/${local.singapore_firebase_project}/databases/(default)'"
  }
}

resource "google_cloud_run_v2_service" "singapore" {
  name                 = "renalplate-backend"
  location             = "asia-southeast1"
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = true
  deletion_protection  = true

  scaling {
    min_instance_count = 0
    max_instance_count = 2
  }

  template {
    service_account                  = google_service_account.backend.email
    timeout                          = "1020s"
    max_instance_request_concurrency = 8

    containers {
      image = var.singapore_backend_image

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
        for_each = merge(local.environment, {
          GOOGLE_CLOUD_PROJECT = local.singapore_firebase_project
        })
        content {
          name  = env.key
          value = env.value
        }
      }
    }
  }

  lifecycle {
    precondition {
      condition     = var.private_model == null
      error_message = "The Singapore FastAPI service must use the IAM-protected Cloud Run model."
    }
  }

  depends_on = [
    google_project_iam_member.singapore_firebase_auth,
    google_project_iam_member.singapore_firestore,
  ]
}

output "singapore_backend_uri" {
  value       = google_cloud_run_v2_service.singapore.uri
  description = "Singapore FastAPI origin to use after cutover acceptance."
}
