# Parqorbit AWS Infrastructure as Code (Terraform)

This directory defines reproducible AWS infrastructure for Parqorbit (`staging` and `production`).

> **Important:** No cloud resources have been provisioned automatically. Do not run `terraform apply` until AWS account credentials, budget authorization, domain names, and ACM TLS certificates are prepared.

## Architecture Summary
- **Frontend:** Private S3 static bucket + CloudFront CDN (OAC, HTTPS redirect, SPA 403/404 -> `/index.html`).
- **Backend:** ECR (immutable tags, scan-on-push) + ECS Fargate in private subnets behind an HTTPS Application Load Balancer with `/health/ready` checks, deployment circuit breaker auto-rollback, and sticky cookies for Socket.IO handshakes.
- **Database:** Managed Amazon RDS PostgreSQL 16 (private subnets, encrypted storage, forced TLS, Secrets Manager managed master password, automated backups + PITR, Multi-AZ in production).
- **Redis:** Managed Amazon ElastiCache Redis 7 (private subnets, encryption in transit & at rest, Multi-AZ automatic failover in production).
- **Storage:** Separate S3 buckets for public approved listing media (`public_media`) and strictly private owner verification/dispute documents (`private_docs`, SSE-AES256 + versioning + noncurrent retention).
- **Secrets & Observability:** AWS Secrets Manager secret shell + CloudWatch Log Group + CloudWatch Alarms wired to SNS.

## Required Manual Pre-Requisites Before `terraform apply`
1. Create an S3 state bucket and DynamoDB lock table, then uncomment the `backend "s3"` block in `providers.tf`.
2. Provision ACM TLS certificates (in `us-east-1` for CloudFront and `ap-south-1` for the ALB) and supply their ARNs.
3. Replace placeholder `frontend_domain` and `api_domain` in `environments/staging.tfvars` and `environments/production.tfvars`.
4. Populate the JSON keys inside AWS Secrets Manager secret `parqorbit-<env>/app-secrets` (`DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HASH_SECRET`, `QR_TOKEN_SECRET`, `MAIL_HOST`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`).
5. Enable PostGIS on the RDS database (`CREATE EXTENSION IF NOT EXISTS postgis;`) before running `npx prisma migrate deploy`.

## Safe Workflow
```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan -var-file=environments/staging.tfvars -out=staging.tfplan
# Review plan carefully before applying:
# terraform apply staging.tfplan
```
