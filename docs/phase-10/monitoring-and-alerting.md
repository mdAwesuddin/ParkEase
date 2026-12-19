# Parqorbit Phase 10 – Monitoring & Alerting

## Health & Readiness Probes (`backend/src/app.ts`)
| Endpoint | Purpose | Success (`200`) | Failure (`503`) |
| --- | --- | --- | --- |
| `GET /health` & `GET /health/live` | Container liveness check (Docker / ECS) | Process alive (`status: "alive"`) | Process unresponsive |
| `GET /health/ready` | ALB Target Group readiness check | `!isShuttingDown && DB connected && (!redisEnabled || redis connected)` | Shutting down, DB unreachable, or Redis disconnected |
| `GET /api/v1/health` | Minimal service summary | Safe public summary (zero secrets/modes/providers exposed) | Shutting down or DB error |

## CloudWatch Alarms & SNS Notifications (`infra/terraform/secrets_monitoring.tf`)
All operational alarms publish to `parqorbit-<env>-ops-alerts` SNS topic (subscribe ops email / Slack / PagerDuty):

| Alarm | Metric | Threshold | Evaluation | Action |
| --- | --- | --- | --- | --- |
| API 5xx Surge | `AWS/ApplicationELB HTTPCode_Target_5XX_Count` | `> 10` in 60s | 2 periods | Page on-call; inspect requestId error logs |
| Unhealthy Backend Tasks | `AWS/ApplicationELB UnHealthyHostCount` | `> 0` | 2 periods | Inspect `/health/ready`, ECS task events, DB/Redis |
| RDS High CPU | `AWS/RDS CPUUtilization` | `> 80%` | 3× 5 min | Check slow query logs (`>500ms`) & connection pool |
| RDS Low Storage | `AWS/RDS FreeStorageSpace` | `< 3 GiB` | 2× 5 min | Verify autoscaling & archive/vacuum bloat |
| Redis Evictions | `AWS/ElastiCache Evictions` | `> 100` in 5m | 2 periods | Inspect cache key growth or scale Redis memory |

## Application-Level Operational Signals to Track via Log Metric Filters
Create CloudWatch Logs Metric Filters on `/ecs/parqorbit-<env>-backend` JSON logs for:
- `level = "error"` AND `message = "Background job execution failed"` (hold expiration, webhook worker, payment reconciliation, retention sweep).
- `message = "Failed to deliver OTP email via SMTP transport"` (email provider outage).
- `message = "Redis client error"` (ElastiCache connectivity degradation).
- `message = "Unhandled application error"` (500 responses with `requestId`).
- High rate of `statusCode = 429` on `/api/v1/auth/*` (OTP brute-force attempts).
- Payment webhook failures & reconciliation exceptions (also visible in Admin Reconciliation & Risk Flag dashboards).
