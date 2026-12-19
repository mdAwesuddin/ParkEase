# Parqorbit Phase 10 – Operational Handbook

## Daily & Weekly Operations Checks
- **Health & Availability:** Verify `/health/ready` (`database: connected`, `redis: connected`) and CloudWatch alarm state (all `OK`).
- **Payments & Reconciliation:** Review `/admin/reconciliation` for any stale `PENDING` payment attempts, failed webhooks, or refund exceptions.
- **Trust & Moderation Queues:** Review `/admin/owners/verification`, `/admin/listings`, `/admin/support`, `/admin/disputes`, and `/admin/risk-flags`.
- **AI Usage & Cost Control:** Review `/admin/ai-insights` usage dashboard for daily token consumption, provider error rates, and quota ceilings; disable individual features or master `AI_ENABLED` instantaneously if provider costs spike.
- **Monetization & Campaigns:** Review `/admin/monetization`, `/admin/campaigns`, and `/admin/growth` for active coupon/campaign budget consumption and abnormal redemption flags.

## Graceful Shutdown & Zero-Downtime Restart Behavior (`backend/src/server.ts`)
When ECS sends `SIGTERM`:
1. `shuttingDown` flips to `true` immediately -> `/health/ready` returns `503` so ALB stops routing new requests.
2. `DistributedJobRunner.stopAndDrain()` stops new ticks and awaits active in-flight background jobs (bounded to half of `SHUTDOWN_TIMEOUT_MS`).
3. Socket.IO server closes gracefully; HTTP server stops accepting new connections and calls `httpServer.closeIdleConnections()`.
4. Redis clients quit cleanly; Prisma disconnects from PostgreSQL.
5. Failsafe timer guarantees clean exit within `SHUTDOWN_TIMEOUT_MS` (default 20s in prod; ECS `stopTimeout = 30s`).

## Secret Rotation Schedule
- **Every 90 days (or immediately on suspected exposure):** Rotate `MAIL_PASSWORD`, `AI_API_KEY`, and RDS master password (automated by AWS Secrets Manager).
- **Planned maintenance rotation:** Rotate `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (forces re-login via Email OTP). Rotate `QR_TOKEN_SECRET` carefully during low-booking windows (active encrypted QR tokens depend on `QR_TOKEN_SECRET`).

## Local Developer Quickstart (Zero Cloud Required)
```powershell
docker compose up -d postgres redis mailpit
cd backend; npm run prisma:generate; npx prisma migrate deploy; npm run dev
# In a second terminal:
cd frontend; npm run dev
```
Local URLs: Frontend `http://localhost:5173`, Backend `http://localhost:4000`, Mailpit UI `http://localhost:8025`.
