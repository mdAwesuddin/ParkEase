# Parqorbit Phase 10 – Logging & Observability

## Structured JSON Logging (`backend/src/utils/logger.ts`)
Every log line emitted to `stdout`/`stderr` (captured automatically by AWS CloudWatch `awslogs` driver in ECS) follows a consistent JSON schema:
```json
{
  "ts": "2026-12-19T08:39:51.193Z",
  "level": "info",
  "service": "parqorbit-api",
  "env": "production",
  "message": "HTTP request completed",
  "requestId": "87adc4ff-da51-4ca6-979c-1468723dcca0",
  "method": "GET",
  "path": "/api/v1/parking/search",
  "statusCode": 200,
  "durationMs": 42.18,
  "ip": "203.0.113.42"
}
```
- **Configurable Severity:** Controlled via `LOG_LEVEL=debug|info|warn|error` (default `info`).
- **Recursive Secret Redaction (`redactLogMeta`):** Traverses nested objects and arrays (up to depth 6, cycle-safe) and masks any key matching `otp`, `password`, `token`, `secret`, `apikey`, `authorization`, `cookie`, `signature`, `database_url`, etc. with `[REDACTED]`.
- **Redis URL Masking:** `RedisService` masks passwords before logging connection endpoints (`redis://:***@host:6379`).

## Request Correlation (`backend/src/middlewares/requestLogger.ts` & `errorHandler.ts`)
- Every incoming HTTP request validates an optional inbound `X-Request-Id` header (`/^[a-zA-Z0-9._-]{8,128}$/`) or generates a fresh UUIDv4.
- `X-Request-Id` is echoed on every response (`exposedHeaders: ['X-Request-Id']`), logged with request completion metrics, and returned inside error payloads (`error.requestId`) so support tickets and CloudWatch error logs correlate 1:1 without exposing stack traces.

## Background Job & Database Observability
- `DistributedJobRunner.getTelemetry()` tracks `runs`, `successes`, `failures`, `skippedLocked`, `lastRunAt`, `lastDurationMs`, and `lastError` for every scheduled worker.
- RDS Parameter Group logs queries exceeding `500ms` (`log_min_duration_statement = 500`) and exports `postgresql` + `upgrade` logs to CloudWatch alongside RDS Performance Insights.
- ECS Cluster enables **Container Insights** for CPU, memory, and task lifecycle metrics.

## Log Retention
- Staging CloudWatch Logs: `14` days (`staging.tfvars`).
- Production CloudWatch Logs: `90` days (`production.tfvars`).
- AI conversations are automatically purged by `ai-conversation-retention` per `AI_CONVERSATION_RETENTION_DAYS` (default `30` days).
