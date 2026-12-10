output "service_id" {
  description = "Cloud Run v2 resource identifier."
  value       = google_cloud_run_v2_service.model.id
}

output "service_uri" {
  description = "IAM-protected Cloud Run URL. Use this origin as the backend model URL and default IAM audience."
  value       = google_cloud_run_v2_service.model.uri
}
