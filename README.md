# Parqorbit – Parking Marketplace & Reservation Platform

**Parqorbit** (rebranded from ParkEase in Phase 4) is a full-stack parking marketplace connecting drivers searching for verified urban parking with property owners managing parking capacity, reservations, and gate operations.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Shadcn UI, Radix UI, Redux Toolkit, RTK Query, React Router, Leaflet + OpenStreetMap, `qrcode`, `html5-qrcode`, `socket.io-client`
- **Backend:** Node.js, Express.js, TypeScript, Socket.IO (`@socket.io/redis-adapter`), Redis (`ioredis`), AWS S3 SDK, Zod, JWT + Refresh Token Rotation, HttpOnly Cookies, CSRF Protection, Helmet, Distributed Rate Limiting, Multer, Nodemailer + Mailpit
- **Database & Infrastructure:** PostgreSQL 16 + PostGIS 3.7 + Prisma ORM, Redis 7, Docker Multi-Stage Builds, Nginx SPA, AWS Terraform IaC (`infra/terraform/`), GitHub Actions CI/CD (`.github/workflows/`)

## Implemented Phases

- **Phase 1:** Responsive marketplace landing page, design system, and authentication entry screens.
- **Phase 2:** Backend foundation, Email OTP authentication (Customer, Owner, and unlinked Admin portals), multi-role accounts, JWT + refresh token rotation, RBAC, and Docker Compose (PostgreSQL/PostGIS + Mailpit).
- **Phase 3:** Owner parking listing management (6-step wizard, coordinates + entrance pin, image uploads with magic-byte validation, vehicle capacities, pricing, structured amenities, overnight operating hours), PostGIS spatial discovery (`/search`, `/parking/:id`), and Admin listing moderation with approval history.
- **Phase 4:** Full **Parqorbit** rebranding, real-time availability engine with PostgreSQL `FOR UPDATE` row-level concurrency protection, centralized integer-paise INR pricing engine, owner payment policies (`UPFRONT`, `AFTER_PARKING`, `BOTH`), temporary reservation holds + automatic expiration sweeper, idempotent booking creation, single-use cryptographic QR entry passes, owner QR scanner / manual reference verification, check-in/check-out parking sessions with grace-period & overtime calculation, Customer/Owner/Admin booking dashboards, Parqorbit email notifications, and authenticated Socket.IO real-time updates.
- **Phase 5:** Real **Razorpay Standard Checkout** integration (`RazorpayPaymentGatewayProvider` against official Razorpay REST API v1/v2), server-side order creation for `UPFRONT`, `AFTER_PARKING`, `BOTH`, and overtime obligations, timing-safe HMAC-SHA256 Checkout & raw-body Webhook signature verification (`x-razorpay-event-id` DB deduplication + durable retry + `DEAD_LETTER` recovery), full and partial refunds (`X-Refund-Idempotency` + row-locked bounds), auditable integer-paise Owner Earnings Ledger with configurable platform commission (`0%` unset by default), feature-flagged **Razorpay Route** linked-account & transfer scaffolding (`RAZORPAY_ROUTE_ENABLED=false`), scheduled and admin-triggered Payment Reconciliation, Customer/Owner/Admin payment portals, and Parqorbit payment notifications.
- **Phase 6:** **Marketplace Trust & Operations** — unified responsive `AdminLayout` portal (`/admin/portal` consolidated operational analytics), complete Admin Owner Management & Verification Queue (`/admin/owners`, `/admin/owners/verification`, `/admin/owners/:ownerId`), private non-public document storage with magic-byte verification & deferred virus-scanner hook (`NoopDocumentScanner`), separate audited account suspension/reactivation preserving confirmed bookings, Admin Customer Management (`/admin/customers`), enhanced Phase 3 Listing Moderation (owner verification guard, request corrections, reinstate), completed-booking Verified Reviews & Ratings + Owner Responses (`/owner/reviews`) + Review Moderation (`/admin/reviews`), Unified Marketplace Abuse Reporting (`/admin/reports`), Customer & Owner Support Tickets (`/support`, `/owner/support`, `/admin/support` with strictly hidden internal admin notes), Booking Dispute Management (`/support/disputes`, `/admin/disputes` delegating authorized refunds strictly to Phase 5 `RefundService`), configurable advisory Operational Risk Monitoring (`/admin/risk-flags`), append-only redacted Administrative Audit Logging (`/admin/audit-logs`), and Parqorbit Email + Socket.IO operational notifications.
- **Phase 7:** **AI & Smart Parking** — vendor-neutral AI provider abstraction (`AIProviderRegistry` supporting Google Gemini, OpenAI, OpenAI-compatible endpoints, and safe `AI_ENABLED=false` deterministic fallback), natural-language parking search (`/search` -> `/api/v1/ai/search` backed by authoritative PostGIS, live availability & integer-paise INR pricing), deterministic explainable Parking Recommendation Engine with opt-in privacy-controlled personalization & preference clearing (`/api/v1/ai/recommendations`, `/api/v1/ai/preferences`), grounded Parqorbit AI Parking Assistant (`/parking-assistant`) and AI Customer Support Assistant (`/support`, `/owner/support`) with strict booking ownership enforcement, prompt-injection guardrails, and explicit Phase 6 Support Ticket escalation, fact-checked AI Listing Writing Assistant in the Owner Listing Wizard, Owner Business Insights + cold-start-safe chronological Demand Forecasting + advisory Smart Pricing Recommendations with immutable `ListingPricingHistory` (`/owner/insights`), and Admin Aggregated Non-PII Operational Insights, CSV export, Two-Layer Anomaly Detection Scan, and AI Usage/Cost/Quota Governance (`/admin/ai-insights`).
- **Phase 8:** **Growth & Monetization** — authoritative backend Coupon & Promotional Offer system (`/offers`, `BookingWidget` checkout integration, PostgreSQL `FOR UPDATE` concurrency-safe limits, `RESTORE_ON_CANCEL` restoration policy), configurable Customer Referral & Rewards Program (code/link sharing, genuine new-customer OTP attribution, self-referral/velocity fraud blocking, qualifying completed+paid booking rewards), configurable non-cash Customer Loyalty Points Ledger (dynamic tiers, server-side redemption calculation, cancel restore, refund reversal, expiry sweeper), Owner Subscription Plans & Razorpay Recurring Billing abstraction (`/owner/subscription`, `/plans`, `/billing`, `/history`, `POST /api/v1/payments/razorpay/subscription-webhook` with raw-body HMAC + event deduplication, backend `maxActiveListings`/promotions/featured entitlement enforcement, non-destructive expiry), Scoped Platform Commission Overrides extending Phase 5 `PlatformCommissionConfig` (Listing -> Owner -> Plan -> Global -> 0% unset default), Featured Listings & Sponsored Visibility with transparent `Sponsored`/`Featured` search disclosure & suspension exclusion (`/owner/promotions`, `/admin/promotions`), Owner Promotional Campaigns with atomic budget caps, Admin Growth Campaigns with opt-out-respecting notifications (`/admin/campaigns`), Backend-Aggregated Growth Analytics & BI with Phase 5 captured-only refund-adjusted revenue & CSV export (`/admin/growth`, `/admin/monetization`), and SEO & Customer Acquisition (`SeoHead`, Open Graph/Twitter metadata, `robots.txt`, dynamic `/api/v1/seo/sitemap.xml`, and real-data-only `/parking-in/:citySlug` city landing pages).
- **Phase 10:** **Production Readiness, Deployment & Content Cleanup** — strict fail-closed `NODE_ENV=production` environment validation (`backend/src/config/env.ts`), four-tier environment templates (`local`, `test`, `staging`, `production`), Redis integration (`RedisService`, `ResilientRedisRateLimitStore` with outage fail-back, `@socket.io/redis-adapter`, `DistributedJobRunner` with Redis locking and graceful draining), live DB `accountStatus` Socket.IO enforcement + forced disconnect on suspension, S3 public/private storage providers (`S3MediaStorageProvider`, `S3PrivateDocumentStorageProvider`, presigned URLs, and non-destructive `migrate-local-storage-to-s3.ts`), `/health`, `/health/live`, `/health/ready` probes & bounded graceful shutdown, recursive secret redaction & `X-Request-Id` correlation, sandboxed CSP on inline PDFs, multi-stage non-root Dockerfiles & `docker-compose.prod.yml`, AWS Terraform IaC (`infra/terraform/`), GitHub Actions CI/CD (`.github/workflows/ci.yml`, `deploy-staging.yml`, `deploy-production.yml`), verified PostgreSQL/PostGIS backup & restore drill (`backend/scripts/backup-restore-verify.ps1`), concurrent load test (`backend/scripts/load-test.mjs`), and complete application-wide production content cleanup enforced by `scripts/audit-production-content.mjs`. *(Phase 9 Smart Infrastructure & IoT and Phase 11 Mobile Applications remain deferred.)*

## Quick Start (Local Development — Zero Cloud Dependency)

```bash
# 1. Start PostgreSQL + PostGIS, Redis 7, and Mailpit
docker compose up -d

# 2. Backend setup, migrations & seed
cd backend
cp .env.example .env
# Optional: set REDIS_ENABLED=true with REDIS_URL=redis://:parqorbit_dev_redis@127.0.0.1:6379
# By default PAYMENTS_ENABLED=false and AI_ENABLED=false so core marketplace flows work safely locally.
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev

# 3. Frontend dev server
cd ../frontend
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend Health / Readiness: `http://localhost:4000/health/live`, `http://localhost:4000/health/ready`, `http://localhost:4000/api/v1/health`
- Mailpit Email Testing UI (local dev only): `http://localhost:8025`

## Production Deployment & Verification Workflow

> **Important:** AWS cloud infrastructure (`infra/terraform/`) and live Razorpay / SES credentials require explicit account authorization and are **not** provisioned automatically.

```bash
# 1. Run full local regression, content audit & backup/restore drill
cd backend && npx prisma validate && npm run lint && npm run typecheck && npm run build
npx vitest run --fileParallelism=false --testTimeout=30000
cd ../frontend && npm run lint && npm run typecheck && npm run build && npx vitest run --testTimeout=15000
cd .. && node scripts/audit-production-content.mjs

# 2. PostgreSQL/PostGIS isolated backup & restore verification drill (Windows PowerShell)
powershell -ExecutionPolicy Bypass -File backend/scripts/backup-restore-verify.ps1

# 3. Realistic concurrent load test against running API
node backend/scripts/load-test.mjs --base-url http://127.0.0.1:4000 --concurrency 12 --requests 120

# 4. Provision AWS staging/production (after configuring state backend, domains, ACM & Secrets Manager)
cd infra/terraform
terraform init && terraform fmt -check && terraform validate
terraform plan -var-file=environments/staging.tfvars -out=staging.tfplan
```

See `docs/phase-10/deployment-runbook.md` and `docs/phase-10/rollback-runbook.md` for controlled CI/CD promotion, one-off ECS Prisma migrations, and rollback steps.

## Documentation

- `docs/phase-2/` — Authentication, security, and local setup architecture
- `docs/phase-3/` — Parking listings, PostGIS discovery, and moderation
- `docs/phase-4/` — Complete Phase 4 booking engine, availability/concurrency, pricing engine, payment policies, holds, QR access, parking sessions, API specification, security, testing, and known limitations
- `docs/phase-5/` — Complete Phase 5 Razorpay Standard Checkout integration, signature verification, webhook security, payment lifecycle, refunds, owner earnings, Razorpay Route feature flag, reconciliation, database design, API specification, security, testing, Dashboard configuration, deployment checklist, and known limitations
- `docs/phase-6/` — Complete Phase 6 Marketplace Trust & Operations architecture, admin portal, owner verification & private documents, owner/customer account management, listing moderation, verified reviews & moderation, reporting & abuse, support tickets, booking disputes, advisory operational risk monitoring, audit logging, notifications, database design, API specification, security & privacy, testing strategy, environment setup, and known limitations
- `docs/phase-7/` — Complete Phase 7 AI & Smart Parking architecture, provider abstraction, configuration, natural-language parking search, recommendation engine, personalization & privacy, parking & customer support assistants, listing content assistant, owner analytics, demand forecasting, smart pricing recommendations, admin operational insights, two-layer anomaly detection, usage & cost controls, security & guardrails, database design, API specification, testing strategy, environment setup, and known limitations
- `docs/phase-8/` — Complete Phase 8 Growth & Monetization architecture, monetization strategy, coupon management, referral program, loyalty program, owner subscription plans, Razorpay recurring subscriptions, scoped commission management, featured listings, owner promotional campaigns, customer retention & notifications, growth analytics & BI, SEO & customer acquisition, admin campaign management, database design, API specification, security & fraud prevention, testing strategy, environment setup, and known limitations
- `docs/phase-10/` — Complete Phase 10 Production Readiness & Deployment documentation (25 documents): production-readiness audit, content & UI audit, AWS infrastructure architecture, environment strategy, Docker deployment, PostgreSQL/PostGIS production setup, Redis & background workers, Socket.IO scaling, cloud storage setup, security hardening, Razorpay production readiness, email provider setup, domain & HTTPS, CI/CD pipeline, monitoring & alerting, logging & observability, backup & disaster recovery, performance testing, privacy & compliance checklist, deployment runbook, rollback runbook, incident response, operational handbook, production acceptance report, and known limitations
