# Phase 5 – Payment Architecture (`Parqorbit`)

## 1. Overview
Phase 5 replaces the Phase 4 `DeferredPhase5PaymentProvider` placeholder with a real, server-authoritative **Razorpay Standard Checkout** payment integration, durable raw-body webhooks, full and partial refund orchestration, auditable integer-paise owner earnings ledgers, feature-flagged **Razorpay Route** marketplace settlements, and mandatory payment reconciliation.

```mermaid
flowchart LR
  C[Customer Browser<br/>Razorpay Standard Checkout] -->|1. Create Order| API[Parqorbit Backend<br/>Express + TypeScript]
  API -->|2. POST /v1/orders| RZ[Razorpay API]
  C -->|3. Pay UPI/Card/NB| RZ
  C -->|4. Order+Payment+Sig| API
  API -->|5. HMAC-SHA256 + GET /v1/payments/:id| RZ
  RZ -->|6. Raw-Body Webhook<br/>X-Razorpay-Signature| WH[Durable Webhook Inbox<br/>PaymentWebhookEvent]
  WH --> PROC[Async Worker + Retry / DLQ]
  API --> DB[(PostgreSQL + Prisma)]
  PROC --> DB
  REC[Reconciliation Sweeper] -->|Periodic/Manual Sync| RZ
  REC --> DB
  API -->|Post-Commit Events| SIO[Socket.IO + Nodemailer/Mailpit]
```

## 2. Core Architectural Modules (`backend/src/modules/payments/`)
- **Gateway Abstraction (`backend/src/modules/bookings/payment.provider.ts`):** `PaymentGatewayProvider` interface implemented by `RazorpayPaymentGatewayProvider` using official Razorpay REST API v1/v2, strict timeouts (`AbortSignal.timeout`), timing-safe HMAC-SHA256 verification, and `X-Refund-Idempotency` headers.
- **Payment Orchestration (`payment.service.ts`):** Authoritative INR integer-paise order creation (UPFRONT bookings and AFTER_PARKING/overtime obligations), Checkout signature verification, independent provider capture checks, atomic transactional booking confirmation, and expired-hold capacity revalidation / auto-refund safeguard.
- **Webhook Ingestion & Processing (`webhook.service.ts`):** Raw-body `express.raw()` route mounted *before* `express.json()`, dedicated `RAZORPAY_WEBHOOK_SECRET`, unique `x-razorpay-event-id` database deduplication, asynchronous processing with exponential backoff retry and `DEAD_LETTER` escalation.
- **Refund Engine (`refund.service.ts`):** Captured-only validation, PostgreSQL row-locked balance checks, cancellation policy evaluation, Route transfer reversal pre-check, and webhook/reconciliation-confirmed status transitions (`PENDING → PROCESSED / FAILED`).
- **Owner Earnings & Route (`earnings.service.ts`):** Configurable `PlatformCommissionConfig` (unset/0% by default; never invents a rate), `OwnerEarningsLedger`, `OwnerLinkedAccount`, and feature-flagged `OwnerSettlement` transfers (`RAZORPAY_ROUTE_ENABLED=false`).
- **Reconciliation (`reconciliation.service.ts`):** Scheduled and admin-triggered verification of stale pending payments, pending refunds, Route transfers, and failed/dead-letter webhooks.

## 3. Readiness Status Matrix
| Capability | Status |
| --- | --- |
| Backend & Frontend Payment Code | **Implemented** |
| Automated Unit, Integration & UI Tests | **Verified** (PostgreSQL + real HMAC-SHA256 + `FakeRazorpayProvider`) |
| Live Razorpay Test Mode Verification | **Pending Merchant Test Credentials** (`PAYMENTS_ENABLED=true`, `rzp_test_*`) |
| Razorpay Route Marketplace Transfers | **Implemented behind `RAZORPAY_ROUTE_ENABLED=false`; Blocked on Merchant Route Activation** |
| Production Deployment | **Pending Live Credentials, Dashboard Webhooks, & Live Reconciliation Sign-Off** |
