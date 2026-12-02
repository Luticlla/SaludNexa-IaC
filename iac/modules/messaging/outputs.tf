output "sns_topic_arn" {
  description = "ARN del tema SNS eventos-citas que reparte cada evento a las colas."
  value       = aws_sns_topic.eventos_citas.arn
}

output "queue_arns" {
  description = "ARNs de las colas SQS por nombre (notificaciones, priorizacion)."
  value       = { for name, queue in aws_sqs_queue.this : name => queue.arn }
}

output "queue_urls" {
  description = "URLs de las colas SQS por nombre (notificaciones, priorizacion)."
  value       = { for name, queue in aws_sqs_queue.this : name => queue.url }
}

output "dlq_arns" {
  description = "ARNs de las colas de mensajes fallidos por nombre de cola."
  value       = { for name, queue in aws_sqs_queue.dlq : name => queue.arn }
}

output "dlq_alarm_arns" {
  description = "ARNs de las alarmas de mensajes en DLQ por nombre de cola."
  value       = { for name, alarm in aws_cloudwatch_metric_alarm.dlq_con_mensajes : name => alarm.arn }
}

output "age_alarm_arns" {
  description = "ARNs de las alarmas de antigüedad por nombre de cola."
  value       = { for name, alarm in aws_cloudwatch_metric_alarm.antiguedad_cola : name => alarm.arn }
}