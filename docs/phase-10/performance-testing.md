# Parqorbit Phase 10 – Performance & Load Testing

## Scalability Foundations Implemented
- **Database:** Spatial GiST & composite booking/payment indexes, bounded Prisma connection pool (`connection_limit=20&pool_timeout=20`), paginated list endpoints across customer/owner/admin APIs, and `SELECT ... FOR UPDATE` row-locked capacity transactions preserving strict no-overbooking guarantees under concurrency.
- **Caching & Distributed State:** Redis-backed rate limiting, user-isolated AI response caching, `Cache-Control: public, max-age=3600` on dynamic XML sitemap, immutable 1-year caching on hashed Vite assets, and horizontal ECS scaling with `@socket.io/redis-adapter`.
- **Frontend:** Route-level lazy loading (`React.lazy` + code splitting), lazy-loaded listing images, and zero unused Phase 1 demo datasets bundled into `frontend/dist`.

## Executed Load Test Results (`backend/scripts/load-test.mjs`)
**Date:** 2026-12-19  
**Target:** Live local Parqorbit backend (`http://127.0.0.1:4000`, Node.js 22 + PostGIS 16-3.7 + Redis 7 connected + Socket.IO Redis adapter enabled)  
**Parameters:** Concurrency = `12` parallel workers, `120` requests per scenario (`480` total requests)

| Scenario | Success (`2xx`) | `429` | Errors | Throughput (RPS) | p50 | p95 | p99 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Health Readiness Probe (`/health/ready`) | 120 | 0 | 0 | 55.4 req/s | 6.69 ms | 2086.31 ms* | 2104.83 ms* |
| PostGIS Spatial Search (`/api/v1/parking/search`) | 120 | 0 | 0 | 120.4 req/s | 82.01 ms | 242.28 ms | 259.85 ms |
| Public Offers & Coupons (`/api/v1/coupons/available`) | 120 | 0 | 0 | 569.2 req/s | 20.33 ms | 30.08 ms | 32.29 ms |
| Dynamic XML Sitemap (`/api/v1/seo/sitemap.xml`) | 120 | 0 | 0 | 285.5 req/s | 31.86 ms | 92.45 ms | 97.01 ms |

*\*Note on `/health/ready` p95:* On Windows Docker, the first batch of cold DB pool connections resolved `localhost` in local `.env` before falling back from IPv6 `::1` to IPv4 `127.0.0.1` (~2s TCP timeout), while warm steady-state latency was `6.69 ms`. Switching local `.env` `DATABASE_URL` to `127.0.0.1:5433` eliminates this Windows loopback delay (and Linux/AWS ECS connects directly via private IPv4 VPC DNS).

## Concurrent Booking & Financial Integrity Verification
- **`booking.concurrency.test.ts` (real PostgreSQL):** 6 simultaneous `TWO_WHEELER` booking requests against `capacity=2` plus 1 simultaneous `SEDAN` booking against `capacity=1` passed in `972 ms` — strictly confirming 2 two-wheeler + 1 sedan bookings and rejecting all 4 excess concurrent requests with zero overbooking.
- **`growth.coupons-referrals-loyalty.test.ts` (real PostgreSQL):** Simultaneous coupon redemptions against a 1-use coupon passed — strictly granting 1 `201` and rejecting the competing race with `409`.
- **Rate-Limit Enforcement Under Load:** Immediately following the 120-request search burst, subsequent requests from the same IP received `HTTP 429 Too Many Requests` via `ResilientRedisRateLimitStore`, confirming distributed throttling works end-to-end.

## Staging Load Testing Before Production Go-Live
Before public launch, re-run `node backend/scripts/load-test.mjs` (plus k6/Artillery scenarios for authenticated booking + webhook bursts) against the AWS Staging ALB with realistic seeded inventory (1,000+ listings) to validate ECS autoscaling thresholds and RDS CPU headroom.
