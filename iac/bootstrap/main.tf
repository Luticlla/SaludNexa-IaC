locals {
  oidc_url = "token.actions.githubusercontent.com"
  oidc_arn = "arn:aws:iam::${var.aws_account_id}:oidc-provider/${local.oidc_url}"

  environments = {
    for env in var.environments : env => {
      prefix     = "saludnexa-${env}"
      state_key  = "saludnexa/${env}/terraform.tfstate"
      github_sub = "repo:${var.github_owner}@${var.github_owner_id}/${var.github_repository}@${var.github_repository_id}:environment:${env}"
    }
  }
}

moved {
  from = aws_secretsmanager_secret.mercadopago
  to   = aws_secretsmanager_secret.mercadopago["dev"]
}

moved {
  from = aws_iam_policy.deploy
  to   = aws_iam_policy.deploy["dev"]
}

moved {
  from = aws_iam_policy.deploy_services
  to   = aws_iam_policy.deploy_services["dev"]
}

moved {
  from = aws_iam_role.github_deploy
  to   = aws_iam_role.github_deploy["dev"]
}

moved {
  from = aws_iam_role_policy_attachment.github_deploy
  to   = aws_iam_role_policy_attachment.github_deploy["dev"]
}

moved {
  from = aws_iam_role_policy_attachment.github_deploy_services
  to   = aws_iam_role_policy_attachment.github_deploy_services["dev"]
}

resource "aws_s3_bucket" "state" {
  # checkov:skip=CKV_AWS_145:El estado se cifra con AES256 administrado por S3; una clave KMS propia agrega costo y una dependencia para leer el estado, y se evaluará en producción
  # checkov:skip=CKV2_AWS_62:Nadie consume eventos de este bucket: solo guarda el estado de Terraform y su bloqueo
  # checkov:skip=CKV_AWS_144:El estado se protege con versionado y conserva 90 días las versiones anteriores; replicarlo a otra región duplicaría el costo en un entorno de pruebas
  # checkov:skip=CKV_AWS_18:El bucket bloquea el acceso público y exige TLS; registrar el acceso exigiría otro bucket solo para logs
  bucket = var.state_bucket_name

  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_ownership_controls" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "state" {
  bucket = aws_s3_bucket.state.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "state" {
  bucket = aws_s3_bucket.state.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "state" {
  bucket = aws_s3_bucket.state.id

  rule {
    id     = "expirar-versiones-antiguas"
    status = "Enabled"

    filter {}

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}

data "aws_iam_policy_document" "state_tls_only" {
  statement {
    sid     = "SoloTLS"
    effect  = "Deny"
    actions = ["s3:*"]
    resources = [
      aws_s3_bucket.state.arn,
      "${aws_s3_bucket.state.arn}/*",
    ]

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "state" {
  bucket = aws_s3_bucket.state.id
  policy = data.aws_iam_policy_document.state_tls_only.json

  depends_on = [aws_s3_bucket_public_access_block.state]
}

# Se creó a mano en la consola; Terraform lo adopta sin recrearlo.
import {
  to = aws_iam_openid_connect_provider.github
  id = local.oidc_arn
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://${local.oidc_url}"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_trust" {
  for_each = local.environments

  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.oidc_url}:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "${local.oidc_url}:sub"
      values   = [each.value.github_sub]
    }
  }
}

resource "aws_iam_policy" "deploy" {
  for_each = local.environments

  name        = "${each.value.prefix}-despliegue"
  description = "Permisos de Terraform para desplegar ${each.value.prefix} desde GitHub Actions."
  policy = jsonencode(jsondecode(templatefile("${path.module}/politicas/despliegue.json.tftpl", {
    account_id   = var.aws_account_id
    region       = var.aws_region
    prefix       = each.value.prefix
    state_bucket = var.state_bucket_name
    state_key    = each.value.state_key
    state_lock   = "${each.value.state_key}.tflock"
    state_prefix = dirname(each.value.state_key)
  })))
}

# Vive en el bootstrap para sobrevivir al destroy de envs/dev; el token se carga a mano con put-secret-value.
resource "aws_secretsmanager_secret" "mercadopago" {
  for_each = local.environments

  # checkov:skip=CKV_AWS_149:El secreto guarda un token de prueba y se cifra con la clave administrada por AWS; una clave KMS propia se evaluará al pasar a producción
  # checkov:skip=CKV2_AWS_57:El administrador carga el token a mano con put-secret-value; la rotación automática exigiría una Lambda de rotación y no se justifica para un token de prueba
  name        = "saludnexa/${each.key}/mercadopago"
  description = "Access Token de Mercado Pago que usa la API (MP_TOKEN_ACCESO)."
}

# Una política administrada admite 6144 caracteres: los servicios de la aplicación van aparte.
resource "aws_iam_policy" "deploy_services" {
  for_each = local.environments

  name        = "${each.value.prefix}-despliegue-servicios"
  description = "Permisos de Terraform para los servicios de la aplicación de ${each.value.prefix}."
  policy = jsonencode(jsondecode(templatefile("${path.module}/politicas/despliegue-servicios.json.tftpl", {
    account_id             = var.aws_account_id
    region                 = var.aws_region
    prefix                 = each.value.prefix
    mercadopago_secret_arn = aws_secretsmanager_secret.mercadopago[each.key].arn
  })))
}

resource "aws_iam_role" "github_deploy" {
  for_each = local.environments

  # El rol de dev conserva su nombre original: cambiarlo lo recrearía y cambiaría AWS_ROLE_ARN.
  name                 = each.key == "dev" ? "saludnexa-github-deploy" : "saludnexa-github-deploy-${each.key}"
  description          = "Rol que asume GitHub Actions (ambiente ${each.key}) para desplegar SaludNexa."
  assume_role_policy   = data.aws_iam_policy_document.github_trust[each.key].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "github_deploy" {
  for_each = local.environments

  role       = aws_iam_role.github_deploy[each.key].name
  policy_arn = aws_iam_policy.deploy[each.key].arn
}

resource "aws_iam_role_policy_attachment" "github_deploy_services" {
  for_each = local.environments

  role       = aws_iam_role.github_deploy[each.key].name
  policy_arn = aws_iam_policy.deploy_services[each.key].arn
}

resource "aws_iam_group" "team" {
  name = "saludnexa-equipo"
}

resource "aws_iam_group_policy_attachment" "team_read_only" {
  group      = aws_iam_group.team.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

data "aws_iam_policy_document" "team_state_lock" {
  statement {
    sid       = "BloqueoDelEstado"
    effect    = "Allow"
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.state.arn}/${local.environments["dev"].state_key}.tflock"]
  }
}

# ReadOnlyAccess no lee valores de secretos, pero el token no debe quedar al alcance del equipo ni por error.
data "aws_iam_policy_document" "team_deny_mercadopago" {
  statement {
    sid       = "SinAccesoAlTokenDeMercadoPago"
    effect    = "Deny"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:PutSecretValue", "secretsmanager:UpdateSecret"]
    resources = [for secreto in aws_secretsmanager_secret.mercadopago : secreto.arn]
  }
}

resource "aws_iam_group_policy" "team_deny_mercadopago" {
  name   = "sin-token-de-mercadopago"
  group  = aws_iam_group.team.name
  policy = data.aws_iam_policy_document.team_deny_mercadopago.json
}

resource "aws_iam_group_policy" "team_state_lock" {
  name   = "bloqueo-del-estado"
  group  = aws_iam_group.team.name
  policy = data.aws_iam_policy_document.team_state_lock.json
}

resource "aws_route53_zone" "main" {
  # checkov:skip=CKV2_AWS_38:DNSSEC exige publicar un registro DS en el registrador gratuito, que no lo garantiza; se evaluará con un dominio propio
  # checkov:skip=CKV2_AWS_39:Registrar las consultas DNS en CloudWatch agrega costo y no lo exige ningún control del proyecto
  name    = var.domain_name
  comment = "Dominio de SaludNexa en prod; los NS se copian en el registrador."

  lifecycle {
    prevent_destroy = true
  }
}

# ACM lo emite solo cuando el registrador apunte a los NS de la zona; envs/prod lo busca ya emitido.
resource "aws_acm_certificate" "main" {
  domain_name               = var.domain_name
  subject_alternative_names = ["www.${var.domain_name}", "origen.${var.domain_name}"]
  validation_method         = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "certificate_validation" {
  for_each = {
    for opcion in aws_acm_certificate.main.domain_validation_options : opcion.domain_name => opcion
  }

  zone_id = aws_route53_zone.main.zone_id
  name    = each.value.resource_record_name
  type    = each.value.resource_record_type
  records = [each.value.resource_record_value]
  ttl     = 300
}

data "aws_iam_policy_document" "prod_domain" {
  statement {
    sid       = "BuscarZonaYCertificado"
    actions   = ["route53:ListHostedZones", "route53:ListHostedZonesByName", "acm:ListCertificates"]
    resources = ["*"]
  }

  statement {
    sid       = "RegistrosDelDominio"
    actions   = ["route53:GetHostedZone", "route53:ListResourceRecordSets", "route53:ChangeResourceRecordSets", "route53:ListTagsForResource"]
    resources = [aws_route53_zone.main.arn]
  }

  statement {
    sid       = "EstadoDeLosCambiosDns"
    actions   = ["route53:GetChange"]
    resources = ["arn:aws:route53:::change/*"]
  }

  statement {
    sid       = "LeerElCertificado"
    actions   = ["acm:DescribeCertificate", "acm:ListTagsForCertificate"]
    resources = [aws_acm_certificate.main.arn]
  }
}

resource "aws_iam_role_policy" "prod_domain" {
  name   = "dominio"
  role   = aws_iam_role.github_deploy["prod"].id
  policy = data.aws_iam_policy_document.prod_domain.json
}
