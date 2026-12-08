locals {
  oidc_url     = "token.actions.githubusercontent.com"
  oidc_arn     = "arn:aws:iam::${var.aws_account_id}:oidc-provider/${local.oidc_url}"
  github_sub   = "repo:${var.github_owner}@${var.github_owner_id}/${var.github_repository}@${var.github_repository_id}:environment:${var.github_environment}"
  state_lock   = "${var.state_key}.tflock"
  state_prefix = dirname(var.state_key)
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
      values   = [local.github_sub]
    }
  }
}

resource "aws_iam_policy" "deploy" {
  name        = "${var.name_prefix}-despliegue"
  description = "Permisos de Terraform para desplegar ${var.name_prefix} desde GitHub Actions."
  policy = jsonencode(jsondecode(templatefile("${path.module}/politicas/despliegue.json.tftpl", {
    account_id   = var.aws_account_id
    region       = var.aws_region
    prefix       = var.name_prefix
    state_bucket = var.state_bucket_name
    state_key    = var.state_key
    state_lock   = local.state_lock
    state_prefix = local.state_prefix
  })))
}

# Vive en el bootstrap para sobrevivir al destroy de envs/dev; el token se carga a mano con put-secret-value.
resource "aws_secretsmanager_secret" "mercadopago" {
  # checkov:skip=CKV_AWS_149:El secreto guarda un token de prueba y se cifra con la clave administrada por AWS; una clave KMS propia se evaluará al pasar a producción
  # checkov:skip=CKV2_AWS_57:El administrador carga el token a mano con put-secret-value; la rotación automática exigiría una Lambda de rotación y no se justifica para un token de prueba
  name        = "${replace(var.name_prefix, "-", "/")}/mercadopago"
  description = "Access Token de Mercado Pago que usa la API (MP_TOKEN_ACCESO)."
}

# Una política administrada admite 6144 caracteres: los servicios de la aplicación van aparte.
resource "aws_iam_policy" "deploy_services" {
  name        = "${var.name_prefix}-despliegue-servicios"
  description = "Permisos de Terraform para los servicios de la aplicación de ${var.name_prefix}."
  policy = jsonencode(jsondecode(templatefile("${path.module}/politicas/despliegue-servicios.json.tftpl", {
    account_id             = var.aws_account_id
    region                 = var.aws_region
    prefix                 = var.name_prefix
    mercadopago_secret_arn = aws_secretsmanager_secret.mercadopago.arn
  })))
}

resource "aws_iam_role" "github_deploy" {
  name                 = "saludnexa-github-deploy"
  description          = "Rol que asume GitHub Actions (ambiente ${var.github_environment}) para desplegar SaludNexa."
  assume_role_policy   = data.aws_iam_policy_document.github_trust.json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "github_deploy" {
  role       = aws_iam_role.github_deploy.name
  policy_arn = aws_iam_policy.deploy.arn
}

resource "aws_iam_role_policy_attachment" "github_deploy_services" {
  role       = aws_iam_role.github_deploy.name
  policy_arn = aws_iam_policy.deploy_services.arn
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
    resources = ["${aws_s3_bucket.state.arn}/${local.state_lock}"]
  }
}

# ReadOnlyAccess no lee valores de secretos, pero el token no debe quedar al alcance del equipo ni por error.
data "aws_iam_policy_document" "team_deny_mercadopago" {
  statement {
    sid       = "SinAccesoAlTokenDeMercadoPago"
    effect    = "Deny"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:PutSecretValue", "secretsmanager:UpdateSecret"]
    resources = [aws_secretsmanager_secret.mercadopago.arn]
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
