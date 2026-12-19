# Parqorbit Phase 10 – Redis & Distributed Background Workers

## Redis Architecture (`backend/src/modules/infra/redis.service.ts`)
PostgreSQL remains the sole source of truth for all bookings, capacities, payments, refunds, earnings, subscriptions, and loyalty ledgers. Redis serves strictly for distributed ephemeral coordination and scalability:
1. **Distributed Rate Limiting (`ResilientRedisRateLimitStore` in `backend/src/middlewares/rateLimiters.ts`):** Atomic Lua `INCR` + `PEXPIRE` across all 11 rate limiters (`otp-ip`, `otp-email`, `search`, `booking-create`, `booking-verify`, `payment`, `report`, `support`, `ai`, `growth`, `admin`) with key prefixing (`REDIS_KEY_PREFIX`).
2. **Socket.IO Cross-Instance Adapter (`@socket.io/redis-adapter`):** Dedicated `socket-pub` and `socket-sub` Redis clients broadcast real-time booking, payment, trust-ops, and growth events across all ECS replicas.
3. **Distributed Background Job Locking (`DistributedJobRunner`):** Atomic `SET key token PX ttl NX` with safe Lua compare-and-delete release prevents duplicate sweeper execution across replicas.
4. **Cross-Instance Caching & Deduplication:** User-isolated AI response cache (`AIUsageService`) and 60-second email notification deduplication (`EmailService`).

## Redis Outage & Failure Behavior
- **Startup resilience:** If Redis is temporarily unreachable, `RedisService` logs a sanitized warning (password masked) and reconnects with bounded exponential backoff (capped at 5s).
- **Readiness probe:** When `REDIS_ENABLED=true`, `GET /health/ready` reports `redis: "disconnected"` and returns `HTTP 503` so ALB avoids routing new traffic to impaired tasks.
- **Security-sensitive rate limits are NEVER bypassed:** If Redis commands fail mid-request, `ResilientRedisRateLimitStore` automatically falls back to a bounded in-memory sliding counter (`maxFallbackEntries = 10,000`) until Redis recovers.
- **Core marketplace continuity:** Bookings, payments, and auth continue functioning against PostgreSQL even during a Redis blip.

## Distributed Background Jobs (`backend/src/modules/infra/jobRunner.service.ts`)
Controlled via `WORKERS_ENABLED=true` (can be isolated to a dedicated worker task or run safely across replicas using Redis locks):
- `booking-hold-expiration` (`BOOKING_HOLD_SWEEP_INTERVAL_MS`, default 60s)
- `razorpay-webhook-processor` (`WEBHOOK_WORKER_INTERVAL_MS`, default 10s)
- `payment-reconciliation` (`PAYMENT_RECONCILE_INTERVAL_MS`, default 120s)
- `ai-conversation-retention` (hourly purge per `AI_CONVERSATION_RETENTION_DAYS`)
- `growth-lifecycle-sweep` (`GROWTH_SWEEP_INTERVAL_MS`, default 300s)

Every job has both a cross-instance Redis lock AND an in-process non-overlap guard, records structured run/success/failure/skipped telemetry, and drains cleanly via `jobRunner.stopAndDrain()` during `SIGTERM`/`SIGINT` graceful shutdown.

## Verification
Verified against live local Redis 7 (`parqorbit-redis`) in `backend/tests/integration/production-readiness.integration.test.ts` and unit-tested for outage fallback in `backend/tests/unit/production-readiness.unit.test.ts`.
