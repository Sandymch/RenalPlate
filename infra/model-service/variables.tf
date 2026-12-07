variable "project_id" {
  description = "Existing Google Cloud project."
  type        = string
  default     = "project-cf7216ca-4949-4861-9d5"
}

variable "region" {
  description = "Cloud Run region."
  type        = string
  default     = "asia-southeast1"
}

variable "service_name" {
  description = "Cloud Run model service name."
  type        = string
  default     = "renalplate-model"
}

variable "runtime_service_account_id" {
  description = "Account ID of the existing model runtime service account in the project."
  type        = string
  default     = "renalplate-model"
}

variable "weights_bucket" {
  description = "Existing bucket containing qwen3-vl-4b/ at its root."
  type        = string
  default     = "project-cf7216ca-4949-4861-9d5-models-sg"
}

variable "image" {
  description = "Existing Artifact Registry image referenced by immutable SHA-256 digest."
  type        = string
  default     = "asia-southeast1-docker.pkg.dev/project-cf7216ca-4949-4861-9d5/renalplate-images/renalplate-model@sha256:32e00874771c3d2c9fe588934231062c17ee9685ecf8925139a0d7bf66970b95"

  validation {
    condition     = can(regex("^[a-z0-9-]+-docker[.]pkg[.]dev/[a-z0-9_./-]+@sha256:[0-9a-f]{64}$", var.image))
    error_message = "Use an Artifact Registry Docker image pinned to a SHA-256 digest."
  }
}

variable "revision" {
  description = "Cloud Run template revision name. Update it with the image on each release."
  type        = string
  default     = "renalplate-model-serving-boundary-sg-registry"
}

variable "backend_invoker_service_accounts" {
  description = "Explicit backend service account emails to grant service-level Cloud Run invocation."
  type        = set(string)
  default     = ["renalplate-backend@project-cf7216ca-4949-4861-9d5.iam.gserviceaccount.com"]

  validation {
    condition     = alltrue([for email in var.backend_invoker_service_accounts : can(regex("^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+[.]gserviceaccount[.]com$", email))])
    error_message = "Use explicit Google service account email addresses."
  }
}
