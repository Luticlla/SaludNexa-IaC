data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  queues = {
    notificaciones = ["cita.confirmada", "cita.cancelada", "cita.recordatorio"]
    priorizacion   = ["cita.confirmada"]
  }

  lambdas = {
    notificar = {
      queue = "notificaciones"
      environment = {
        REMITENTE  = var.sender_email
        ENVIAR_SMS = tostring(var.enable_sms)
      }
    }
    priorizar = {
      queue = "priorizacion"
      environment = {
        TABLA_PRIORIDAD = var.priority_table_name
      }
    }
  }

  emails_to_verify = toset(compact(concat([var.sender_email], var.test_emails)))
}

resource "aws_sns_topic" "events" {
  # checkov:skip=CKV_AWS_26:En dev el topic solo transporta datos de prueba; antes de manejar datos reales de pacientes se cifrará con una clave KMS propia (kms_master_key_id)
  name = "${var.name_prefix}-eventos-cita"

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-eventos-cita"
  })
}

resource "aws_sqs_queue" "dlq" {
  for_each = local.queues

  name                      = "${var.name_prefix}-${each.key}-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}-dlq"
  })
}

resource "aws_sqs_queue" "this" {
  for_each = local.queues

  name = "${var.name_prefix}-${each.key}"
  # Seis veces el timeout de la Lambda (30 s), como recomienda AWS para colas que disparan Lambdas.
  visibility_timeout_seconds = 180
  message_retention_seconds  = 345600
  receive_wait_time_seconds  = 20
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq[each.key].arn
    maxReceiveCount     = 5
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}"
  })
}

resource "aws_sqs_queue_policy" "from_sns" {
  for_each = local.queues

  queue_url = aws_sqs_queue.this[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "sns.amazonaws.com" }
      Action    = "sqs:SendMessage"
      Resource  = aws_sqs_queue.this[each.key].arn
      Condition = { ArnEquals = { "aws:SourceArn" = aws_sns_topic.events.arn } }
    }]
  })
}

resource "aws_sns_topic_subscription" "queue" {
  for_each = local.queues

  topic_arn            = aws_sns_topic.events.arn
  protocol             = "sqs"
  endpoint             = aws_sqs_queue.this[each.key].arn
  raw_message_delivery = true
  filter_policy_scope  = "MessageBody"
  filter_policy        = jsonencode({ tipo = each.value })

  depends_on = [aws_sqs_queue_policy.from_sns]
}

data "archive_file" "lambda" {
  for_each = local.lambdas

  type        = "zip"
  source_dir  = "${var.lambdas_path}/${each.key}"
  output_path = "${path.module}/.build/${each.key}.zip"
}

resource "aws_iam_role" "lambda" {
  for_each = local.lambdas

  name = "${var.name_prefix}-lambda-${each.key}"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-lambda-${each.key}"
  })
}

resource "aws_iam_role_policy_attachment" "lambda_logs" {
  for_each = local.lambdas

  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy_attachment" "lambda_xray" {
  for_each = local.lambdas

  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess"
}

resource "aws_iam_role_policy" "read_queue" {
  for_each = local.lambdas

  name = "leer-cola"
  role = aws_iam_role.lambda[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"]
      Resource = aws_sqs_queue.this[each.value.queue].arn
    }]
  })
}

resource "aws_iam_role_policy" "notify" {
  # checkov:skip=CKV_AWS_290:Los SMS se publican a un número de teléfono, no a un tema, así que no hay un ARN al cual limitar la acción
  # checkov:skip=CKV_AWS_355:Los SMS se publican a un número de teléfono, no a un tema, así que no hay un ARN al cual limitar la acción

  name = "enviar-avisos"
  role = aws_iam_role.lambda["notificar"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ses:SendEmail"
        Resource = "arn:aws:ses:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:identity/*"
      },
      {
        # Los SMS se publican a un número, no a un tema: no hay ARN al cual limitarlo.
        Effect   = "Allow"
        Action   = "sns:Publish"
        Resource = "*"
      },
    ]
  })
}

resource "aws_iam_role_policy" "prioritize" {
  name = "escribir-prioridad"
  role = aws_iam_role.lambda["priorizar"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "dynamodb:PutItem"
      Resource = var.priority_table_arn
    }]
  })
}

resource "aws_cloudwatch_log_group" "lambda" {
  for_each = local.lambdas

  name              = "/aws/lambda/${var.name_prefix}-${each.key}"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = merge(var.tags, {
    Name = "/aws/lambda/${var.name_prefix}-${each.key}"
  })
}

resource "aws_lambda_function" "this" {
  for_each = local.lambdas

  # checkov:skip=CKV_AWS_116:Las Lambdas se invocan desde colas SQS con ReportBatchItemFailures y los mensajes fallidos van a la DLQ de la cola por su redrive_policy
  # checkov:skip=CKV_AWS_117:Solo usan APIs públicas de servicios administrados de AWS; ponerlas en la VPC exigiría un NAT o endpoints con costo fijo mensual
  # checkov:skip=CKV_AWS_173:Las variables de entorno solo llevan configuración (REMITENTE, ENVIAR_SMS, TABLA_PRIORIDAD), sin secretos ni datos de pacientes
  # checkov:skip=CKV_AWS_115:La concurrencia ya está acotada en el origen con maximum_concurrency = 5 en cada aws_lambda_event_source_mapping
  # checkov:skip=CKV_AWS_272:La firma de código requiere AWS Signer y un perfil de firma; el código se despliega desde el pipeline del repositorio

  function_name    = "${var.name_prefix}-${each.key}"
  role             = aws_iam_role.lambda[each.key].arn
  runtime          = "nodejs26.x"
  handler          = "index.handler"
  filename         = data.archive_file.lambda[each.key].output_path
  source_code_hash = data.archive_file.lambda[each.key].output_base64sha256
  timeout          = 30
  memory_size      = 256

  environment {
    variables = each.value.environment
  }

  tracing_config {
    mode = "Active"
  }

  depends_on = [aws_cloudwatch_log_group.lambda, aws_iam_role_policy_attachment.lambda_logs, aws_iam_role_policy_attachment.lambda_xray]

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}"
  })
}

resource "aws_lambda_event_source_mapping" "queue" {
  for_each = local.lambdas

  event_source_arn                   = aws_sqs_queue.this[each.value.queue].arn
  function_name                      = aws_lambda_function.this[each.key].arn
  batch_size                         = 10
  maximum_batching_window_in_seconds = 0
  function_response_types            = ["ReportBatchItemFailures"]

  scaling_config {
    maximum_concurrency = 5
  }
}

resource "aws_scheduler_schedule_group" "reminders" {
  name = "${var.name_prefix}-recordatorios"

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-recordatorios"
  })
}

resource "aws_iam_role" "scheduler" {
  name = "${var.name_prefix}-scheduler"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-scheduler"
  })
}

resource "aws_iam_role_policy" "scheduler_publish" {
  name = "publicar-en-sns"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "sns:Publish"
      Resource = aws_sns_topic.events.arn
    }]
  })
}

resource "aws_iam_role_policy" "api_messaging" {
  for_each = toset(var.task_role_names)

  name = "mensajeria"
  role = each.value
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "sns:Publish"
        Resource = aws_sns_topic.events.arn
      },
      {
        Effect   = "Allow"
        Action   = ["scheduler:CreateSchedule", "scheduler:DeleteSchedule"]
        Resource = "arn:aws:scheduler:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:schedule/${aws_scheduler_schedule_group.reminders.name}/*"
      },
      {
        Effect    = "Allow"
        Action    = "iam:PassRole"
        Resource  = aws_iam_role.scheduler.arn
        Condition = { StringEquals = { "iam:PassedToService" = "scheduler.amazonaws.com" } }
      },
    ]
  })
}

resource "aws_sesv2_email_identity" "this" {
  for_each = local.emails_to_verify

  email_identity = each.value

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "dlq" {
  for_each = local.queues

  alarm_name        = "${var.name_prefix}-${each.key}-dlq-con-mensajes"
  alarm_description = "Hay mensajes en la DLQ de ${each.key}: fallaron 5 veces seguidas. Revisa los logs de la Lambda."
  namespace         = "AWS/SQS"
  metric_name       = "ApproximateNumberOfMessagesVisible"
  dimensions        = { QueueName = aws_sqs_queue.dlq[each.key].name }
  statistic         = "Maximum"

  period              = 300
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.alarm_actions

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}-dlq-con-mensajes"
  })
}
