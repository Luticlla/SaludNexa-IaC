output "repository_url" {
  description = "URL del repositorio de la imagen de la API."
  value       = aws_ecr_repository.this.repository_url
}

output "repository_arn" {
  description = "ARN del repositorio de la imagen de la API."
  value       = aws_ecr_repository.this.arn
}

output "repository_name" {
  description = "Nombre del repositorio de la imagen de la API."
  value       = aws_ecr_repository.this.name
}
