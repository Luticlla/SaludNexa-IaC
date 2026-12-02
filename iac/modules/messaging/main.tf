locals {
  queues = toset(["notificaciones", "priorizacion"])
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

  name                       = "${var.name_prefix}-${each.key}"
  visibility_timeout_seconds = var.visibility_timeout_seconds
  message_retention_seconds  = 345600
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq[each.key].arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-${each.key}"
  })
}

resource "aws_sns_topic" "eventos_citas" {
  name              = "${var.name_prefix}-eventos-citas"
  kms_master_key_id = "alias/aws/sns"

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-eventos-citas"
  })
}

resource "aws_sns_topic_subscription" "queues" {
  for_each = aws_sqs_queue.this

  topic_arn            = aws_sns_topic.eventos_citas.arn
  protocol             = "sqs"
  endpoint             = each.value.arn
  raw_message_delivery = true
}

data "aws_iam_policy_document" "queue_from_sns" {
  for_each = aws_sqs_queue.this

  statement {
    sid       = "PermitirPublicacionDelTema"
    effect    = "Allow"
    actions   = ["sqs:SendMessage"]
    resources = [each.value.arn]

    principals {
      type        = "Service"
      identifiers = ["sns.amazonaws.com"]
    }

    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [aws_sns_topic.eventos_citas.arn]
    }
  }
}

resource "aws_sqs_queue_policy" "this" {
  for_each = aws_sqs_queue.this

  queue_url = each.value.url
  policy    = data.aws_iam_policy_document.queue_from_sns[each.key].json
}