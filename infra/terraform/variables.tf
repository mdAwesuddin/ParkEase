variable "aws_region" {
  description = "Primary AWS region for Parqorbit deployment"
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Target deployment environment (staging or production)"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be either 'staging' or 'production'."
  }
}

variable "vpc_cidr" {
  description = "CIDR block for the environment VPC"
  type        = string
  default     = "10.20.0.0/16"
}

variable "availability_zones" {
  description = "Two availability zones for high availability"
  type        = list(string)
  default     = ["ap-south-1a", "ap-south-1b"]
}

variable "frontend_domain" {
  description = "Public frontend domain (placeholder until DNS is purchased & delegated)"
  type        = string
}

variable "api_domain" {
  description = "Public backend API domain (placeholder until DNS is purchased & delegated)"
  type        = string
}

variable "acm_certificate_arn_regional" {
  description = "ACM certificate ARN in aws_region for ALB HTTPS listener (leave empty to attach later)"
  type        = string
  default     = ""
}

variable "acm_certificate_arn_cloudfront" {
  description = "ACM certificate ARN in us-east-1 for CloudFront custom domain (leave empty for default CloudFront cert)"
  type        = string
  default     = ""
}

variable "ecs_cpu" {
  description = "Fargate task CPU units"
  type        = number
  default     = 512
}

variable "ecs_memory" {
  description = "Fargate task memory in MiB"
  type        = number
  default     = 1024
}

variable "ecs_desired_count" {
  description = "Desired number of backend ECS Fargate tasks"
  type        = number
  default     = 2
}

variable "backend_image_tag" {
  description = "ECR Docker image tag for backend deployment"
  type        = string
  default     = "latest"
}

variable "rds_instance_class" {
  description = "RDS PostgreSQL instance class"
  type        = string
  default     = "db.t4g.micro"
}

variable "rds_allocated_storage_gb" {
  description = "Initial RDS storage in GiB"
  type        = number
  default     = 20
}

variable "rds_max_allocated_storage_gb" {
  description = "Maximum autoscaled RDS storage in GiB"
  type        = number
  default     = 100
}

variable "rds_multi_az" {
  description = "Enable Multi-AZ standby for RDS PostgreSQL"
  type        = bool
  default     = false
}

variable "rds_backup_retention_days" {
  description = "Automated RDS backup retention in days (PITR enabled when > 0)"
  type        = number
  default     = 7
}

variable "rds_deletion_protection" {
  description = "Prevent accidental RDS deletion"
  type        = bool
  default     = true
}

variable "redis_node_type" {
  description = "ElastiCache Redis node type"
  type        = string
  default     = "cache.t4g.micro"
}

variable "redis_num_cache_clusters" {
  description = "Number of Redis nodes (1 for staging, 2 for production HA)"
  type        = number
  default     = 1
}

variable "log_retention_days" {
  description = "CloudWatch log retention days"
  type        = number
  default     = 30
}

variable "alert_email" {
  description = "SNS alert notification email for operational alarms"
  type        = string
  default     = ""
}
