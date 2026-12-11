variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
}

variable "lambdas_path" {
  description = "Ruta a la carpeta lambdas/ del repositorio."
  type        = string
}

variable "task_role_names" {
  description = "Roles de tarea de ECS que crean reuniones de Chime."
  type        = list(string)
}

variable "chat_tables" {
  description = "Nombres y ARN de las tablas de DynamoDB del chat."
  type = object({
    connections_name = string
    connections_arn  = string
    messages_name    = string
    messages_arn     = string
  })
}

variable "log_retention_days" {
  description = "Días que se guardan los logs de la Lambda del chat."
  type        = number
}

variable "kms_key_arn" {
  description = "Clave KMS que cifra los logs de la Lambda del chat."
  type        = string
}

variable "secret_recovery_days" {
  description = "Días antes de borrar de verdad el secreto del chat (0: al instante)."
  type        = number
  default     = 7
}

variable "messages_per_second" {
  description = "Mensajes por segundo que acepta el chat en total (protege contra abusos y la factura)."
  type        = number
  default     = 100
}

variable "tags" {
  description = "Etiquetas comunes de los recursos."
  type        = map(string)
  default     = {}
}
