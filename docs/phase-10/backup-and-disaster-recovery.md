# Parqorbit Phase 10 – Backup & Disaster Recovery

## Backup Strategy
1. **PostgreSQL/PostGIS (`infra/terraform/rds.tf`):**
   - Automated encrypted daily RDS snapshots during low-traffic UTC window (`20:00-21:00 UTC`).
   - Point-in-Time Recovery (PITR) via continuous WAL archiving (`14` days retention in production, `7` days in staging).
   - Mandatory pre-release RDS snapshot created automatically by `.github/workflows/deploy-production.yml` before running migrations.
   - `deletion_protection = true` and `skip_final_snapshot = false` in production.
2. **Cloud Storage (`infra/terraform/s3_cloudfront.tf`):**
   - S3 Versioning enabled on `frontend` and `private_docs` buckets (90-day noncurrent version retention) with AES-256 encryption and Block Public Access.
   - Optional S3 Cross-Region Replication (CRR) recommended once multi-region compliance is required.
3. **Redis (`infra/terraform/redis.tf`):**
   - Ephemeral coordination store (not financial source of truth); daily snapshot retention (5 days prod) + Multi-AZ automatic failover.

## Realistic Recovery Targets (Subject to Business Sign-Off)
> Targets below reflect typical AWS RDS Multi-AZ + PITR operational norms for this architecture and are **not contractual SLAs** until validated in the live AWS account.
- **Target RPO (Database):** ≤ 5 minutes (RDS WAL PITR) / 0 seconds on Multi-AZ automatic failover.
- **Target RTO (Database Restore to New Instance):** ~20–45 minutes depending on database size and DNS/endpoint cutover.
- **Target RTO (Stateless Backend / Frontend Rollback):** ~5–10 minutes.

## Executed Local Restore Verification Drill (`backend/scripts/backup-restore-verify.ps1`)
Executed against local Docker PostgreSQL/PostGIS (`parkease-postgres`) on **2026-12-17**:
1. Created custom-format compressed backup via `pg_dump -F c` (`331,830` bytes).
2. Provisioned isolated recovery database `parkease_restore_verify`.
3. Restored archive via `pg_restore --no-owner --no-privileges` (exit code `0`).
4. Verified restored schema, PostGIS extension, and relational records:
   - `postgis_version`: `3.7 USE_GEOS=1 USE_PROJ=1 USE_STATS=1`
   - `prisma_migrations` (applied): `12`
   - `users`: `4`, `parking_listings`: `1`, `bookings`: `1`, `booking_status_history`: `3`, `payment_records`: `2`, `payment_audit_logs`: `2`, `owner_verification_documents`: `0`, `admin_audit_logs`: `4`
5. Dropped temporary recovery DB and dump artifact cleanly.

## Production Recovery Drill Cadence
Run a quarterly AWS RDS PITR restore drill into a non-production VPC recovery instance, execute the SQL verification queries above plus `npx prisma migrate status`, and record elapsed RTO before terminating the drill instance.
