output "events_topic_arn" {
  description = "Tema SNS de eventos de cita (SNS_TEMA_EVENTOS_ARN de la API)."
  value       = aws_sns_topic.events.arn
}

output "scheduler_group_name" {
  description = "Grupo de los recordatorios (SCHEDULER_GRUPO de la API)."
  value       = aws_scheduler_schedule_group.reminders.name
}

output "scheduler_role_arn" {
  description = "Rol con el que Scheduler publica en SNS (SCHEDULER_ROL_ARN de la API)."
  value       = aws_iam_role.scheduler.arn
}

output "queue_urls" {
  description = "URL de cada cola SQS."
  value       = { for name, queue in aws_sqs_queue.this : name => queue.url }
}

output "dlq_urls" {
  description = "URL de cada DLQ."
  value       = { for name, queue in aws_sqs_queue.dlq : name => queue.url }
}

output "dlq_alarm_arns" {
  description = "ARN de las alarmas de las DLQ."
  value       = { for name, alarm in aws_cloudwatch_metric_alarm.dlq : name => alarm.arn }
}
