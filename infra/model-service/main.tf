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

  traffic {
    type    = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST"
    percent = 100
  }

  traffic {
    type     = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION"
    revision = "renalplate-model-rollback-sg-registry"
    tag      = "rollback-sg-registry"
    percent  = 0
  }

  template {
    revision                         = var.revision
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

      env {
        name  = "MODEL_PATH"
        value = "/opt/baked-models/qwen3-vl-4b"
      }

      env {
        name  = "MODEL_DEVICE"
        value = "cuda"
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

  }

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [client, client_version]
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
