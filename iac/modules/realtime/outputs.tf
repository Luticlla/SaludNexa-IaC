output "chat_url" {
  description = "Dirección wss:// del chat (CHAT_URL de la API)."
  value       = aws_apigatewayv2_stage.chat.invoke_url
}

output "chat_secret_arn" {
  description = "ARN del secreto del chat (CHAT_SECRETO de la API)."
  value       = aws_secretsmanager_secret.chat.arn
}
