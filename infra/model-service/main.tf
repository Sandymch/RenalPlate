data "google_service_account" "runtime" {
  project    = var.project_id
  account_id = var.runtime_service_account_id
}

resource "google_storage_bucket_iam_member" "runtime_weights" {
  bucket = var.weights_bucket
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${data.google_service_account.runtime.email}"
}

resource "google_cloud_run_v2_service" "model" {
  project              = var.project_id
  name                 = var.service_name
  location             = var.region
  ingress              = "INGRESS_TRAFFIC_ALL"
  invoker_iam_disabled = false
  deletion_protection  = true

  scaling {
    min_instance_count = 0
    max_instance_count = 1
  }

  template {
    execution_environment            = "EXECUTION_ENVIRONMENT_GEN2"
    service_account                  = data.google_service_account.runtime.email
    timeout                          = "180s"
    max_instance_request_concurrency = 1
    gpu_zonal_redundancy_disabled    = true

    node_selector {
      accelerator = "nvidia-l4"
    }

    containers {
      image = var.image

      ports {
        container_port = 8080
      }

      resources {
        cpu_idle = false
        limits = {
          cpu              = "4"
          memory           = "16Gi"
          "nvidia.com/gpu" = "1"
        }
      }

      startup_probe {
        period_seconds    = 5
        timeout_seconds   = 1
        failure_threshold = 48

        tcp_socket {
          port = 8080
        }
      }

      volume_mounts {
        name       = "model-weights"
        mount_path = "/opt/models"
      }

      env {
        name  = "MODEL_PATH"
        value = "/opt/models/qwen3-vl-4b"
      }

      env {
        name  = "HF_HUB_OFFLINE"
        value = "1"
      }

      env {
        name  = "TRANSFORMERS_OFFLINE"
        value = "1"
      }
    }

    volumes {
      name = "model-weights"
      gcs {
        bucket    = var.weights_bucket
        read_only = true
      }
    }
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_storage_bucket_iam_member.runtime_weights]
}

resource "google_cloud_run_v2_service_iam_member" "backend_invoker" {
  for_each = var.backend_invoker_service_accounts

  project  = google_cloud_run_v2_service.model.project
  location = google_cloud_run_v2_service.model.location
  name     = google_cloud_run_v2_service.model.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${each.value}"
}
