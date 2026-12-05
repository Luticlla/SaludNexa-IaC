variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
}

variable "database_subnet_ids" {
  description = "Subredes privadas de datos donde vive RDS."
  type        = list(string)
}

variable "rds_security_group_id" {
  description = "Security group de RDS."
  type        = string
}

variable "db_name" {
  description = "Nombre de la base de datos que se crea en PostgreSQL."
  type        = string
  default     = "saludnexa"
}

variable "master_username" {
  description = "Usuario administrador de RDS ('admin' está reservado)."
  type        = string
  default     = "saludnexa_admin"
}

variable "engine_version" {
  description = "Versión mayor de PostgreSQL; RDS aplica las menores solo."
  type        = string
  default     = "18"
}

variable "instance_class" {
  description = "Clase de la instancia de RDS."
  type        = string
  default     = "db.t4g.micro"
}

variable "allocated_storage" {
  description = "Almacenamiento de RDS en GB."
  type        = number
  default     = 20
}

variable "multi_az" {
  description = "Mantener una réplica en espera en otra zona (duplica el costo)."
  type        = bool
  default     = false
}

variable "backup_retention_days" {
  description = "Días que se guardan los respaldos automáticos de RDS."
  type        = number
  default     = 7
}

variable "deletion_protection" {
  description = "Impedir que RDS se borre, incluso con terraform destroy."
  type        = bool
  default     = false
}

variable "skip_final_snapshot" {
  description = "No guardar un snapshot final al borrar RDS."
  type        = bool
  default     = true
}

variable "dynamodb_point_in_time_recovery" {
  description = "Activar la recuperación a un punto en el tiempo de DynamoDB (cobra aparte)."
  type        = bool
  default     = false
}

variable "tags" {
  description = "Etiquetas comunes de los recursos."
  type        = map(string)
  default     = {}
}
