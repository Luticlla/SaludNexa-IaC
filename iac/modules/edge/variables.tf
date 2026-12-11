variable "name_prefix" {
  description = "Prefijo de los nombres de los recursos."
  type        = string
}

variable "alb_dns_name" {
  description = "DNS del ALB: CloudFront le reenvía las peticiones /api/*."
  type        = string
}

variable "alb_zone_id" {
  description = "Zona alojada del ALB, para el alias origen.<dominio>. Solo se usa con domain."
  type        = string
  default     = null
}

variable "domain" {
  description = "Dominio propio con su zona de Route 53 y su certificado de ACM (us-east-1, ya emitido). null: se usa *.cloudfront.net y el tramo al ALB va por HTTP."
  type = object({
    name            = string
    zone_id         = string
    certificate_arn = string
  })
  default = null
}

variable "enable_waf" {
  description = "Crear el WAF de CloudFront (cobra una cuota mensual por web ACL y por regla, más un monto por petición)."
  type        = bool
  default     = true
}

variable "waf_requests_per_5_minutes" {
  description = "Peticiones que una misma IP puede hacer cada 5 minutos antes de que el WAF la bloquee."
  type        = number
  default     = 2000
}

variable "bucket_force_destroy" {
  description = "Permitir que destroy borre el bucket de la página aunque tenga archivos."
  type        = bool
  default     = false
}

variable "tags" {
  description = "Etiquetas comunes de los recursos."
  type        = map(string)
  default     = {}
}
