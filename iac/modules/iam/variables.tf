variable "name_prefix" {
  description = "Prefix used to name the IAM roles."
  type        = string
}

variable "service_names" {
  description = "Names of the ECS services that require a dedicated task role."
  type        = set(string)
}

variable "secret_arns" {
  description = "Secretos que el rol de ejecución puede leer para inyectarlos en los contenedores."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Common tags applied to the IAM roles."
  type        = map(string)
  default     = {}
}
