# Phase 5 – Payment Reconciliation

## 1. Purpose

Webhooks and client callbacks can be delayed, dropped, or arrive out of order during network partitions, browser closes, or payment-gateway hiccups. Parqorbit therefore treats **active reconciliation against Razorpay's REST API** as a mandatory safety layer (`backend/src/modules/payments/reconciliation.service.ts`).

## 2. Reconciled Entities & Discrepancy Classes

`PaymentReconciliationService` reconciles four entity families:

1. **Stuck / Unsettled Payments (`PaymentRecord`):**
   - Queries `PaymentRecord` rows in `ORDER_CREATED`, `AUTHORIZED`, or `CAPTURE_PENDING` older than `PAYMENT_RECONCILE_STALE_MINUTES` (default `5` minutes).
   - Fetches authoritative status from Razorpay (`GET /v1/payments/:id` or `GET /v1/orders/:id/payments`).
   - Resolves `captured` → applies captured payment, confirms booking / settles obligation, posts earnings ledger entry, and logs `MATCHED` or `AUTO_RESOLVED`.
   - Resolves `failed` → marks payment `FAILED` and logs `AUTO_RESOLVED`.
   - Detects `captured` payment arriving after a reservation hold already expired → flags `CAPTURED_ON_EXPIRED_HOLD` (`REQUIRES_ADMIN_ACTION`) and alerts Admin instead of overbooking capacity.
   - Detects amount or currency mismatches against Parqorbit's server-computed `amountPaise` → flags `AMOUNT_MISMATCH` (`REQUIRES_ADMIN_ACTION`).

2. **Pending Refunds (`PaymentRefund`):**
   - Queries `PaymentRefund` rows in `PENDING` status and fetches `GET /v1/refunds/:id` (or payment refunds list).
   - Syncs `processed` → `PROCESSED` and `failed` → `FAILED`, updating parent `PaymentRecord.refundedAmountPaise` and `PaymentStatus` (`PARTIALLY_REFUNDED` / `REFUNDED`).

3. **Route Transfers (`OwnerSettlement` when `RAZORPAY_ROUTE_ENABLED=true`):**
   - Polls non-terminal Route transfers (`TRANSFER_CREATED`, `TRANSFER_ON_HOLD`, `PROCESSING`) via `GET /v1/transfers/:id` to synchronize settlement progress and reversals.

4. **Failed & Dead-Letter Webhooks (`PaymentWebhookEvent`):**
   - Exposes `FAILED` and `DEAD_LETTER` webhook events in the Admin Reconciliation console (`/admin/reconciliation`) with explicit admin retry (`POST /api/v1/admin/webhooks/:id/retry`).

## 3. Execution Modes

- **Scheduled Sweeper:** Started in `backend/src/server.ts` with `.unref()` on interval `PAYMENT_RECONCILE_INTERVAL_MS` (default `120000` ms / 2 minutes). Automatically no-ops when `PAYMENTS_ENABLED=false`.
- **Admin On-Demand Sweep:** `POST /api/v1/admin/reconciliation/run`.
- **Admin Single-Payment Reconcile:** `POST /api/v1/admin/payments/:id/reconcile`.
- **Admin Retry Discrepancy Record:** `POST /api/v1/admin/reconciliation/:id/retry`.

## 4. Audit Trail & Admin Alerts

Every reconciliation attempt writes a `PaymentReconciliationRecord` (`triggerSource`, `entityType`, `localStatus`, `gatewayStatus`, `discrepancyType`, `outcome`, `notes`, `resolvedAt`, `resolvedByUserId`) and an immutable `PaymentAuditLog` entry. When an unresolved mismatch (`AMOUNT_MISMATCH`, `CAPTURED_ON_EXPIRED_HOLD`, `MISSING_GATEWAY_RECORD`) occurs, Parqorbit sends an admin alert email (if `ADMIN_ALERT_EMAIL` is configured) and emits `reconciliation:discrepancy` to the `admin:payments` Socket.IO room.
