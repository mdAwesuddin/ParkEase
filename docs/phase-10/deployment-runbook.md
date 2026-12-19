# Parqorbit Phase 10 – Deployment Runbook

## Pre-Deployment Verification Checklist
1. Confirm target commit SHA passed all checks in `.github/workflows/ci.yml` (lint, typecheck, Prisma validate, 29/29 backend test files, 12/12 frontend test files, production builds, `scripts/audit-production-content.mjs`, Docker builds).
2. Confirm Secrets Manager secret `parqorbit-<env>/app-secrets` contains all required environment keys matching `backend/.env.<env>.example`.
3. Confirm RDS PostgreSQL has PostGIS enabled (`CREATE EXTENSION IF NOT EXISTS postgis;`) on first-time environment bootstrap.
4. Confirm Razorpay mode matches environment (`test` in staging; `live` in production ONLY after Stage A/B sign-off).

## Initial AWS Infrastructure Provisioning (Manual Authorized Step)
```bash
cd infra/terraform
terraform init
terraform fmt -check
terraform validate
terraform plan -var-file=environments/staging.tfvars -out=staging.tfplan
# Review every resource and cost assumption before applying:
terraform apply staging.tfplan
```
Repeat with `environments/production.tfvars` only after staging acceptance testing passes and production budget is approved.

## Staging Release Procedure
1. Merge verified PR into the `staging` branch (or trigger `.github/workflows/deploy-staging.yml` manually).
2. Monitor workflow stages:
   - ECR image build & push (`<sha>`)
   - One-off ECS Fargate `npx prisma migrate deploy` task (`exitCode == 0`)
   - ECS rolling deployment (`services-stable`)
   - Frontend build + `audit-production-content.mjs` + S3 sync + CloudFront invalidation
   - Smoke checks (`/health/live`, `/health/ready`, frontend root)
3. Execute manual staging acceptance walkthrough (Customer booking, Owner QR check-in/out, Admin moderation, Razorpay Test Mode checkout/webhook/refund).

## Production Release Procedure (Controlled Promotion)
1. Open GitHub Actions → **Deploy Production (Controlled Promotion)** → **Run workflow**.
2. Enter the exact immutable `image_tag` (Git SHA already verified in staging) and confirm `run_migrations`.
3. Designated reviewer approves the `production` GitHub Environment deployment gate.
4. Monitor automated steps:
   - Pre-release RDS snapshot creation & completion
   - One-off ECS `npx prisma migrate deploy` task
   - ECS Fargate blue/green-style rolling rollout (`minimum_healthy_percent=100`, circuit-breaker auto-rollback enabled)
   - Frontend build, content audit, S3 sync, CloudFront invalidation
   - Post-deploy health verification
5. Monitor CloudWatch Alarms (`alb_5xx`, `alb_unhealthy_hosts`, `rds_cpu`) and structured JSON logs for 30 minutes post-release.
