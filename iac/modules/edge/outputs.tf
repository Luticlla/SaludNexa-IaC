output "url" {
  description = "Dirección pública de SaludNexa (página, y API en /api)."
  value       = "https://${var.domain == null ? aws_cloudfront_distribution.this.domain_name : var.domain.name}"
}

output "web_bucket_name" {
  description = "Bucket donde se sube frontend/dist."
  value       = aws_s3_bucket.web.bucket
}

output "distribution_id" {
  description = "Id de la distribución de CloudFront (para invalidar la caché tras subir la página)."
  value       = aws_cloudfront_distribution.this.id
}
