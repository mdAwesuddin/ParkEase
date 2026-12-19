# =============================================================================
# Parqorbit PostgreSQL / PostGIS Backup & Restore Verification Drill
# Runs a real pg_dump -> restores into an isolated temporary recovery database
# -> verifies PostGIS, Prisma migrations, and core table counts -> cleans up.
# =============================================================================
param(
  [string]$ContainerName = "parkease-postgres",
  [string]$PgUser = "parkease",
  [string]$SourceDb = "parkease_dev",
  [string]$VerifyDb = "parkease_restore_verify"
)

$ErrorActionPreference = "Stop"

Write-Host "[backup-drill] Starting real backup & restore verification drill..."
$dumpPath = "/tmp/parqorbit_backup_drill.dump"

# 1. Create custom-format compressed backup
docker exec $ContainerName pg_dump -U $PgUser -d $SourceDb -F c -f $dumpPath
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }

$dumpSize = (docker exec $ContainerName stat -c %s $dumpPath).Trim()
Write-Host "[backup-drill] Backup created inside container ($dumpSize bytes)."

try {
  # 2. Create isolated temporary recovery database
  docker exec $ContainerName psql -U $PgUser -d postgres -c "DROP DATABASE IF EXISTS $VerifyDb;" | Out-Null
  docker exec $ContainerName psql -U $PgUser -d postgres -c "CREATE DATABASE $VerifyDb;" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Failed to create recovery database $VerifyDb" }

  # 3. Restore backup into isolated recovery database
  docker exec $ContainerName pg_restore -U $PgUser -d $VerifyDb --no-owner --no-privileges $dumpPath
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE" }

  # 4. Verify PostGIS extension, Prisma migrations, and core tables
  $verifySql = @"
SELECT 'postgis_version' AS check_name, PostGIS_Version() AS result
UNION ALL
SELECT 'prisma_migrations', count(*)::text FROM "_prisma_migrations" WHERE finished_at IS NOT NULL
UNION ALL
SELECT 'users', count(*)::text FROM "users"
UNION ALL
SELECT 'parking_listings', count(*)::text FROM "parking_listings"
UNION ALL
SELECT 'bookings', count(*)::text FROM "bookings"
UNION ALL
SELECT 'booking_status_history', count(*)::text FROM "booking_status_history"
UNION ALL
SELECT 'payment_records', count(*)::text FROM "payment_records"
UNION ALL
SELECT 'payment_audit_logs', count(*)::text FROM "payment_audit_logs"
UNION ALL
SELECT 'owner_verification_documents', count(*)::text FROM "owner_verification_documents"
UNION ALL
SELECT 'admin_audit_logs', count(*)::text FROM "admin_audit_logs";
"@

  Write-Host "[backup-drill] Verification results against restored database ($VerifyDb):"
  docker exec $ContainerName psql -U $PgUser -d $VerifyDb -c $verifySql
  if ($LASTEXITCODE -ne 0) { throw "Restore integrity verification query failed" }

  Write-Host "[backup-drill] PASS — Backup and restore verified cleanly against isolated PostGIS database."
}
finally {
  # 5. Clean up temporary recovery database and dump file
  docker exec $ContainerName psql -U $PgUser -d postgres -c "DROP DATABASE IF EXISTS $VerifyDb;" | Out-Null
  docker exec $ContainerName rm -f $dumpPath | Out-Null
  Write-Host "[backup-drill] Cleaned up temporary recovery DB and dump artifact."
}
