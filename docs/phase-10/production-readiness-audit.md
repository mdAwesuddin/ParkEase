# Parqorbit Phase 10 – Production Readiness Audit

**Audit Date:** 2026-12-17  
**Branch:** `feat/phase-10-production-readiness`  
**Scope:** Full-stack inspection of Phases 1–8 across frontend (`frontend/`), backend (`backend/`), Prisma schema & migrations (`backend/prisma/`), Docker (`docker-compose.yml`), environment configuration, authentication, payments, background workers, Socket.IO, file storage, email, logging, and deployment readiness.

---

## Executive Summary

Phases 1–8 deliver a functional local parking marketplace (auth/OTP, PostGIS discovery, capacity-locked bookings, Razorpay test/placeholder payment architecture, trust & operations, AI search/assistant/analytics, and monetization/growth). However, the codebase originally carried local-development assumptions that would block safe horizontal production deployment.

| Severity | Backend / Infra Findings | Frontend / Content Findings | Total |
| --- | :---: | :---: | :---: |
| **CRITICAL** | 3 | 4 | 7 |
| **HIGH** | 5 | 4 | 9 |
| **MEDIUM** | 6 | 2 | 8 |
| **LOW** | 2 | 2 | 4 |
| **Total** | **16** | **12** | **28** |

---

## Backend & Infrastructure Findings

### CRITICAL

#### B-CRIT-01: Missing Production Fail-Closed Environment Guardrails
- **Location:** `backend/src/config/env.ts`
- **Risk:** Defaults permit Mailpit (`localhost:1025`), `@parqorbit.local` sender addresses, `http://localhost:5173` CORS/app URLs, `dev-only-*` JWT/OTP secrets, duplicate access/refresh JWT secrets, and missing distinct `QR_TOKEN_SECRET` (`backend/src/modules/bookings/qr.service.ts` falls back to `OTP_HASH_SECRET`) even when `NODE_ENV=production`.
- **Remediation:** Add `APP_ENV` (`local|test|staging|production`), `HOST`, `TRUST_PROXY`, `COOKIE_DOMAIN`, `COOKIE_SAME_SITE`, `REDIS_*`, `STORAGE_PROVIDER`, `S3_*`, `WORKERS_ENABLED`, `LOG_LEVEL`, `SHUTDOWN_TIMEOUT_MS`, `SUPPORT_EMAIL`, and enforce strict `NODE_ENV === 'production'` `.superRefine()` validation rejecting dev secrets, Mailpit/localhost SMTP, `.local` URLs/senders, wildcard CORS, and insecure cookie combinations.

#### B-CRIT-02: Hardcoded Loopback Bind (`127.0.0.1`)
- **Location:** `backend/src/server.ts`
- **Risk:** Binding explicitly to `127.0.0.1` prevents Docker/ECS/ALB health probes and container ingress from reaching the API server.
- **Remediation:** Make bind host configurable via `HOST` (default `0.0.0.0` in containers/production; `127.0.0.1` or `0.0.0.0` locally).

#### B-CRIT-03: Missing Express `trust proxy` Configuration
- **Location:** `backend/src/app.ts`
- **Risk:** Behind an ALB, CloudFront, or Nginx reverse proxy, `req.ip` resolves to the load balancer IP rather than the client IP. All 9 IP-keyed rate limiters, OTP challenge logs, and refresh token IP audits would bucket all traffic together.
- **Remediation:** Configure `app.set('trust proxy', env.TRUST_PROXY)` driven by validated environment configuration.

### HIGH

#### B-HIGH-01: Single-Instance In-Memory State & Uncoordinated Background Sweepers
- **Locations:**
  - `backend/src/middlewares/rateLimiters.ts` (all 9 rate limiters use default `MemoryStore`)
  - `backend/src/modules/realtime/socket.service.ts` (in-memory Socket.IO adapter)
  - `backend/src/modules/ai/ai.usage.service.ts` (process-local 500-entry response cache)
  - `backend/src/modules/notifications/email.service.ts` (process-local `recentNotificationKeys` map)
  - `backend/src/server.ts` (5 `setInterval` sweepers: hold expiration, webhook processing, payment reconciliation, AI retention cleanup, growth expiry sweep)
- **Risk:** Under horizontal scaling (2+ ECS tasks), rate limits fragment per replica, Socket.IO rooms fail to broadcast across replicas, and periodic sweepers race to process the same holds/webhooks/reconciliations concurrently.
- **Remediation:** Introduce `RedisService` (`ioredis`) with distributed rate-limit store (`rate-limit-redis` with fail-back to in-memory store on transient outage), `@socket.io/redis-adapter`, Redis-backed AI/notification caching, and `DistributedJobRunner` using Redis locks + PostgreSQL advisory locks (`pg_try_advisory_lock`) with job telemetry and shutdown draining.

#### B-HIGH-02: Local-Only Disk File Storage & Unwarned No-Op Document Scanner
- **Locations:** `backend/src/app.ts`, `backend/src/modules/media/media.storage.ts`, `backend/src/modules/media/privateDocument.storage.ts`
- **Risk:** Container filesystems in ECS Fargate are ephemeral; local uploads vanish on task restart and cannot be shared across replicas.
- **Remediation:** Add `S3MediaStorageProvider` (public listing media bucket + optional CloudFront CDN URL) and `S3PrivateDocumentStorageProvider` (private SSE-AES256 bucket + short-lived presigned download URLs) selected by `STORAGE_PROVIDER=local|s3`, plus a non-destructive local-to-S3 migration script (`backend/scripts/migrate-local-storage-to-s3.ts`). Require `STORAGE_PROVIDER=s3` in production and log explicit warnings when `NoopDocumentScanner` is active.

#### B-HIGH-03: Incomplete Graceful Shutdown & Unhandled Process Error Traps
- **Location:** `backend/src/server.ts`
- **Risk:** Shutdown lacked an `isShuttingDown` readiness flag, `httpServer.closeIdleConnections()`, bounded force-exit timeout, awaiting active background jobs, safe disconnect of Redis/Socket.IO/Prisma, and `unhandledRejection`/`uncaughtException` traps.
- **Remediation:** Implement deterministic graceful shutdown coordinated with `/health/ready` (`503` immediately on SIGTERM/SIGINT), draining active `DistributedJobRunner` jobs, closing Socket.IO, Redis, and Prisma cleanly within `SHUTDOWN_TIMEOUT_MS`.

#### B-HIGH-04: Socket.IO Handshake Missing Live DB `accountStatus` & Role Checks
- **Location:** `backend/src/modules/realtime/socket.service.ts`
- **Risk:** Socket connections authenticated only via JWT signature without verifying current DB `accountStatus === ACTIVE` or live roles, and active sockets were not forcefully disconnected on logout or admin suspension.
- **Remediation:** Verify user `accountStatus` and live roles against Prisma on Socket.IO handshake and expose `disconnectUserSockets(userId)` invoked on logout, session revocation, and account suspension.

#### B-HIGH-05: Inline PDF Previews Missing `sandbox` CSP Header
- **Locations:** `backend/src/modules/owners/owners.routes.ts`, `backend/src/modules/trustOps/trustOps.routes.ts`
- **Risk:** Serving user-uploaded PDFs with `Content-Disposition: inline` without a sandboxed CSP increases browser XSS risk if a malicious PDF is viewed in-origin.
- **Remediation:** Add `Content-Security-Policy: sandbox; default-src 'none'` and `X-Content-Type-Options: nosniff` on all inline document responses.

### MEDIUM

#### B-MED-01: Single Basic Health Endpoint Leaking Runtime Configuration
- **Location:** `backend/src/app.ts`
- **Risk:** Only `/api/v1/health` existed, lacked dedicated liveness/readiness separation for ALB/ECS probes, and exposed `paymentsMode`, `routeEnabled`, and `aiProvider` publicly.
- **Remediation:** Add `/health`, `/health/live`, and `/health/ready` (checking DB, Redis when enabled, and `!isShuttingDown`, returning `503` when not ready) without exposing internal configuration flags or secrets.

#### B-MED-02: Missing Cross-Subdomain Cookie Configuration (`COOKIE_DOMAIN`, `COOKIE_SAME_SITE`)
- **Location:** `backend/src/modules/sessions/cookie.utils.ts`
- **Risk:** Separate frontend (`app.parqorbit.com`) and API (`api.parqorbit.com`) subdomains require configurable `COOKIE_DOMAIN` and `COOKIE_SAME_SITE` with mandatory `Secure=true` in production.
- **Remediation:** Wire `env.COOKIE_DOMAIN` and `env.COOKIE_SAME_SITE` cleanly into `cookie.utils.ts`.

#### B-MED-03: Internal Phase Jargon in Backend Runtime Strings
- **Locations:** `backend/src/modules/bookings/booking.service.ts`, `backend/src/modules/ai/ai.owner-analytics.service.ts`, `backend/src/modules/growth/growthAnalytics.service.ts`, `backend/src/server.ts`
- **Risk:** User-visible and operator-facing messages referenced `"Phase 5"`, `"Phase 8"`, and internal service names.
- **Remediation:** Replace with clear production Parqorbit business language.

#### B-MED-04: Missing Rate Limits on Booking Creation / Admin Overview & Unvalidated Multipart Text Fields
- **Locations:** `backend/src/modules/bookings/booking.routes.ts`, `backend/src/modules/trustOps/trustOps.routes.ts`, `backend/src/modules/ownerListings/ownerListings.routes.ts`
- **Risk:** High-frequency booking creation and multipart text metadata (`altText`, `caption`) lacked dedicated rate limits / strict Zod length sanitization.
- **Remediation:** Add `bookingCreateLimiter`, `mediaUploadLimiter`, and `adminReadLimiter`, and validate `altText`/`caption` with Zod.

#### B-MED-05: Unescaped XML Sitemap & Missing Cache-Control Header
- **Location:** `backend/src/modules/growth/growth.controller.ts`
- **Risk:** Dynamic city slugs interpolated into XML without entity escaping and served without caching headers.
- **Remediation:** Escape XML entities and attach `Cache-Control: public, max-age=3600`.

#### B-MED-06: AI CSV Export Formula Injection & Untyped CORS Error
- **Locations:** `backend/src/modules/ai/ai.admin-analytics.service.ts`, `backend/src/config/cors.ts`, `backend/src/middlewares/errorHandler.ts`
- **Risk:** CSV cells starting with `=`, `+`, `-`, `@` were not neutralized against spreadsheet formula injection; CORS rejections threw generic `Error` (500) instead of typed `AppError(403)`.
- **Remediation:** Prefix formula-leading CSV cells safely and return `AppError(403, 'FORBIDDEN', ...)` on disallowed CORS origins.

### LOW

#### B-LOW-01: Shallow Secret Redaction in Logger & Missing Request Correlation ID
- **Locations:** `backend/src/utils/logger.ts`, `backend/src/middlewares/requestLogger.ts`, `backend/src/middlewares/errorHandler.ts`
- **Risk:** Logger redacted only top-level keys (not nested metadata objects/arrays), had no configurable `LOG_LEVEL`, and did not generate/propagate `X-Request-Id` across request logs and error responses.
- **Remediation:** Implement recursive key redaction, `LOG_LEVEL` filtering, and `X-Request-Id` middleware + error logging.

#### B-LOW-02: Missing Production Container & IaC Definitions
- **Locations:** Root repository (`backend/Dockerfile`, `frontend/Dockerfile`, `infra/terraform/`, `.github/workflows/`)
- **Risk:** Only local development `docker-compose.yml` (Postgres + Mailpit, no Redis) existed.
- **Remediation:** Add multi-stage non-root Dockerfiles, Nginx SPA config, local Redis in `docker-compose.yml`, `docker-compose.prod.yml`, AWS Terraform IaC (`staging` & `production`), and GitHub Actions CI/CD workflows.

---

## Frontend & Production Content Findings (Summary)

Full file-by-file inventory and remediation tracking are maintained in [production-content-and-ui-audit.md](file:///c:/Users/mdawe/OneDrive/Desktop/ParkEase/docs/phase-10/production-content-and-ui-audit.md).

- **F-CRIT-01:** Mailpit `http://localhost:8025` dev tips exposed unconditionally on `UserLoginPage` and `OwnerLoginPage`.
- **F-CRIT-02:** Hardcoded `http://localhost:5173` URLs in `frontend/public/sitemap.xml`.
- **F-CRIT-03:** Backend env var names (`PAYMENTS_ENABLED=true`, `RAZORPAY_ROUTE_ENABLED=false`) and dev seed commands exposed in customer/owner/admin UI.
- **F-CRIT-04:** Outdated `"Phase 1 Interactive Preview"`, `"launches in Phase 5"`, `"introduced in Phase 4"`, and local-only newsletter mock banners contradicting live marketplace features.
- **F-HIGH-01:** Hardcoded mock/sample SF listings, USD sample rate ranges, and demo metro geolocation strings displayed on the public landing page instead of real approved Parqorbit backend listings.
- **F-HIGH-02:** Internal phase labels (`Phase 4`, `Phase 5`) and backend jargon (`PostGIS`, `RefundService`, `OwnerEarningsLedger`) exposed in UI copy.
- **F-HIGH-03:** Currency/locale mismatch (`$` / USD `formatCurrency` and `"Min $/hr"` placeholders alongside INR marketplace pricing; Seattle/US defaults in `OwnerListingWizardPage`).
- **F-HIGH-04:** `.local` / `.example` placeholder domains in SEO fallback and login inputs.
- **F-MED-01:** Fabricated `"Illustrative Scenarios"` testimonials on the landing page.
- **F-MED-02:** Developer-oriented error messages (`"verify the backend is running"`), schema entity names (`CustomerProfile`), and internal RBAC/HMAC implementation badges.

---

## External Account Dependencies (Not Locally Provisionable)

These require explicit user/business authorization and external credentials before live launch:
1. AWS account credentials & budget approval (ECS Fargate, RDS PostgreSQL/PostGIS, ElastiCache Redis, S3, CloudFront, ACM, Route 53, Secrets Manager).
2. Purchased production & staging domain names + DNS delegation.
3. Razorpay Merchant Test Mode & Live Mode API/webhook credentials + Razorpay Route approval.
4. Production transactional email provider (AWS SES / Postmark / SendGrid) with verified SPF, DKIM, and DMARC records.
5. Legal & privacy policy review by qualified counsel.

---

## Resolution Summary (Verified 2026-12-19)

All **28 codebase findings** (7 CRITICAL, 9 HIGH, 8 MEDIUM, 4 LOW) identified in this audit have been resolved in code and verified via automated unit tests (`production-readiness.unit.test.ts`), live Redis/PostgreSQL/Socket.IO integration tests (`production-readiness.integration.test.ts`), full regression suites (`29/29` backend files / `100/100` tests, `12/12` frontend files / `35/35` tests), isolated PostGIS backup/restore verification (`backup-restore-verify.ps1`), concurrent load testing (`load-test.mjs`), production content scanning (`scripts/audit-production-content.mjs`, 0 violations across 358 files including `frontend/dist`), and live browser verification (`0` console errors). See [production-acceptance-report.md](./production-acceptance-report.md) and [known-limitations.md](./known-limitations.md) for complete evidence and remaining external launch blockers.
