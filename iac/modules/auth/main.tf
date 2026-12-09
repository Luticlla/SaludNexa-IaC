locals {
  groups = {
    gerencia = { precedence = 1, description = "Personal gerencial: reportes" }
    medico   = { precedence = 2, description = "Médicos: agenda y teleconsultas" }
    paciente = { precedence = 3, description = "Pacientes: citas, pagos y teleconsultas" }
  }
}

resource "aws_cognito_user_pool" "this" {
  name                     = "${var.name_prefix}-usuarios"
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  deletion_protection      = var.user_pool_deletion_protection ? "ACTIVE" : "INACTIVE"

  password_policy {
    minimum_length                   = 10
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = false
    temporary_password_validity_days = 3
  }

  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-usuarios"
  })
}

resource "aws_cognito_user_pool_client" "web" {
  name            = "${var.name_prefix}-web"
  user_pool_id    = aws_cognito_user_pool.this.id
  generate_secret = false

  explicit_auth_flows           = ["ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"

  access_token_validity  = 1
  id_token_validity      = 1
  refresh_token_validity = 1

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }
}

resource "aws_cognito_user_group" "this" {
  for_each = local.groups

  name         = each.key
  user_pool_id = aws_cognito_user_pool.this.id
  precedence   = each.value.precedence
  description  = each.value.description
}

resource "aws_backup_vault" "this" {
  # checkov:skip=CKV_AWS_166:En dev la bóveda usa la clave administrada por AWS Backup para no pagar una clave KMS propia; en prod: kms_key_arn con una clave propia

  name          = "${var.name_prefix}-boveda"
  force_destroy = true

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-boveda"
  })
}

resource "aws_backup_plan" "daily" {
  name = "${var.name_prefix}-respaldo-diario"

  rule {
    rule_name         = "diario"
    target_vault_name = aws_backup_vault.this.name
    # 5 a. m. en Perú: una hora después de la ventana de respaldo automático de RDS, para que no choquen.
    schedule = "cron(0 10 * * ? *)"

    lifecycle {
      delete_after = var.backup_retention_days
    }
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-respaldo-diario"
  })
}

resource "aws_iam_role" "backup" {
  name = "${var.name_prefix}-backup"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "backup.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-backup"
  })
}

resource "aws_iam_role_policy_attachment" "backup" {
  for_each = toset([
    "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup",
    "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores",
  ])

  role       = aws_iam_role.backup.name
  policy_arn = each.value
}

resource "aws_backup_selection" "by_tag" {
  name         = "${var.name_prefix}-etiqueta-diario"
  plan_id      = aws_backup_plan.daily.id
  iam_role_arn = aws_iam_role.backup.arn

  selection_tag {
    type  = "STRINGEQUALS"
    key   = "Backup"
    value = "diario"
  }
}
