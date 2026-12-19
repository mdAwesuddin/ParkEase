# Parqorbit Phase 10 – CI/CD Pipeline Architecture

Parqorbit extends GitHub Actions with three dedicated workflows under `.github/workflows/`:

## 1. Pull Request & Branch Verification (`.github/workflows/ci.yml`)
Triggered on every pull request and push to `main` or `staging`. Configure GitHub Branch Protection to require all three jobs before merge:
- **`backend-verify`:** Spins up real `postgis/postgis:16-3.7` and `redis:7-alpine` service containers; runs `prisma validate`, `prisma generate`, `prisma migrate deploy`, `npm run lint`, `npm run typecheck`, full Vitest unit & integration suite (`--fileParallelism=false --testTimeout=30000`), `npm run build`, and `npm audit --omit=dev --audit-level=high`.
- **`frontend-verify`:** Runs `npm run lint`, `npm run typecheck`, Vitest component suite, `npm run build`, automated production content/bundle audit (`node scripts/audit-production-content.mjs`), and `npm audit --omit=dev --audit-level=high`.
- **`docker-build-check`:** Builds both `backend/Dockerfile` and `frontend/Dockerfile` to ensure container definitions never break.

## 2. Staging Deployment (`.github/workflows/deploy-staging.yml`)
Triggered on merge to `staging` (or manual dispatch) using short-lived **AWS OIDC credentials** (no long-lived IAM keys):
1. Builds and pushes immutable Docker image tagged with `${{ github.sha }}` to Staging ECR.
2. Launches a **single controlled one-off ECS Fargate task** executing `npx prisma migrate deploy` and verifies exit code `0`.
3. Updates the staging ECS service (`--force-new-deployment`) and waits for `services-stable`.
4. Builds staging Vite SPA, enforces `node scripts/audit-production-content.mjs`, syncs immutable `/assets` + no-cache `index.html` to Staging S3, and invalidates CloudFront.
5. Executes smoke checks against `/health/live`, `/health/ready`, and staging SPA root.

## 3. Production Deployment (`.github/workflows/deploy-production.yml`)
Strictly gated by manual `workflow_dispatch` + GitHub `production` environment required reviewers:
1. Checks out the exact immutable `image_tag` (Git SHA previously verified in staging).
2. Creates a pre-release **RDS safety snapshot** (`parqorbit-prod-pre-release-<timestamp>`) and waits for snapshot completion before running migrations.
3. Runs controlled one-off ECS `npx prisma migrate deploy` task.
4. Rolls out production ECS service (with ECS Deployment Circuit Breaker automatic rollback enabled if `/health/ready` fails).
5. Builds, audits, and syncs production frontend bundle to Production S3 + invalidates CloudFront.
6. Verifies `/health/live`, `/health/ready`, and production homepage.

## Required GitHub Repository Configuration
Create `staging` and `production` GitHub Environments (with Required Reviewers on `production`) and configure OIDC IAM deploy role ARNs (`AWS_DEPLOY_ROLE_ARN`, `AWS_PROD_DEPLOY_ROLE_ARN`) plus environment variables (`ECR_*`, `ECS_*`, `FRONTEND_S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`, `PROD_RDS_INSTANCE_ID`, `*_URL`).
