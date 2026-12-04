variable "project_id" {
  description = "Existing Google Cloud project."
  type        = string
  default     = "project-cf7216ca-4949-4861-9d5"
}

variable "region" {
  description = "Cloud Run region."
  type        = string
  default     = "us-central1"
}

variable "runtime_service_account_id" {
  description = "Account ID of the existing model runtime service account in the project."
  type        = string
  default     = "renalplate-model"
}

variable "weights_bucket" {
  description = "Existing bucket containing qwen3-vl-4b/ at its root."
  type        = string
  default     = "project-cf7216ca-4949-4861-9d5-models"
}

variable "image" {
  description = "Existing Artifact Registry image referenced by immutable SHA-256 digest."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+-docker[.]pkg[.]dev/[a-z0-9_-]+/renalplate-images/renalplate-model-cpu@sha256:[0-9a-f]{64}$", var.image))
    error_message = "Use an Artifact Registry Docker image pinned to a SHA-256 digest."
  }
}

variable "backend_invoker_service_accounts" {
  description = "Explicit backend service account emails to grant service-level Cloud Run invocation."
  type        = set(string)
  default     = []

  validation {
    condition     = alltrue([for email in var.backend_invoker_service_accounts : can(regex("^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+[.]gserviceaccount[.]com$", email))])
    error_message = "Use explicit Google service account email addresses."
  }
}

variable "model_path" {
  description = "Absolute checkpoint path inside the Cloud Run container."
  type        = string
  default     = "/opt/models/qwen3-vl-4b"

  validation {
    condition     = contains(["/opt/models/qwen3-vl-4b", "/opt/baked-models/qwen3-vl-4b"], var.model_path)
    error_message = "Use the mounted checkpoint path or the baked diagnostic checkpoint path."
  }
}
