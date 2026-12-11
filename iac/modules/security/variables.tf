variable "name_prefix" {
  description = "Prefix used to name the security groups."
  type        = string
}

variable "vpc_id" {
  description = "ID of the VPC where the security groups are created."
  type        = string
}

variable "service_ports" {
  description = "Unique container ports exposed by the ECS services."
  type        = set(number)
}

variable "database_port" {
  description = "Puerto de PostgreSQL que el SG de RDS abre a las tareas de ECS."
  type        = number
  default     = 5432
}

variable "tags" {
  description = "Common tags applied to the security groups."
  type        = map(string)
  default     = {}
}

variable "alb_port" {
  description = "Puerto del ALB abierto a CloudFront: 80 sin certificado, 443 con certificado."
  type        = number
  default     = 80
}
