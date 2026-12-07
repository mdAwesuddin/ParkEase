# Phase 5 – Webhook Security & Durable Processing

## 1. Raw-Body Endpoint Registration
`POST /api/v1/payments/razorpay/webhook` is mounted in `backend/src/app.ts` **before** `express.json()` using `express.raw({ type: 'application/json', limit: '256kb' })`. This guarantees the exact unmodified raw request bytes are hashed during HMAC-SHA256 validation.

## 2. Signature Verification
- Header: `X-Razorpay-Signature`
- Secret: dedicated `RAZORPAY_WEBHOOK_SECRET` (strictly separate from `RAZORPAY_KEY_SECRET`).
- Algorithm: `HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)` verified via `crypto.timingSafeEqual`.
- Missing signature returns `400 WEBHOOK_SIGNATURE_INVALID`; invalid/tampered signature returns `401 WEBHOOK_SIGNATURE_INVALID`.

## 3. Deduplication & Durable Inbox
- Every verified delivery is persisted into `payment_webhook_events` with a PostgreSQL `@unique` constraint on `event_id` (`x-razorpay-event-id`).
- Duplicate deliveries return HTTP `200 { accepted: true, duplicate: true }` immediately without re-executing side effects.
- Payloads are sanitized before storage (`payload_sanitized_json`) to retain only financial IDs and statuses — never card numbers, bank credentials, or secrets.

## 4. Asynchronous Processing, Retries & Dead-Letter Recovery
1. After durable DB insertion, the endpoint responds `200 OK` within Razorpay's delivery timeout and schedules async execution.
2. Temporary errors (e.g. gateway fetch failure) mark the event `FAILED` with exponential backoff (`next_retry_at`) and are retried by the background worker (`WEBHOOK_WORKER_INTERVAL_MS`).
3. After `maxAttempts` (5), the event transitions to `DEAD_LETTER`, triggers an admin exception email (`ADMIN_PAYMENT_EXCEPTION`), and can be reprocessed via `POST /api/v1/admin/webhooks/:id/retry`.

## 5. Supported Events & Out-of-Order Protection
- **Payments:** `payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`
- **Refunds:** `refund.created`, `refund.processed`, `refund.failed`
- **Route Transfers / Settlements:** `transfer.processed`, `transfer.failed`, `transfer.reversed`, `transfer.settled`, `settlement.processed`
- **Unknown Events:** Safely recorded as `IGNORED`.
- **Non-Regression Guard:** A late `payment.failed` or `payment.authorized` event can **never** downgrade a `CAPTURED`, `PARTIALLY_REFUNDED`, or `REFUNDED` payment. Conversely, a `payment.captured` arriving after an earlier `payment.failed` cleanly recovers and finalizes the booking.
