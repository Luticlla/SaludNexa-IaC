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

variable "name_prefix" {
  description = "Prefijo de los recursos del entorno; limita lo que puede tocar el rol de despliegue."
  type        = string
  default     = "saludnexa-dev"
}

variable "state_bucket_name" {
  description = "Nombre del bucket del estado remoto (único en todo S3)."
  type        = string
  default     = "saludnexa-bucket-dev"
}

variable "state_key" {
  description = "Clave del estado del entorno dev dentro del bucket."
  type        = string
  default     = "saludnexa/dev/terraform.tfstate"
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

variable "github_environment" {
  description = "Ambiente de GitHub cuyos workflows pueden asumir el rol de despliegue."
  type        = string
  default     = "dev"
}
