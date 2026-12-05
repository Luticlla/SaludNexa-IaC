terraform {
  required_version = ">= 1.13.0"

  backend "s3" {}

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region              = var.aws_region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project   = "SaludNexa"
      Component = "bootstrap"
      ManagedBy = "Terraform"
    }
  }
}
