variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos de red."
  type        = string
}

variable "vpc_cidr" {
  description = "Rango CIDR de la VPC."
  type        = string
}

variable "availability_zones" {
  description = "Zonas de disponibilidad: primary aloja la subred a y secondary la subred b de cada capa."
  type = object({
    primary   = string
    secondary = string
  })
}

variable "public_subnet_cidrs" {
  description = "CIDR de las subredes públicas (ALB y NAT) en cada zona."
  type = object({
    a = string
    b = string
  })
}

variable "app_subnet_cidrs" {
  description = "CIDR de las subredes privadas de aplicación (ECS) en cada zona."
  type = object({
    a = string
    b = string
  })
}

variable "database_subnet_cidrs" {
  description = "CIDR de las subredes privadas de datos (RDS), sin salida a internet, en cada zona."
  type = object({
    a = string
    b = string
  })
}

variable "nat_gateway_per_az" {
  description = "true: un NAT por zona (alta disponibilidad). false: un solo NAT en la zona a (más barato)."
  type        = bool
  default     = false
}

variable "enable_interface_endpoints" {
  description = "Crear los VPC endpoints de interfaz de SNS, SQS y Secrets Manager (cobran por hora y por zona)."
  type        = bool
  default     = false
}

variable "interface_endpoint_security_group_ids" {
  description = "Security groups de los VPC endpoints de interfaz."
  type        = list(string)
  default     = []
}

variable "kms_key_arn" {
  description = "ARN de la clave KMS que cifra los flow logs de la VPC."
  type        = string
}

variable "flow_log_retention_days" {
  description = "Días de retención del log group de los flow logs."
  type        = number
}

variable "tags" {
  description = "Etiquetas comunes de los recursos de red."
  type        = map(string)
  default     = {}
}
