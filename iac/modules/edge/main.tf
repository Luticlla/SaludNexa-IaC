locals {
  waf_managed_rules = {
    aws-reglas-comunes      = { priority = 2, name = "AWSManagedRulesCommonRuleSet" }
    aws-entradas-maliciosas = { priority = 3, name = "AWSManagedRulesKnownBadInputsRuleSet" }
    aws-reputacion-ip       = { priority = 4, name = "AWSManagedRulesAmazonIpReputationList" }
  }
}

resource "aws_s3_bucket" "web" {
  # checkov:skip=CKV_AWS_145:Se acepta en dev el cifrado AES256 de S3; en prod se usaría una clave KMS propia
  # checkov:skip=CKV2_AWS_61:No aplica, el bucket solo guarda la página estática vigente
  # checkov:skip=CKV2_AWS_62:No aplica, ningún proceso reacciona a cambios en el bucket
  # checkov:skip=CKV_AWS_144:No aplica, la página se puede volver a generar desde el repositorio
  # checkov:skip=CKV_AWS_18:No aplica, el bucket es privado y solo CloudFront lee sus objetos
  # checkov:skip=CKV_AWS_21:No aplica, las versiones de la página están en el repositorio
  bucket_prefix = "${var.name_prefix}-web-"
  force_destroy = var.bucket_force_destroy

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-web"
  })
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket = aws_s3_bucket.web.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "web" {
  bucket = aws_s3_bucket.web.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "cloudfront.amazonaws.com" }
      Action    = "s3:GetObject"
      Resource  = "${aws_s3_bucket.web.arn}/*"
      Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.this.arn } }
    }]
  })

  depends_on = [aws_s3_bucket_public_access_block.web]
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_origin_request_policy" "all_viewer_except_host" {
  name = "Managed-AllViewerExceptHostHeader"
}

data "aws_cloudfront_response_headers_policy" "security_headers" {
  name = "Managed-SecurityHeadersPolicy"
}

resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "${var.name_prefix}-oac"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "strip_api" {
  name    = "${var.name_prefix}-quitar-api"
  runtime = "cloudfront-js-2.0"
  comment = "Quita el prefijo /api antes de enviar la petición al ALB."
  code    = file("${path.module}/funciones/quitar-api.js")
  publish = true
}

resource "aws_cloudfront_distribution" "this" {
  # checkov:skip=CKV_AWS_86:Se acepta en dev sin logs de acceso por costo; en prod se activarían
  # checkov:skip=CKV_AWS_310:No aplica, el proyecto no tiene un origen secundario
  # checkov:skip=CKV_AWS_374:No aplica, no se requiere restringir el acceso por país
  # checkov:skip=CKV_AWS_174:Sin dominio propio no se puede exigir TLS 1.2 (RNF-16)
  # checkov:skip=CKV2_AWS_42:Sin dominio propio se usa el certificado de CloudFront (RNF-16)
  # checkov:skip=CKV2_AWS_47:Falso positivo, la regla de Log4j está en el bloque dynamic del WAF
  enabled             = true
  comment             = "SaludNexa ${var.name_prefix}"
  default_root_object = "index.html"
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  price_class         = "PriceClass_All"
  web_acl_id          = var.enable_waf ? aws_wafv2_web_acl.this[0].arn : null

  origin {
    origin_id                = "s3-web"
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  origin {
    origin_id   = "alb-api"
    domain_name = var.alb_dns_name

    custom_origin_config {
      http_port  = 80
      https_port = 443
      # Sin dominio propio el ALB no tiene certificado: el tramo CloudFront → ALB va por HTTP.
      origin_protocol_policy = "http-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      origin_read_timeout    = 30
    }
  }

  default_cache_behavior {
    target_origin_id           = "s3-web"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security_headers.id
  }

  ordered_cache_behavior {
    path_pattern               = "/api/*"
    target_origin_id           = "alb-api"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    cache_policy_id            = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id   = data.aws_cloudfront_origin_request_policy.all_viewer_except_host.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security_headers.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.strip_api.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  # El certificado gratuito de *.cloudfront.net no permite exigir TLS 1.2 como mínimo.
  viewer_certificate {
    cloudfront_default_certificate = true
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-web"
  })
}

resource "aws_wafv2_web_acl" "this" {
  # checkov:skip=CKV_AWS_192:Falso positivo, AWSManagedRulesKnownBadInputsRuleSet está en el bloque dynamic
  # checkov:skip=CKV2_AWS_31:Se acepta en dev sin logs del WAF por costo; en prod se activarían 
  count = var.enable_waf ? 1 : 0

  name  = "${var.name_prefix}-waf"
  scope = "CLOUDFRONT"

  default_action {
    allow {}
  }

  rule {
    name     = "limite-por-ip"
    priority = 1

    action {
      block {}
    }

    statement {
      rate_based_statement {
        limit                 = var.waf_requests_per_5_minutes
        aggregate_key_type    = "IP"
        evaluation_window_sec = 300
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "limite-por-ip"
      sampled_requests_enabled   = true
    }
  }

  dynamic "rule" {
    for_each = local.waf_managed_rules

    content {
      name     = rule.key
      priority = rule.value.priority

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          vendor_name = "AWS"
          name        = rule.value.name
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = rule.key
        sampled_requests_enabled   = true
      }
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.name_prefix}-waf"
    sampled_requests_enabled   = true
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-waf"
  })
}
