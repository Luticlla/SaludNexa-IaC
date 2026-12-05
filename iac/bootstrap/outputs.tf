output "state_bucket" {
  description = "Bucket del estado remoto: valor de TF_STATE_BUCKET y de bucket en backend.hcl."
  value       = aws_s3_bucket.state.bucket
}

output "state_region" {
  description = "Región del bucket del estado: valor de TF_STATE_REGION."
  value       = var.aws_region
}

output "github_deploy_role_arn" {
  description = "Rol que asume GitHub Actions: valor de AWS_ROLE_ARN."
  value       = aws_iam_role.github_deploy.arn
}

output "team_group_name" {
  description = "Grupo IAM al que se agregan los usuarios del equipo para hacer plan."
  value       = aws_iam_group.team.name
}

output "mercadopago_secret_name" {
  description = "Secreto donde se carga el Access Token de Mercado Pago."
  value       = aws_secretsmanager_secret.mercadopago.name
}
