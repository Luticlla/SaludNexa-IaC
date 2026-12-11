variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
}

variable "user_pool_deletion_protection" {
  description = "Impedir que se borre el grupo de usuarios de Cognito (en producción siempre true)."
  type        = bool
  default     = false
}

variable "backup_retention_days" {
  description = "Días que AWS Backup conserva cada respaldo diario."
  type        = number
  default     = 7
}

variable "tags" {
  description = "Etiquetas comunes de los recursos."
  type        = map(string)
  default     = {}
}
