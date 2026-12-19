# Parqorbit Phase 10 – Rollback Runbook

## Decision Criteria for Immediate Rollback
Trigger rollback if any of the following occur after release:
- `/health/ready` fails or ECS Deployment Circuit Breaker reports unhealthy tasks.
- Elevated `5xx` error rate or authentication/booking/payment failures.
- Broken frontend bundle, blank page, or severe UI regression.

## 1. Backend Rollback (ECS Fargate — ~3–5 minutes)
ECS Deployment Circuit Breaker automatically rolls back failed task launches during rollout. For post-rollout rollback to the previous verified task definition revision:
```bash
# List recent task definition revisions
aws ecs list-task-definitions --family-prefix parqorbit-production-backend --sort DESC --max-items 5

# Roll back ECS service to previous healthy revision <N-1>
aws ecs update-service \
  --cluster parqorbit-production-cluster \
  --service parqorbit-production-backend \
  --task-definition parqorbit-production-backend:<PREVIOUS_REVISION> \
  --force-new-deployment

aws ecs wait services-stable \
  --cluster parqorbit-production-cluster \
  --services parqorbit-production-backend
```

## 2. Frontend Rollback (S3 + CloudFront — ~2–5 minutes)
Option A (Preferred — Re-deploy previous Git SHA):
- Run `deploy-production.yml` with the previous verified `image_tag` and `run_migrations=false`.
Option B (Emergency S3 Version Restore):
- Restore prior `index.html` object version in `parqorbit-production-frontend-*` (S3 versioning is enabled) and invalidate CloudFront:
```bash
aws cloudfront create-invalidation \
  --distribution-id <PROD_CLOUDFRONT_DISTRIBUTION_ID> \
  --paths "/index.html"
```

## 3. Configuration / Secret Rollback
- Revert secret JSON in AWS Secrets Manager (`AWSPREVIOUS` version stage) or toggle feature flags (`AI_ENABLED=false`, `PAYMENTS_ENABLED=false`, `WORKERS_ENABLED=false`) and force a new ECS deployment.

## 4. Database Migration Rollback Policy
> **Critical Rule:** Never run destructive `DROP TABLE` / `prisma migrate reset` commands in production.
- All schema migrations follow backward-compatible expand-and-contract patterns so the previous backend revision continues running safely against the migrated schema.
- Only if a migration caused data corruption (and after pausing traffic/maintenance mode): restore the pre-release RDS snapshot (`parqorbit-prod-pre-release-<timestamp>`) or execute RDS PITR to the timestamp immediately preceding the migration, then verify integrity before re-pointing `DATABASE_URL`.
