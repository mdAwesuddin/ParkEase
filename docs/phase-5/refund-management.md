# Phase 5 – Refund Management

## 1. Supported Refund Scenarios (`backend/src/modules/payments/refund.service.ts`)
- Full and partial refunds against verified `CAPTURED` Razorpay payments.
- Automatic customer cancellation refunds when cancelled within the listing's `freeCancellationMinutes` window.
- Automatic full refunds for `UNFULFILLABLE_EXPIRED_HOLD` (payment captured after hold expiry when capacity is exhausted).
- Automatic partial refunds for `OVERPAYMENT_ADJUSTMENT` when final checkout charges are below collected upfront amounts.
- Authorized admin full or partial refunds via `POST /api/v1/admin/payments/:id/refund`.

## 2. Safeguards & Idempotency
1. **PostgreSQL Row Lock:** Locks `payment_records` (`FOR UPDATE`) before computing `remainingRefundablePaise = amountPaise - sum(PENDING + PROCESSED refunds)`.
2. **Captured-Only Rule:** Rejects refunds on uncaptured/failed payments (`409 PAYMENT_NOT_CAPTURED`).
3. **Bounds Check:** Rejects any amount exceeding `remainingRefundablePaise` (`400 REFUND_AMOUNT_EXCEEDED`).
4. **Razorpay Idempotency:** Sends `X-Refund-Idempotency` header on `POST /v1/payments/:id/refund` and persists a unique `idempotency_key` in `payment_refunds`.
5. **Verified Completion Only:** Refund records are persisted in `PENDING` state upon initiation and transition to `PROCESSED` or `FAILED` solely via `refund.processed` / `refund.failed` webhooks or Razorpay API reconciliation (`GET /v1/payments/:paymentId/refunds/:refundId`).

## 3. Route Transfer Reversal Pre-Check
Before calling Razorpay Refunds, `RefundService` checks whether an active, unreversed `OwnerSettlement` Route transfer exists:
- If Route is enabled, it calls `POST /v1/transfers/:transferId/reversals` first and records `razorpay_reversal_id`.
- If transfer reversal fails (e.g., insufficient linked-account balance), it records `transferStatus = REVERSAL_FAILED`, writes a `PaymentReconciliationRecord` (`EXCEPTION` / `TRANSFER_REVERSAL_FAILED`), sends an `ADMIN_PAYMENT_EXCEPTION` email, and blocks blind financial loss with `409 TRANSFER_REVERSAL_FAILED`.
