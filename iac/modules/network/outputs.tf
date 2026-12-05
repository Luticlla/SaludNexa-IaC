output "vpc_id" {
  description = "ID de la VPC."
  value       = aws_vpc.this.id
}

output "public_subnet_ids" {
  description = "IDs de las subredes públicas (zonas a y b), donde va el ALB."
  value       = [for zone in ["a", "b"] : aws_subnet.public[zone].id]
}

output "app_subnet_ids" {
  description = "IDs de las subredes privadas de aplicación (zonas a y b), donde van las tareas de ECS."
  value       = [for zone in ["a", "b"] : aws_subnet.app[zone].id]
}

output "database_subnet_ids" {
  description = "IDs de las subredes privadas de datos (zonas a y b), donde irá RDS."
  value       = [for zone in ["a", "b"] : aws_subnet.database[zone].id]
}

output "nat_gateway_ids" {
  description = "IDs de los NAT gateways (uno, o uno por zona)."
  value       = [for zone in local.nat_zones : aws_nat_gateway.this[zone].id]
}

output "nat_public_ips" {
  description = "IPs públicas fijas de salida a internet (por ejemplo, si Mercado Pago pide una lista de IPs permitidas)."
  value       = [for zone in local.nat_zones : aws_eip.nat[zone].public_ip]
}
