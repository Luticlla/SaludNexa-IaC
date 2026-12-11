variable "aws_account_id" {
  description = "Cuenta de AWS del proyecto. Terraform se niega a operar en cualquier otra."
  type        = string
  default     = "493761106174"
}

variable "aws_region" {
  description = "Región del bucket del estado y de los recursos que despliega el rol."
  type        = string
  default     = "us-east-1"
}

variable "environments" {
  description = "Ambientes que despliega GitHub Actions: cada uno tiene su rol, sus políticas, su secreto de Mercado Pago y su estado."
  type        = set(string)
  default     = ["dev", "prod"]
}

variable "state_bucket_name" {
  description = "Nombre del bucket del estado remoto (único en todo S3)."
  type        = string
  default     = "saludnexa-bucket-dev"
}

variable "github_owner" {
  description = "Usuario u organización dueña del repositorio en GitHub."
  type        = string
  default     = "Luticlla"
}

variable "github_owner_id" {
  description = "ID inmutable del dueño en GitHub (parte del subject OIDC)."
  type        = string
  default     = "212409523"
}

variable "github_repository" {
  description = "Nombre del repositorio en GitHub."
  type        = string
  default     = "SaludNexa-IaC"
}

variable "github_repository_id" {
  description = "ID inmutable del repositorio en GitHub (parte del subject OIDC)."
  type        = string
  default     = "1440410856"
}

variable "domain_name" {
  description = "Dominio de prod; su zona de Route 53 y su certificado viven aquí para que los NS no cambien al destruir prod."
  type        = string
  default     = "saludnexa.dpdns.org"
}
