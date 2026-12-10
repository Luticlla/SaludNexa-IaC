output "state_bucket" {
  description = "Bucket del estado remoto: valor de TF_STATE_BUCKET y de bucket en backend.hcl."
  value       = aws_s3_bucket.state.bucket
}

output "state_region" {
  description = "Región del bucket del estado: valor de TF_STATE_REGION."
  value       = var.aws_region
}

output "github_deploy_role_arns" {
  description = "Rol que asume GitHub Actions en cada ambiente: valor de AWS_ROLE_ARN en ese ambiente."
  value       = { for env, rol in aws_iam_role.github_deploy : env => rol.arn }
}

output "team_group_name" {
  description = "Grupo IAM al que se agregan los usuarios del equipo para hacer plan."
  value       = aws_iam_group.team.name
}

output "mercadopago_secret_names" {
  description = "Secreto de cada ambiente donde se carga el Access Token de Mercado Pago."
  value       = { for env, secreto in aws_secretsmanager_secret.mercadopago : env => secreto.name }
}

output "domain_name_servers" {
  description = "Los 4 NS de Route 53: se copian en DigitalPlat como External nameservers."
  value       = aws_route53_zone.main.name_servers
}

output "certificate_arn" {
  description = "Certificado de ACM del dominio (CloudFront y ALB)."
  value       = aws_acm_certificate.main.arn
}
