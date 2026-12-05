output "user_pool_id" {
  description = "Id del grupo de usuarios de Cognito (la API valida los tokens con él)."
  value       = aws_cognito_user_pool.this.id
}

output "user_pool_client_id" {
  description = "Id del cliente web de Cognito (la página inicia sesión con él)."
  value       = aws_cognito_user_pool_client.web.id
}

output "backup_vault_name" {
  description = "Bóveda de AWS Backup."
  value       = aws_backup_vault.this.name
}
