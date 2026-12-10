resource "aws_db_subnet_group" "main" {
  name       = "${var.name_prefix}-db-subredes"
  subnet_ids = var.database_subnet_ids

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-db-subredes"
  })
}

resource "aws_db_instance" "main" {
  identifier     = "${var.name_prefix}-postgres"
  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  allocated_storage = var.allocated_storage
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = var.db_name
  username = var.master_username
  # RDS genera la contraseña en Secrets Manager: no pasa por el código ni por el tfstate.
  manage_master_user_password = true

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [var.rds_security_group_id]
  publicly_accessible    = false
  multi_az               = var.multi_az

  backup_retention_period = var.backup_retention_days
  # Horas UTC: respaldo de 2 a 3 a. m. y parches los domingos de 3:30 a 4:30 a. m. en Perú.
  backup_window              = "07:00-08:00"
  maintenance_window         = "sun:08:30-sun:09:30"
  auto_minor_version_upgrade = true

  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]

  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = var.skip_final_snapshot
  final_snapshot_identifier = var.skip_final_snapshot ? null : "${var.name_prefix}-postgres-final"
  copy_tags_to_snapshot     = true
  apply_immediately         = true

  tags = merge(var.tags, {
    Name   = "${var.name_prefix}-postgres"
    Backup = "diario"
  })
}

resource "aws_dynamodb_table" "chat_connections" {
  name         = "${var.name_prefix}-chat-conexiones"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "connectionId"

  attribute {
    name = "connectionId"
    type = "S"
  }

  attribute {
    name = "citaId"
    type = "S"
  }

  # El chat reparte cada mensaje a las conexiones de una cita: sin este índice tendría que leer toda la tabla.
  global_secondary_index {
    name            = "por_cita"
    projection_type = "ALL"

    key_schema {
      attribute_name = "citaId"
      key_type       = "HASH"
    }
  }

  ttl {
    attribute_name = "expira_en"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = var.dynamodb_point_in_time_recovery
  }

  server_side_encryption {
    enabled = true
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat-conexiones"
  })
}

resource "aws_dynamodb_table" "chat_messages" {
  name         = "${var.name_prefix}-chat-mensajes"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "citaId"
  range_key    = "enviado_en"

  attribute {
    name = "citaId"
    type = "S"
  }

  attribute {
    name = "enviado_en"
    type = "N"
  }

  point_in_time_recovery {
    enabled = var.dynamodb_point_in_time_recovery
  }

  server_side_encryption {
    enabled = true
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat-mensajes"
  })
}

resource "aws_dynamodb_table" "appointment_priority" {
  name         = "${var.name_prefix}-prioridad-citas"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "citaId"

  attribute {
    name = "citaId"
    type = "S"
  }

  point_in_time_recovery {
    enabled = var.dynamodb_point_in_time_recovery
  }

  server_side_encryption {
    enabled = true
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-prioridad-citas"
  })
}
