variable "name_prefix" {
  description = "Prefijo usado para nombrar el tema SNS, las colas SQS y sus alarmas."
  type        = string
}

variable "max_receive_count" {
  description = "Intentos de entrega de un mensaje antes de enviarlo a su cola de mensajes fallidos (DLQ)."
  type        = number
  default     = 3
}

variable "visibility_timeout_seconds" {
  description = "Segundos que un mensaje queda oculto mientras un consumidor lo procesa."
  type        = number
  default     = 60
}

variable "tags" {
  description = "Tags comunes aplicados a los recursos de mensajería."
  type        = map(string)
  default     = {}
}

variable "queue_age_threshold_seconds" {
  description = "Antigüedad máxima en segundos del mensaje más viejo de una cola antes de disparar la alarma."
  type        = number
  default     = 30
}

variable "alarm_actions" {
  description = "ARNs notificados por las alarmas de las colas."
  type        = list(string)
  default     = []
}