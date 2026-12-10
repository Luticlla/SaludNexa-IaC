resource "aws_secretsmanager_secret" "chat" {
  # checkov:skip=CKV2_AWS_57:Riesgo aceptado. La clave del chat se rota a mano; la rotación automática exige una Lambda y que la API acepte dos claves a la vez
  # checkov:skip=CKV_AWS_149:Riesgo aceptado. Se cifra con la clave administrada por AWS; una clave KMS propia agrega costo y el proyecto no la exige

  name                    = "${var.name_prefix}/chat"
  description             = "Clave que firma y verifica los pases del chat (API y Lambda)."
  recovery_window_in_days = var.secret_recovery_days

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat"
  })
}

# Efímero y de solo escritura: la clave no queda en el tfstate.
ephemeral "aws_secretsmanager_random_password" "chat" {
  password_length     = 64
  exclude_punctuation = true
}

resource "aws_secretsmanager_secret_version" "chat" {
  secret_id                = aws_secretsmanager_secret.chat.id
  secret_string_wo         = ephemeral.aws_secretsmanager_random_password.chat.random_password
  secret_string_wo_version = 1
}

resource "aws_apigatewayv2_api" "chat" {
  name                       = "${var.name_prefix}-chat"
  protocol_type              = "WEBSOCKET"
  route_selection_expression = "$request.body.accion"

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat"
  })
}

resource "aws_apigatewayv2_integration" "lambda" {
  api_id             = aws_apigatewayv2_api.chat.id
  integration_type   = "AWS_PROXY"
  integration_uri    = aws_lambda_function.chat.invoke_arn
  integration_method = "POST"
}

resource "aws_apigatewayv2_route" "this" {
  for_each = toset(["$connect", "$disconnect", "enviar", "historial", "$default"])

  # checkov:skip=CKV_AWS_309:Control compensatorio. Sin autorizador de API Gateway: la Lambda valida en $connect un pase firmado con HMAC y de vida corta; las demás rutas solo atienden conexiones ya aceptadas

  api_id    = aws_apigatewayv2_api.chat.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.lambda.id}"
}

resource "aws_apigatewayv2_stage" "chat" {
  # checkov:skip=CKV2_AWS_51:Control compensatorio. Un navegador no presenta certificado de cliente; la conexión se autoriza con el pase firmado en $connect
  # checkov:skip=CKV_AWS_76:Riesgo aceptado. Sin logs de acceso de API Gateway por costo; bastan los logs de la Lambda del chat

  api_id      = aws_apigatewayv2_api.chat.id
  name        = "v1"
  auto_deploy = true

  default_route_settings {
    throttling_rate_limit  = var.messages_per_second
    throttling_burst_limit = var.messages_per_second * 2
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat-v1"
  })
}

resource "aws_lambda_permission" "api_gateway" {
  statement_id  = "PermitirApiGatewayChat"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.chat.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.chat.execution_arn}/*"
}

data "archive_file" "chat" {
  type        = "zip"
  source_dir  = "${var.lambdas_path}/chat"
  output_path = "${path.module}/.build/chat.zip"
}

resource "aws_iam_role" "chat" {
  name = "${var.name_prefix}-lambda-chat"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-lambda-chat"
  })
}

resource "aws_iam_role_policy_attachment" "chat_logs" {
  role       = aws_iam_role.chat.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy_attachment" "chat_xray" {
  role       = aws_iam_role.chat.name
  policy_arn = "arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess"
}

resource "aws_iam_role_policy" "chat" {
  name = "chat"
  role = aws_iam_role.chat.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:DeleteItem", "dynamodb:Query"]
        Resource = [var.chat_tables.connections_arn, "${var.chat_tables.connections_arn}/index/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:PutItem", "dynamodb:Query"]
        Resource = var.chat_tables.messages_arn
      },
      {
        Effect   = "Allow"
        Action   = "execute-api:ManageConnections"
        Resource = "${aws_apigatewayv2_api.chat.execution_arn}/${aws_apigatewayv2_stage.chat.name}/POST/@connections/*"
      },
      {
        Effect   = "Allow"
        Action   = "secretsmanager:GetSecretValue"
        Resource = aws_secretsmanager_secret.chat.arn
      },
    ]
  })
}

resource "aws_cloudwatch_log_group" "chat" {
  name              = "/aws/lambda/${var.name_prefix}-chat"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = merge(var.tags, {
    Name = "/aws/lambda/${var.name_prefix}-chat"
  })
}

resource "aws_lambda_function" "chat" {
  # checkov:skip=CKV_AWS_116:No aplica. API Gateway invoca la Lambda de forma síncrona; una DLQ solo sirve para invocaciones asíncronas
  # checkov:skip=CKV_AWS_117:Riesgo aceptado. Solo llama a APIs públicas de AWS; meterla en la VPC exige NAT o endpoints con costo fijo
  # checkov:skip=CKV_AWS_173:No aplica. Las variables de entorno no llevan secretos: solo nombres de tablas y el ARN del secreto
  # checkov:skip=CKV_AWS_115:Control compensatorio. La concurrencia se limita en API Gateway (throttling_rate_limit)
  # checkov:skip=CKV_AWS_272:Riesgo aceptado. Sin firma de código (AWS Signer); el código solo se despliega desde el pipeline del repositorio

  function_name    = "${var.name_prefix}-chat"
  role             = aws_iam_role.chat.arn
  runtime          = "nodejs26.x"
  handler          = "index.handler"
  filename         = data.archive_file.chat.output_path
  source_code_hash = data.archive_file.chat.output_base64sha256
  timeout          = 10
  memory_size      = 256

  environment {
    variables = {
      TABLA_CONEXIONES = var.chat_tables.connections_name
      TABLA_MENSAJES   = var.chat_tables.messages_name
      CHAT_SECRETO_ARN = aws_secretsmanager_secret.chat.arn
    }
  }

  tracing_config {
    mode = "Active"
  }

  depends_on = [aws_cloudwatch_log_group.chat, aws_iam_role_policy_attachment.chat_logs, aws_iam_role_policy_attachment.chat_xray]

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-chat"
  })
}

resource "aws_iam_role_policy" "api_chime" {
  for_each = toset(var.task_role_names)

  # checkov:skip=CKV_AWS_290:No aplica. Chime crea las reuniones con ARN aleatorios; no hay recurso al cual limitar CreateMeeting
  # checkov:skip=CKV_AWS_355:No aplica. Chime crea las reuniones con ARN aleatorios; no hay recurso al cual limitar CreateMeeting

  name = "chime"
  role = each.value
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      # Chime crea las reuniones con ARN aleatorios: no se pueden limitar antes de crearlas.
      Effect   = "Allow"
      Action   = ["chime:CreateMeeting", "chime:GetMeeting", "chime:DeleteMeeting", "chime:CreateAttendee"]
      Resource = "*"
    }]
  })
}
