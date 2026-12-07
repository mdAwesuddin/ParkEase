# Phase 5 – API Specification

All JSON endpoints live under `/api/v1` and return the standard envelope `{ "success": true, "data": ... }` on success or `{ "success": false, "error": { "code", "message", "details?" } }` on failure. Authenticated mutating requests require valid HttpOnly auth cookies and the `X-CSRF-Token` header (except the Razorpay webhook endpoint, which uses raw-body HMAC-SHA256 authentication).

## 1. Public Configuration & Razorpay Webhook

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/payments/config` | Public | Returns non-secret checkout configuration (`paymentsEnabled`, `mode`, `razorpayKeyId`, `currency`, `routeEnabled`). Never exposes secrets. |
| `POST` | `/api/v1/payments/razorpay/webhook` | `x-razorpay-signature` HMAC-SHA256 | Mounted **before** `express.json()` with `express.raw({ type: 'application/json', limit: '256kb' })`. Verifies raw bytes with `RAZORPAY_WEBHOOK_SECRET`, deduplicates on `x-razorpay-event-id`, persists to `payment_webhook_events`, and returns HTTP `200` quickly. |

## 2. Customer Payment, Obligation & Refund Endpoints

| Method | Path | Role(s) | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/bookings/:bookingId/payment/razorpay/order` | `CUSTOMER` | Creates (or safely reuses) a Razorpay Order for an `UPFRONT` / `BOTH` booking using server-computed `totalAmountPaise`. Rate-limited. |
| `GET` | `/api/v1/bookings/:bookingId/payments` | `CUSTOMER`, `OWNER`, `ADMIN` | Lists payment records for a booking with audience-scoped serialization (customer/owner/admin). |
| `POST` | `/api/v1/payments/razorpay/verify` | `CUSTOMER` | Verifies Checkout HMAC-SHA256 signature (`razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`) and confirms authoritative capture state with Razorpay before transitioning booking/obligation state. |
| `GET` | `/api/v1/payments` | `CUSTOMER` | Paginated customer payment history with status/date filters. |
| `GET` | `/api/v1/payments/:id` | `CUSTOMER` | Customer payment detail and itemized receipt data (ownership enforced). |
| `POST` | `/api/v1/payments/:id/refunds` | `CUSTOMER`, `ADMIN` | Initiates a full or partial refund with `idempotencyKey` (`X-Refund-Idempotency`), row-locked refundable bounds check, and policy enforcement. |
| `GET` | `/api/v1/payment-obligations` | `CUSTOMER` | Lists `AFTER_PARKING` and overtime payment obligations. |
| `GET` | `/api/v1/payment-obligations/:id` | `CUSTOMER` | Fetches a single customer obligation (ownership enforced). |
| `POST` | `/api/v1/payment-obligations/:id/razorpay/order` | `CUSTOMER` | Creates (or reuses) a Razorpay Order for an unpaid obligation using server-calculated `amountDuePaise`. |
| `GET` | `/api/v1/refunds` | `CUSTOMER`, `ADMIN` | Lists refunds (scoped to own payments for customers, global for admins). |
| `GET` | `/api/v1/refunds/:id` | `CUSTOMER`, `ADMIN` | Fetches a single refund record with ownership / role enforcement. |

## 3. Owner Earnings, Settlements & Route Endpoints

| Method | Path | Role(s) | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/owners/earnings` | `OWNER` | Returns owner earnings KPIs, active commission configuration (0% if unset), Route linked-account status, and paginated `owner_earnings_ledger` entries. |
| `GET` | `/api/v1/owners/settlements` | `OWNER` | Lists owner settlement / Route transfer records and linked-account metadata. |
| `GET` | `/api/v1/owners/settlements/:id` | `OWNER` | Fetches a single owner settlement record (ownership enforced). |
| `POST` | `/api/v1/owners/route/linked-account` | `OWNER` | Initiates Razorpay Route linked-account onboarding (returns `409 ROUTE_NOT_ENABLED` unless `RAZORPAY_ROUTE_ENABLED=true`). |
| `POST` | `/api/v1/owners/route/linked-account/sync` | `OWNER` | Syncs linked-account activation/KYC status from Razorpay Route APIs. |

## 4. Admin Payment, Refund, Settlement, Reconciliation & Commission Endpoints

| Method | Path | Role(s) | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/overview` | `ADMIN` | Extended with Phase 5 KPIs (captured payments count/volume, pending refunds, open reconciliation discrepancies, failed/dead-letter webhooks). |
| `GET` | `/api/v1/admin/payments` | `ADMIN` | Paginated global payment explorer with status, mode, date, and search filters. |
| `GET` | `/api/v1/admin/payments/:id` | `ADMIN` | Full payment detail including refunds, ledger entry, webhook events, reconciliation records, and audit logs. |
| `POST` | `/api/v1/admin/payments/:id/refund` | `ADMIN` | Admin-initiated full or partial refund with mandatory reason and idempotency key. |
| `POST` | `/api/v1/admin/payments/:id/reconcile` | `ADMIN` | Forces immediate Razorpay API reconciliation for a single payment record. |
| `GET` | `/api/v1/admin/refunds` | `ADMIN` | Paginated global refund monitor. |
| `GET` | `/api/v1/admin/settlements` | `ADMIN` | Lists owner settlements and eligible earnings ledger entries ready for settlement/Route transfer. |
| `POST` | `/api/v1/admin/settlements/:earningsLedgerId/transfer` | `ADMIN` | Initiates a Razorpay Route transfer for an eligible ledger entry (blocked unless `RAZORPAY_ROUTE_ENABLED=true` and owner linked account is `ACTIVATED`). |
| `GET` | `/api/v1/admin/reconciliation` | `ADMIN` | Lists reconciliation records and failed/dead-letter webhook events. |
| `POST` | `/api/v1/admin/reconciliation/run` | `ADMIN` | Triggers an immediate reconciliation sweep across stuck payments, pending refunds, and active transfers. |
| `POST` | `/api/v1/admin/reconciliation/:id/retry` | `ADMIN` | Retries reconciliation for a specific discrepancy record. |
| `POST` | `/api/v1/admin/webhooks/:id/retry` | `ADMIN` | Re-queues and processes a `FAILED` or `DEAD_LETTER` webhook event. |
| `GET` | `/api/v1/admin/commissions` | `ADMIN` | Lists platform commission configurations. |
| `POST` | `/api/v1/admin/commissions` | `ADMIN` | Creates and activates a new platform commission configuration (`rateBps`, `flatFeePaise`, notes). |
