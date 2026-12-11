variable "aws_region" {
  description = "AWS region where the SaludNexa core is deployed."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project name used as a prefix and in common tags."
  type        = string
  default     = "SaludNexa"
}

variable "environment" {
  description = "Deployment environment name."
  type        = string
  default     = "dev"
}

variable "vpc_cidr" {
  description = "CIDR block assigned to the VPC."
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "Primary AZ for compute and the secondary AZ required by the ALB."
  type = object({
    primary   = string
    secondary = string
  })
  default = {
    primary   = "us-east-1a"
    secondary = "us-east-1b"
  }
}

variable "public_subnet_cidrs" {
  description = "CIDR de las subredes públicas (ALB y NAT) en cada zona."
  type = object({
    a = string
    b = string
  })
  default = {
    a = "10.0.1.0/24"
    b = "10.0.2.0/24"
  }
}

variable "app_subnet_cidrs" {
  description = "CIDR de las subredes privadas de aplicación (ECS) en cada zona."
  type = object({
    a = string
    b = string
  })
  default = {
    a = "10.0.11.0/24"
    b = "10.0.12.0/24"
  }
}

variable "database_subnet_cidrs" {
  description = "CIDR de las subredes privadas de datos (RDS) en cada zona."
  type = object({
    a = string
    b = string
  })
  default = {
    a = "10.0.21.0/24"
    b = "10.0.22.0/24"
  }
}

variable "nat_gateway_per_az" {
  description = "true: un NAT por zona (alta disponibilidad, para la demo). false: un solo NAT (desarrollo, más barato)."
  type        = bool
  default     = false
}

variable "enable_interface_endpoints" {
  description = "Crear los VPC endpoints de interfaz de SNS, SQS y Secrets Manager (cobran por hora; apagados en desarrollo)."
  type        = bool
  default     = false
}

variable "enable_data" {
  description = "Crear RDS y las tablas de DynamoDB (RDS cobra por hora y tarda unos 10 minutos)."
  type        = bool
  default     = true
}

variable "enable_mercadopago" {
  description = "Cobrar con Mercado Pago (credenciales de prueba) usando el token del secreto <proyecto>/<ambiente>/mercadopago del bootstrap. false: pagos simulados."
  type        = bool
  default     = true
}

variable "enable_messaging" {
  description = "Crear SNS, SQS, las Lambdas notificar y priorizar, Scheduler y SES. Requiere enable_data."
  type        = bool
  default     = true

  validation {
    condition     = !var.enable_messaging || var.enable_data
    error_message = "enable_messaging necesita las tablas de DynamoDB: activa también enable_data."
  }
}

variable "enable_realtime" {
  description = "Crear el chat (API Gateway WebSocket y Lambda) y los permisos de Chime. Requiere enable_data."
  type        = bool
  default     = true

  validation {
    condition     = !var.enable_realtime || var.enable_data
    error_message = "enable_realtime necesita las tablas de DynamoDB: activa también enable_data."
  }
}

variable "enable_auth" {
  description = "Crear Cognito (usuarios y grupos) y el plan diario de AWS Backup."
  type        = bool
  default     = true
}

variable "enable_edge" {
  description = "Crear el bucket de la página, CloudFront (con la función que quita /api) y, si enable_waf, el WAF."
  type        = bool
  default     = true
}

variable "enable_waf" {
  description = "Crear el WAF de CloudFront cuando enable_edge está activo (tiene cuota mensual fija)."
  type        = bool
  default     = true
}

variable "sender_email" {
  description = "Correo remitente de los avisos; SES le envía un correo de verificación. Vacío: no se envían correos."
  type        = string
  default     = ""
}

variable "test_emails" {
  description = "Correos de destino a verificar en SES mientras esté en modo sandbox."
  type        = list(string)
  default     = []
}

variable "mp_credentials" {
  description = "Tipo de credenciales de Mercado Pago (MP_CREDENCIALES): prueba o produccion. Solo se usa con enable_mercadopago."
  type        = string
  default     = "prueba"
}

variable "rds_multi_az" {
  description = "RDS con standby en la otra zona (Multi-AZ)."
  type        = bool
  default     = false
}

variable "rds_backup_retention_days" {
  description = "Días de respaldo automático de RDS. El plan gratuito de AWS rechaza más de 1."
  type        = number
  default     = 1
}

variable "secret_recovery_days" {
  description = "Días de recuperación del secreto del chat tras borrarlo. 0: se borra al instante y el siguiente despliegue puede recrearlo con el mismo nombre."
  type        = number
  default     = 0
}

variable "enable_sms" {
  description = "La Lambda notificar también envía SMS."
  type        = bool
  default     = false
}

variable "services" {
  description = "ECS services keyed by name, including container port, ALB routes, Fargate size, and autoscaling bounds."
  type = map(object({
    port   = number
    routes = list(string)
    cpu    = number
    memory = number
    min    = number
    max    = number
  }))
  default = {
    citas-svc = {
      port   = 8000
      routes = ["/citas*"]
      cpu    = 512
      memory = 1024
      min    = 1
      max    = 6
    }
    usuarios-svc = {
      port   = 8000
      routes = ["/usuarios*", "/medicos*", "/especialidades", "/regiones", "/docs*"]
      cpu    = 512
      memory = 1024
      min    = 1
      max    = 4
    }
    pagos-svc = {
      port   = 8000
      routes = ["/pagos*"]
      cpu    = 512
      memory = 1024
      min    = 1
      max    = 4
    }
    teleconsulta-svc = {
      port   = 8000
      routes = ["/teleconsulta*"]
      cpu    = 512
      memory = 1024
      min    = 1
      max    = 4
    }
  }

  validation {
    condition = alltrue([
      for service in values(var.services) :
      service.port >= 1 &&
      service.port <= 65535 &&
      service.cpu > 0 &&
      service.memory > 0 &&
      service.min >= 1 &&
      service.max >= service.min
    ])
    error_message = "Each service must define a valid port, positive CPU and memory, and 1 <= min <= max."
  }

  validation {
    condition     = length(distinct(flatten([for service in values(var.services) : service.routes]))) == length(flatten([for service in values(var.services) : service.routes]))
    error_message = "Service routes must be unique."
  }

  validation {
    # Límite del ALB: 5 valores por regla, y aquí hay una regla por servicio.
    condition     = alltrue([for service in values(var.services) : length(service.routes) >= 1 && length(service.routes) <= 5])
    error_message = "Each service needs between 1 and 5 routes."
  }
}

variable "image_tag" {
  description = "Tag de la imagen de la API en ECR (el SHA del commit que sube el workflow)."
  type        = string
}

variable "domain_name" {
  description = "Zona de Route 53 del bootstrap; la página se sirve en <ambiente>.<dominio> con su certificado. null: sin dominio propio."
  type        = string
  default     = "saludnexa.dpdns.org"
}

variable "health_check_path" {
  description = "Path used by the ALB target group health checks."
  type        = string
  default     = "/health"
}

variable "health_check_matcher" {
  description = "HTTP status codes considered healthy by the ALB target groups."
  type        = string
  default     = "200"
}

variable "log_retention_days" {
  description = "Retention in days for each service CloudWatch log group."
  type        = number
  default     = 14
}

variable "ecr_image_retention_count" {
  description = "Number of images kept by each ECR repository lifecycle policy."
  type        = number
  default     = 10
}

variable "deployment_minimum_healthy_percent" {
  description = "Minimum healthy percent during ECS service deployments."
  type        = number
  default     = 100
}

variable "deployment_maximum_percent" {
  description = "Maximum percent of tasks during ECS service deployments."
  type        = number
  default     = 200
}

variable "cpu_target_value" {
  description = "Target average CPU utilization percentage for ECS service autoscaling."
  type        = number
  default     = 60
}

variable "scale_out_cooldown" {
  description = "Scale-out cooldown in seconds for the ECS autoscaling policy."
  type        = number
  default     = 60
}

variable "scale_in_cooldown" {
  description = "Scale-in cooldown in seconds for the ECS autoscaling policy."
  type        = number
  default     = 300
}

variable "cpu_alarm_threshold" {
  description = "CPU utilization percentage that triggers the sustained-high CPU alarm."
  type        = number
  default     = 80
}

variable "cpu_alarm_evaluation_periods" {
  description = "Number of 60-second periods the CPU alarm must breach before firing."
  type        = number
  default     = 5
}

variable "alb_5xx_threshold_percent" {
  description = "ALB 5xx error rate percentage that triggers the alarm."
  type        = number
  default     = 0.1
}

variable "alb_5xx_evaluation_periods" {
  description = "Number of 300-second periods the ALB 5xx alarm must breach before firing."
  type        = number
  default     = 2
}

variable "alert_email" {
  description = "Correo que recibe las notificaciones de las alarmas. Si está vacío no se crea la suscripción."
  type        = string
  default     = ""
}

variable "alarm_actions" {
  description = "ARNs adicionales que notifican las alarmas, además del tema SNS de monitoreo."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Additional tags merged into the common tag set."
  type        = map(string)
  default     = {}
}
