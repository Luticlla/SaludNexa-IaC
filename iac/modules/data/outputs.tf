output "rds_address" {
  description = "DNS de RDS (BD_HOST de la API)."
  value       = aws_db_instance.main.address
}

output "rds_port" {
  description = "Puerto de RDS (BD_PUERTO de la API)."
  value       = aws_db_instance.main.port
}

output "db_name" {
  description = "Nombre de la base de datos (BD_NOMBRE de la API)."
  value       = aws_db_instance.main.db_name
}

output "master_username" {
  description = "Usuario administrador de RDS."
  value       = aws_db_instance.main.username
}

output "rds_master_secret_arn" {
  description = "ARN del secreto con la contraseña que genera RDS."
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}

output "dynamodb_table_names" {
  description = "Nombres de las tablas de DynamoDB."
  value = {
    chat_connections     = aws_dynamodb_table.chat_connections.name
    chat_messages        = aws_dynamodb_table.chat_messages.name
    appointment_priority = aws_dynamodb_table.appointment_priority.name
  }
}

output "dynamodb_table_arns" {
  description = "ARN de las tablas de DynamoDB."
  value = {
    chat_connections     = aws_dynamodb_table.chat_connections.arn
    chat_messages        = aws_dynamodb_table.chat_messages.arn
    appointment_priority = aws_dynamodb_table.appointment_priority.arn
  }
}
