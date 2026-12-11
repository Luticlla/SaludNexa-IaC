variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
}

variable "lambdas_path" {
  description = "Ruta a la carpeta lambdas/ del repositorio."
  type        = string
}

variable "task_role_names" {
  description = "Roles de tarea de ECS que publican eventos y crean recordatorios."
  type        = list(string)
}

variable "priority_table_name" {
  description = "Tabla de DynamoDB donde la Lambda priorizar guarda la prioridad."
  type        = string
}

variable "priority_table_arn" {
  description = "ARN de la tabla de prioridades."
  type        = string
}

variable "sender_email" {
  description = "Correo remitente de los avisos (SES lo verifica por correo). Vacío: no se envían correos."
  type        = string
  default     = ""
}

variable "test_emails" {
  description = "Correos de destino a verificar mientras SES esté en modo sandbox."
  type        = list(string)
  default     = []
}

variable "enable_sms" {
  description = "Enviar también SMS con SNS."
  type        = bool
  default     = false
}

variable "log_retention_days" {
  description = "Días que se guardan los logs de las Lambdas."
  type        = number
}

variable "kms_key_arn" {
  description = "Clave KMS que cifra los logs de las Lambdas."
  type        = string
}

variable "alarm_actions" {
  description = "ARN a los que avisan las alarmas de las DLQ."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Etiquetas comunes de los recursos."
  type        = map(string)
  default     = {}
}
