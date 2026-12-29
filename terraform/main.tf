terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
  }

  # State lives in a private, versioned, encrypted S3 bucket so it does not
  # depend on any one machine. Locking uses S3's native lock file, so there is
  # no DynamoDB lock table. The bucket itself is created once by hand; see
  # "Terraform state" in README.md.
  backend "s3" {
    bucket       = "life-display-terraform-state"
    key          = "life-display-api/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

# Data source for current AWS account ID
data "aws_caller_identity" "current" {}
