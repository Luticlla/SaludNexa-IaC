data "aws_secretsmanager_secret" "mercadopago" {
  count = var.enable_mercadopago ? 1 : 0

  name = "${lower(var.project)}/${var.environment}/mercadopago"
}

data "aws_route53_zone" "main" {
  count = var.domain_name == null ? 0 : 1

  name = var.domain_name
}

data "aws_acm_certificate" "main" {
  count = var.domain_name == null ? 0 : 1

  domain      = var.domain_name
  statuses    = ["ISSUED"]
  most_recent = true
}

locals {
  name_prefix     = lower("${var.project}-${var.environment}")
  certificate_arn = try(data.aws_acm_certificate.main[0].arn, "")
  site_domain     = var.domain_name == null ? null : (var.environment == "prod" ? var.domain_name : "${var.environment}.${var.domain_name}")
  service_names   = toset(keys(var.services))

  api_environment = merge(
    {
      ENTORNO    = var.environment
      AWS_REGION = var.aws_region
      MODO_PAGOS = var.enable_mercadopago ? "mercadopago" : "simulado"
      BD_SSL     = "true"
    },
    var.enable_mercadopago ? { MP_CREDENCIALES = var.mp_credentials } : {},
    var.enable_messaging ? {
      MODO_EVENTOS         = "sns"
      SNS_TEMA_EVENTOS_ARN = module.messaging[0].events_topic_arn
      MODO_RECORDATORIOS   = "scheduler"
      SCHEDULER_GRUPO      = module.messaging[0].scheduler_group_name
      SCHEDULER_ROL_ARN    = module.messaging[0].scheduler_role_arn
    } : {},
    var.enable_realtime ? {
      MODO_CHIME = "chime"
      CHAT_URL   = module.realtime[0].chat_url
    } : {},
    var.enable_auth ? {
      COGNITO_USER_POOL_ID = module.auth[0].user_pool_id
      COGNITO_CLIENT_ID    = module.auth[0].user_pool_client_id
    } : {},
    var.enable_data ? {
      BD_HOST    = module.data[0].rds_address
      BD_PUERTO  = tostring(module.data[0].rds_port)
      BD_NOMBRE  = module.data[0].db_name
      BD_USUARIO = module.data[0].master_username
    } :
    # Sin RDS la API igual exige BD_CONTRASENA para arrancar; la conexión nunca se abre.
    { BD_CONTRASENA = "sin-base-de-datos" }
  )
  api_secrets = merge(
    var.enable_data ? { BD_CONTRASENA = "${module.data[0].rds_master_secret_arn}:password::" } : {},
    var.enable_realtime ? { CHAT_SECRETO = module.realtime[0].chat_secret_arn } : {},
    var.enable_mercadopago ? {
      MP_TOKEN_ACCESO    = "${data.aws_secretsmanager_secret.mercadopago[0].arn}:token::"
      MP_SECRETO_WEBHOOK = "${data.aws_secretsmanager_secret.mercadopago[0].arn}:webhook::"
    } : {},
  )

  common_tags = merge(
    {
      Project     = var.project
      Environment = var.environment
      ManagedBy   = "Terraform"
    },
    var.tags
  )
}

module "network" {
  source = "../../modules/network"

  name_prefix                           = local.name_prefix
  vpc_cidr                              = var.vpc_cidr
  availability_zones                    = var.availability_zones
  public_subnet_cidrs                   = var.public_subnet_cidrs
  app_subnet_cidrs                      = var.app_subnet_cidrs
  database_subnet_cidrs                 = var.database_subnet_cidrs
  nat_gateway_per_az                    = var.nat_gateway_per_az
  enable_interface_endpoints            = var.enable_interface_endpoints
  interface_endpoint_security_group_ids = [module.security.endpoints_security_group_id]
  kms_key_arn                           = module.monitoring.kms_key_arn
  flow_log_retention_days               = var.log_retention_days
  tags                                  = local.common_tags
}

module "security" {
  source = "../../modules/security"

  name_prefix   = local.name_prefix
  vpc_id        = module.network.vpc_id
  service_ports = toset([for service in values(var.services) : service.port])
  alb_port      = local.certificate_arn == "" ? 80 : 443
  tags          = local.common_tags
}

module "data" {
  count  = var.enable_data ? 1 : 0
  source = "../../modules/data"

  name_prefix           = local.name_prefix
  database_subnet_ids   = module.network.database_subnet_ids
  rds_security_group_id = module.security.rds_security_group_id
  backup_retention_days = var.rds_backup_retention_days
  multi_az              = var.rds_multi_az
  tags                  = local.common_tags
}

module "messaging" {
  count  = var.enable_messaging ? 1 : 0
  source = "../../modules/messaging"

  name_prefix         = local.name_prefix
  lambdas_path        = "${path.root}/../../../lambdas"
  task_role_names     = [for name in ["citas-svc", "pagos-svc"] : module.iam.task_role_names[name]]
  priority_table_name = module.data[0].dynamodb_table_names.appointment_priority
  priority_table_arn  = module.data[0].dynamodb_table_arns.appointment_priority
  sender_email        = var.sender_email
  test_emails         = var.test_emails
  enable_sms          = var.enable_sms
  log_retention_days  = var.log_retention_days
  kms_key_arn         = module.monitoring.kms_key_arn
  alarm_actions       = concat(var.alarm_actions, [module.monitoring.sns_topic_arn])
  tags                = local.common_tags
}

module "realtime" {
  count  = var.enable_realtime ? 1 : 0
  source = "../../modules/realtime"

  name_prefix     = local.name_prefix
  lambdas_path    = "${path.root}/../../../lambdas"
  task_role_names = [module.iam.task_role_names["teleconsulta-svc"]]
  chat_tables = {
    connections_name = module.data[0].dynamodb_table_names.chat_connections
    connections_arn  = module.data[0].dynamodb_table_arns.chat_connections
    messages_name    = module.data[0].dynamodb_table_names.chat_messages
    messages_arn     = module.data[0].dynamodb_table_arns.chat_messages
  }
  log_retention_days   = var.log_retention_days
  kms_key_arn          = module.monitoring.kms_key_arn
  secret_recovery_days = var.secret_recovery_days
  tags                 = local.common_tags
}

module "auth" {
  count  = var.enable_auth ? 1 : 0
  source = "../../modules/auth"

  name_prefix = local.name_prefix
  tags        = local.common_tags
}

module "edge" {
  count  = var.enable_edge ? 1 : 0
  source = "../../modules/edge"

  name_prefix  = local.name_prefix
  alb_dns_name = module.alb.alb_dns_name
  alb_zone_id  = module.alb.alb_zone_id
  enable_waf   = var.enable_waf
  domain = var.domain_name == null ? null : {
    name            = local.site_domain
    zone_id         = data.aws_route53_zone.main[0].zone_id
    certificate_arn = local.certificate_arn
  }
  bucket_force_destroy = true
  tags                 = local.common_tags
}

module "iam" {
  source = "../../modules/iam"

  name_prefix   = local.name_prefix
  service_names = local.service_names
  secret_arns = concat(
    var.enable_data ? [module.data[0].rds_master_secret_arn] : [],
    var.enable_realtime ? [module.realtime[0].chat_secret_arn] : [],
    var.enable_mercadopago ? [data.aws_secretsmanager_secret.mercadopago[0].arn] : [],
  )
  tags = local.common_tags
}

module "ecr" {
  source = "../../modules/ecr"

  name_prefix           = local.name_prefix
  image_retention_count = var.ecr_image_retention_count
  tags                  = local.common_tags
}

module "monitoring" {
  source = "../../modules/monitoring"

  name_prefix    = local.name_prefix
  alert_email    = var.alert_email
  cluster_name   = module.ecs.cluster_name
  service_names  = module.ecs.service_names
  alb_arn_suffix = module.alb.alb_arn_suffix
  tags           = local.common_tags
}

module "ecs" {
  source = "../../modules/ecs"

  name_prefix                        = local.name_prefix
  services                           = var.services
  log_retention_days                 = var.log_retention_days
  kms_key_arn                        = module.monitoring.kms_key_arn
  aws_region                         = var.aws_region
  container_image                    = "${module.ecr.repository_url}:${var.image_tag}"
  container_environment              = local.api_environment
  container_secrets                  = local.api_secrets
  execution_role_arn                 = module.iam.execution_role_arn
  task_role_arns                     = module.iam.task_role_arns
  app_subnet_ids                     = module.network.app_subnet_ids
  task_security_group_id             = module.security.tasks_security_group_id
  target_group_arns                  = module.alb.target_group_arns
  deployment_minimum_healthy_percent = var.deployment_minimum_healthy_percent
  deployment_maximum_percent         = var.deployment_maximum_percent
  cpu_target_value                   = var.cpu_target_value
  scale_out_cooldown                 = var.scale_out_cooldown
  scale_in_cooldown                  = var.scale_in_cooldown
  cpu_alarm_threshold                = var.cpu_alarm_threshold
  cpu_alarm_evaluation_periods       = var.cpu_alarm_evaluation_periods
  alarm_actions                      = concat(var.alarm_actions, [module.monitoring.sns_topic_arn])
  tags                               = local.common_tags

  depends_on = [module.iam]
}

module "alb" {
  source = "../../modules/alb"

  name_prefix                = local.name_prefix
  vpc_id                     = module.network.vpc_id
  public_subnet_ids          = module.network.public_subnet_ids
  security_group_id          = module.security.alb_security_group_id
  certificate_arn            = local.certificate_arn
  services                   = var.services
  health_check_path          = var.health_check_path
  health_check_matcher       = var.health_check_matcher
  alb_5xx_threshold_percent  = var.alb_5xx_threshold_percent
  alb_5xx_evaluation_periods = var.alb_5xx_evaluation_periods
  alarm_actions              = concat(var.alarm_actions, [module.monitoring.sns_topic_arn])
  tags                       = local.common_tags
}
