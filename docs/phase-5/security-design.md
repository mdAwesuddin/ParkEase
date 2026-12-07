# Phase 5 – Security Design

## 1. Secret Management & Mode Isolation

- `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are strictly backend-only environment variables (`backend/src/config/env.ts`).
- `GET /api/v1/payments/config` exposes only non-secret public fields (`paymentsEnabled`, `mode`, `razorpayKeyId`, `currency`, `routeEnabled`).
- Startup validation enforces `rzp_test_` prefix when `RAZORPAY_MODE=test` and `rzp_live_` prefix when `RAZORPAY_MODE=live`, preventing accidental live/test key cross-wiring.
- When `PAYMENTS_ENABLED=false` (the safe default when merchant credentials are absent), all payment initiation endpoints fail closed with `503 PAYMENTS_DISABLED` — no fake or simulated payments are ever accepted.

## 2. Server-Side Amount Authority

- Clients **never** submit payment amounts when creating Razorpay Orders (`POST /api/v1/bookings/:bookingId/payment/razorpay/order` and `POST /api/v1/payment-obligations/:id/razorpay/order`).
- Order amounts are always computed from persisted integer-paise server records (`Booking.totalAmountPaise` or `PaymentObligation.amountDuePaise`).
- Upon verification and webhook processing, Parqorbit validates that Razorpay's reported `amount` and `currency` (`INR`) match the local `PaymentRecord` before confirming any booking or obligation.

## 3. Cryptographic Signature Verification

- **Checkout Callback (`POST /api/v1/payments/razorpay/verify`):** Computes `HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)` and compares with `crypto.timingSafeEqual`. After signature verification, the backend independently fetches the payment from Razorpay (`GET /v1/payments/:id`) to verify `status === "captured"` (or captures if manual capture is configured) before marking the booking `CONFIRMED`.
- **Webhooks (`POST /api/v1/payments/razorpay/webhook`):** Mounted **before** `express.json()` using `express.raw({ type: 'application/json', limit: '256kb' })`. Computes `HMAC-SHA256(rawBodyBuffer, RAZORPAY_WEBHOOK_SECRET)` and compares with `crypto.timingSafeEqual`. Uses the dedicated `RAZORPAY_WEBHOOK_SECRET`, never `RAZORPAY_KEY_SECRET`. Invalid signatures return `401 INVALID_WEBHOOK_SIGNATURE` and are logged as security audit events.

## 4. Concurrency, Idempotency & Replay Protection

- **Order Reuse:** Repeated order creation for the same active reservation hold or open obligation reuses the active `ORDER_CREATED` Razorpay order instead of creating duplicate orders.
- **Webhook Deduplication:** `UNIQUE (provider, provider_event_id)` on `payment_webhook_events` guarantees at-most-once side effects per `x-razorpay-event-id`.
- **Refund Idempotency & Bounds Locking:** `RefundService` acquires a PostgreSQL `FOR UPDATE` row lock on `payment_records`, enforces `requestedAmountPaise <= (amountPaise - alreadyRefundedOrPendingPaise)`, requires a unique `idempotencyKey`, and forwards `X-Refund-Idempotency` to Razorpay.
- **Monotonic State Guards:** Out-of-order webhooks (e.g., `payment.authorized` arriving after `payment.captured`, or `payment.failed` arriving after `payment.captured`) cannot downgrade a captured or refunded payment.

## 5. Authorization, Rate Limiting & Data Minimization

- **RBAC & Ownership:** Customer endpoints enforce `payment.customerId === req.auth.userId`; Owner finance endpoints enforce `ownerId === req.auth.userId`; Admin endpoints require `Role.ADMIN` and are never linked from public UI routes.
- **CSRF Protection:** All browser-authenticated mutating payment, refund, onboarding, and admin routes require the existing double-submit `X-CSRF-Token` middleware.
- **Payment Rate Limiting:** `createPaymentRateLimiter` throttles order creation, verification, and refund endpoints (`RATE_LIMIT_PAYMENT_MAX`, default `60` requests per window).
- **Audience-Scoped Serialization:** `serializePaymentRecord()` strips raw gateway payloads and internal audit data from Customer and Owner responses, exposing raw gateway diagnostics only to `ADMIN`.
- **PCI-DSS Scope Reduction:** Parqorbit never collects, logs, or stores card PANs, CVVs, UPI PINs, or netbanking credentials; all instrument entry occurs inside Razorpay Standard Checkout.
