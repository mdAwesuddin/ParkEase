terraform {
  required_version = ">= 1.7.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.70"
    }
  }

  # Configure remote S3 + DynamoDB state backend before running terraform init in AWS:
  # backend "s3" {
  #   bucket         = "parqorbit-terraform-state-<account-id>"
  #   key            = "parqorbit/terraform.tfstate"
  #   region         = "ap-south-1"
  #   dynamodb_table = "parqorbit-terraform-locks"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "Parqorbit"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}
