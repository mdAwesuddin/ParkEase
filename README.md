# Parqorbit – Parking Marketplace & Reservation Platform

**Parqorbit** (rebranded from ParkEase in Phase 4) is a full-stack parking marketplace connecting drivers searching for verified urban parking with property owners managing parking capacity, reservations, and gate operations.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Shadcn UI, Radix UI, Redux Toolkit, RTK Query, React Router, Leaflet + OpenStreetMap, `qrcode`, `html5-qrcode`, `socket.io-client`
- **Backend:** Node.js, Express.js, TypeScript, Socket.IO, Zod, JWT + Refresh Token Rotation, HttpOnly Cookies, CSRF Protection, Helmet, Rate Limiting, Multer, Nodemailer + Mailpit
- **Database:** PostgreSQL 16 + PostGIS 3.7 + Prisma ORM

## Implemented Phases

- **Phase 1:** Responsive marketplace landing page, design system, and authentication entry screens.
- **Phase 2:** Backend foundation, Email OTP authentication (Customer, Owner, and unlinked Admin portals), multi-role accounts, JWT + refresh token rotation, RBAC, and Docker Compose (PostgreSQL/PostGIS + Mailpit).
- **Phase 3:** Owner parking listing management (6-step wizard, coordinates + entrance pin, image uploads with magic-byte validation, vehicle capacities, pricing, structured amenities, overnight operating hours), PostGIS spatial discovery (`/search`, `/parking/:id`), and Admin listing moderation with approval history.
- **Phase 4:** Full **Parqorbit** rebranding, real-time availability engine with PostgreSQL `FOR UPDATE` row-level concurrency protection, centralized integer-paise INR pricing engine, owner payment policies (`UPFRONT`, `AFTER_PARKING`, `BOTH`), temporary reservation holds + automatic expiration sweeper, idempotent booking creation, single-use cryptographic QR entry passes, owner QR scanner / manual reference verification, check-in/check-out parking sessions with grace-period & overtime calculation, Customer/Owner/Admin booking dashboards, Parqorbit email notifications, and authenticated Socket.IO real-time updates.
- **Phase 5:** Real **Razorpay Standard Checkout** integration (`RazorpayPaymentGatewayProvider` against official Razorpay REST API v1/v2), server-side order creation for `UPFRONT`, `AFTER_PARKING`, `BOTH`, and overtime obligations, timing-safe HMAC-SHA256 Checkout & raw-body Webhook signature verification (`x-razorpay-event-id` DB deduplication + durable retry + `DEAD_LETTER` recovery), full and partial refunds (`X-Refund-Idempotency` + row-locked bounds), auditable integer-paise Owner Earnings Ledger with configurable platform commission (`0%` unset by default), feature-flagged **Razorpay Route** linked-account & transfer scaffolding (`RAZORPAY_ROUTE_ENABLED=false`), scheduled and admin-triggered Payment Reconciliation, Customer/Owner/Admin payment portals, and Parqorbit payment notifications.
- **Phase 6:** **Marketplace Trust & Operations** — unified responsive `AdminLayout` portal (`/admin/portal` consolidated operational analytics), complete Admin Owner Management & Verification Queue (`/admin/owners`, `/admin/owners/verification`, `/admin/owners/:ownerId`), private non-public document storage with magic-byte verification & deferred virus-scanner hook (`NoopDocumentScanner`), separate audited account suspension/reactivation preserving confirmed bookings, Admin Customer Management (`/admin/customers`), enhanced Phase 3 Listing Moderation (owner verification guard, request corrections, reinstate), completed-booking Verified Reviews & Ratings + Owner Responses (`/owner/reviews`) + Review Moderation (`/admin/reviews`), Unified Marketplace Abuse Reporting (`/admin/reports`), Customer & Owner Support Tickets (`/support`, `/owner/support`, `/admin/support` with strictly hidden internal admin notes), Booking Dispute Management (`/support/disputes`, `/admin/disputes` delegating authorized refunds strictly to Phase 5 `RefundService`), configurable advisory Operational Risk Monitoring (`/admin/risk-flags`), append-only redacted Administrative Audit Logging (`/admin/audit-logs`), and Parqorbit Email + Socket.IO operational notifications.
- **Phase 7:** **AI & Smart Parking** — vendor-neutral AI provider abstraction (`AIProviderRegistry` supporting Google Gemini, OpenAI, OpenAI-compatible endpoints, and safe `AI_ENABLED=false` deterministic fallback), natural-language parking search (`/search` -> `/api/v1/ai/search` backed by authoritative PostGIS, live availability & integer-paise INR pricing), deterministic explainable Parking Recommendation Engine with opt-in privacy-controlled personalization & preference clearing (`/api/v1/ai/recommendations`, `/api/v1/ai/preferences`), grounded Parqorbit AI Parking Assistant (`/parking-assistant`) and AI Customer Support Assistant (`/support`, `/owner/support`) with strict booking ownership enforcement, prompt-injection guardrails, and explicit Phase 6 Support Ticket escalation, fact-checked AI Listing Writing Assistant in the Owner Listing Wizard, Owner Business Insights + cold-start-safe chronological Demand Forecasting + advisory Smart Pricing Recommendations with immutable `ListingPricingHistory` (`/owner/insights`), and Admin Aggregated Non-PII Operational Insights, CSV export, Two-Layer Anomaly Detection Scan, and AI Usage/Cost/Quota Governance (`/admin/ai-insights`).
- **Phase 8:** **Growth & Monetization** — authoritative backend Coupon & Promotional Offer system (`/offers`, `BookingWidget` checkout integration, PostgreSQL `FOR UPDATE` concurrency-safe limits, `RESTORE_ON_CANCEL` restoration policy), configurable Customer Referral & Rewards Program (code/link sharing, genuine new-customer OTP attribution, self-referral/velocity fraud blocking, qualifying completed+paid booking rewards), configurable non-cash Customer Loyalty Points Ledger (dynamic tiers, server-side redemption calculation, cancel restore, refund reversal, expiry sweeper), Owner Subscription Plans & Razorpay Recurring Billing abstraction (`/owner/subscription`, `/plans`, `/billing`, `/history`, `POST /api/v1/payments/razorpay/subscription-webhook` with raw-body HMAC + event deduplication, backend `maxActiveListings`/promotions/featured entitlement enforcement, non-destructive expiry), Scoped Platform Commission Overrides extending Phase 5 `PlatformCommissionConfig` (Listing -> Owner -> Plan -> Global -> 0% unset default), Featured Listings & Sponsored Visibility with transparent `Sponsored`/`Featured` search disclosure & suspension exclusion (`/owner/promotions`, `/admin/promotions`), Owner Promotional Campaigns with atomic budget caps, Admin Growth Campaigns with opt-out-respecting notifications (`/admin/campaigns`), Backend-Aggregated Growth Analytics & BI with Phase 5 captured-only refund-adjusted revenue & CSV export (`/admin/growth`, `/admin/monetization`), and SEO & Customer Acquisition (`SeoHead`, Open Graph/Twitter metadata, `robots.txt`, dynamic `/api/v1/seo/sitemap.xml`, and real-data-only `/parking-in/:citySlug` city landing pages).

## Quick Start

```bash
# 1. Start PostgreSQL + PostGIS and Mailpit
docker compose up -d

# 2. Backend setup, migrations & seed
cd backend
cp .env.example .env
# Optional: configure Razorpay Test Mode keys (PAYMENTS_ENABLED=true, RAZORPAY_MODE=test,
# RAZORPAY_KEY_ID=rzp_test_..., RAZORPAY_KEY_SECRET=..., RAZORPAY_WEBHOOK_SECRET=...)
# By default PAYMENTS_ENABLED=false so checkout fails closed safely without live credentials.
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
npm run build && npm start

# 3. Frontend dev server
cd ../frontend
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000/api/v1/health`
- Mailpit Email Testing UI: `http://localhost:8025`

## Documentation

- `docs/phase-2/` — Authentication, security, and local setup architecture
- `docs/phase-3/` — Parking listings, PostGIS discovery, and moderation
- `docs/phase-4/` — Complete Phase 4 booking engine, availability/concurrency, pricing engine, payment policies, holds, QR access, parking sessions, API specification, security, testing, and known limitations
- `docs/phase-5/` — Complete Phase 5 Razorpay Standard Checkout integration, signature verification, webhook security, payment lifecycle, refunds, owner earnings, Razorpay Route feature flag, reconciliation, database design, API specification, security, testing, Dashboard configuration, deployment checklist, and known limitations
- `docs/phase-6/` — Complete Phase 6 Marketplace Trust & Operations architecture, admin portal, owner verification & private documents, owner/customer account management, listing moderation, verified reviews & moderation, reporting & abuse, support tickets, booking disputes, advisory operational risk monitoring, audit logging, notifications, database design, API specification, security & privacy, testing strategy, environment setup, and known limitations
- `docs/phase-7/` — Complete Phase 7 AI & Smart Parking architecture, provider abstraction, configuration, natural-language parking search, recommendation engine, personalization & privacy, parking & customer support assistants, listing content assistant, owner analytics, demand forecasting, smart pricing recommendations, admin operational insights, two-layer anomaly detection, usage & cost controls, security & guardrails, database design, API specification, testing strategy, environment setup, and known limitations
- `docs/phase-8/` — Complete Phase 8 Growth & Monetization architecture, monetization strategy, coupon management, referral program, loyalty program, owner subscription plans, Razorpay recurring subscriptions, scoped commission management, featured listings, owner promotional campaigns, customer retention & notifications, growth analytics & BI, SEO & customer acquisition, admin campaign management, database design, API specification, security & fraud prevention, testing strategy, environment setup, and known limitations
