# Phase 5 – Known Limitations & Remaining Merchant Setup

This document transparently distinguishes what is implemented and verified locally versus what remains dependent on live merchant Razorpay credentials, Route approval, or post-Phase 5 enhancements.

## 1. Live Razorpay Test Mode Not Executed in Local Devbox

- **Why:** No merchant Razorpay Test Mode API keys (`rzp_test_*`), webhook secret, or outbound internet access to `api.razorpay.com` / `checkout.razorpay.com` were available in the development environment (`PAYMENTS_ENABLED=false` by default in local `.env`).
- **What IS Verified:** Real `HMAC-SHA256` (`crypto.timingSafeEqual`) Checkout and raw-body Webhook signature logic, Razorpay REST API v1/v2 request/response mapping in `RazorpayPaymentGatewayProvider`, PostgreSQL row-locked concurrency/refund/earnings/reconciliation transactions, RBAC/CSRF/rate-limiting, and all Customer/Owner/Admin portals via automated tests (`FakeRazorpayProvider` + real PostgreSQL) and live browser checks.
- **Required Before Go-Live:** Execute Stage A of `docs/phase-5/deployment-checklist.md` using real `rzp_test_*` keys and a Razorpay Dashboard webhook pointing to your staging/tunneled backend.

## 2. Direct Official Razorpay REST API v1/v2 Client Instead of `razorpay` npm Package

- **Why:** Outbound access to `registry.npmjs.org` was unavailable in the sandboxed environment when adding dependencies.
- **Implementation:** `backend/src/modules/bookings/payment.provider.ts` implements `RazorpayPaymentGatewayProvider` directly against official Razorpay REST API v1/v2 endpoints over HTTPS Basic Auth using Node 22 native `fetch`, `AbortSignal.timeout`, `node:crypto`, and native `X-Refund-Idempotency` headers.
- **Trade-off:** Zero extra npm supply-chain dependencies and full control over `X-Refund-Idempotency` and timeouts; should be smoke-tested against real `api.razorpay.com` in Test Mode to verify live response envelopes for every endpoint (especially Route v2 linked accounts).

## 3. Razorpay Route Feature Flagged Off by Default

- `RAZORPAY_ROUTE_ENABLED=false` by default because Razorpay Route requires merchant KYC approval and account activation.
- Linked-account onboarding and Route transfer execution endpoints return `409 ROUTE_NOT_ENABLED` until explicitly enabled after merchant activation.
- Owner earnings ledger accounting works fully independent of Route activation.

## 4. Platform Commission Intentionally Unset (`0%`) by Default

- Parqorbit does **not** hardcode or invent a platform commission percentage.
- Until an Admin explicitly creates an active `PlatformCommissionConfig` via `POST /api/v1/admin/commissions` (or the Admin Settlements screen), commission calculates as `0%` (`0` paise) and the UI transparently displays that platform commission is unset.

## 5. Multi-Instance Worker Coordination

- The reservation hold expiration sweeper, webhook retry worker, and payment reconciliation sweeper currently run in-process inside `backend/src/server.ts`.
- All DB state transitions are idempotent and row-locked (`FOR UPDATE`), so concurrent runs will not corrupt balances, but horizontal scaling beyond 1 backend instance should ideally move periodic sweepers to a dedicated worker process or PostgreSQL advisory-locked scheduler.

## 6. Explicitly Out of Scope (Per Phase 5 Specification)

- Non-INR / multi-currency payments (INR integer paise only).
- Recurring subscriptions / autopay mandates.
- Stored wallet balances or Buy-Now-Pay-Later (BNPL).
- RazorpayX Payouts (bank/IMPS payouts outside Razorpay Route).
- Alternative payment gateways (Stripe, Cashfree, PhonePe, etc.).
- Printable PDF invoice generation (receipts are rendered cleanly as web receipts with print support in `/payments`).
