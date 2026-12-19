# Parqorbit Phase 10 – PostgreSQL & PostGIS Production Setup

## Managed Database Configuration (`infra/terraform/rds.tf`)
- **Engine:** Amazon RDS PostgreSQL `16.4` with PostGIS extension (`CREATE EXTENSION IF NOT EXISTS postgis;`).
- **Network Isolation:** Deployed strictly in `private_data` subnets (`publicly_accessible = false`), ingress restricted to port `5432` from the `ecs_backend` security group only.
- **Encryption:** At-rest storage encryption (`storage_encrypted = true` on `gp3`) and forced TLS in transit (`rds.force_ssl = 1` + `?sslmode=require` in `DATABASE_URL`).
- **High Availability & Backups:** Multi-AZ standby in production (`rds_multi_az = true`), automated daily snapshots (`14` days retention in production, `7` days in staging) with Point-in-Time Recovery (PITR), deletion protection enabled, and final snapshot required in production.
- **Query Visibility:** `log_min_duration_statement = 500` ms + Performance Insights enabled.

## Connection Pooling
- Every ECS task configures bounded Prisma pool parameters in `DATABASE_URL` (e.g., `connection_limit=20&pool_timeout=20`), keeping total connections well below RDS `max_connections` as ECS scales horizontally.
- For high horizontal scale (>5 ECS tasks), place **Amazon RDS Proxy** between ECS and RDS.
- Local Windows tip: always use IPv4 `127.0.0.1:5433` instead of `localhost:5433` in `.env` and `TEST_DATABASE_URL` to avoid Windows IPv6 `::1` fallback delays against IPv4 Docker port bindings.

## Migration Safety Rules
1. **Never edit historical Prisma migrations** under `backend/prisma/migrations/` (12 verified additive migrations across Phases 2–8).
2. **Never run `prisma migrate reset` or `prisma db push`** against staging or production.
3. **Never run migrations from app startup** across multiple concurrent ECS replicas.
4. Execute `npx prisma migrate deploy` exclusively via a **single controlled one-off ECS Fargate task** in CI/CD (`deploy-staging.yml` / `deploy-production.yml`) **after** taking a pre-release RDS snapshot in production.
5. Verify `npx prisma migrate status` before proceeding to ECS service rollout.
6. Prefer backward-compatible expand-and-contract schema changes so backend rollbacks remain safe without destructive DB rollbacks.
