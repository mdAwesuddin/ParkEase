# Phase 5 – Database Design

## 1. Additive Migration Strategy

All Phase 5 database changes are strictly additive and preserve every Phase 2–4 table, index, and PostGIS GiST spatial index (`parking_listings_location_gist_idx`, `parking_listings_entrance_location_gist_idx`).

Because PostgreSQL forbids adding a new enum value and using it in a column `DEFAULT` within the same transaction (`SQLSTATE 55P04`), Phase 5 uses two sequential migrations:

1. `backend/prisma/migrations/20261207100000_phase5_payment_enums/migration.sql` — adds new enum values (`RAZORPAY` on `PaymentProviderType`; `ORDER_CREATED`, `AUTHORIZED`, `CAPTURE_PENDING`, `CAPTURED`, `PARTIALLY_REFUNDED`, `REFUNDED`, `DISPUTED` on `PaymentStatus`) and creates the 11 new Phase 5 enums.
2. `backend/prisma/migrations/20261207100100_phase5_razorpay_payments/migration.sql` — alters `payment_records`, creates the 8 new Phase 5 tables, adds unique/lookup indexes, foreign keys, and PostgreSQL financial `CHECK` constraints.

## 2. Monetary Representation & Database Constraints

- Every monetary column is stored as **integer INR paise (`INT`)** — never floating-point.
- PostgreSQL `CHECK` constraints enforce:
  - `payment_records.amount_paise >= 0`, `refunded_amount_paise >= 0`, `refunded_amount_paise <= amount_paise`
  - `payment_refunds.amount_paise > 0`
  - `platform_commission_configs.rate_bps >= 0 AND rate_bps <= 10000`, `flat_fee_paise >= 0`
  - `owner_earnings_ledger.gross_amount_paise >= 0`, `refunded_amount_paise >= 0`, `commission_amount_paise >= 0`, `net_owner_amount_paise >= 0`
  - `owner_settlements.amount_paise > 0`

## 3. Extended Table: `payment_records`

Added Razorpay gateway, verification, fee, and reconciliation columns:

- Gateway identifiers: `razorpay_order_id` (`UNIQUE`), `razorpay_payment_id` (`UNIQUE`), `razorpay_receipt`, `gateway_signature_verified`, `verified_at`
- Payment metadata: `payment_method`, `method_details` (`JSONB`), `gateway_fee_paise`, `gateway_tax_paise`, `captured_at`, `failed_at`, `failure_code`, `failure_reason`
- Refund & reconciliation tracking: `refunded_amount_paise`, `last_reconciled_at`, `reconciliation_status`
- Linkage: optional `payment_obligation_id` FK to `payment_obligations` for `AFTER_PARKING` and overtime settlements.

## 4. New Tables

| Table | Prisma Model | Responsibility |
| --- | --- | --- |
| `payment_webhook_events` | `PaymentWebhookEvent` | Durable Razorpay webhook inbox; `UNIQUE (provider, provider_event_id)` prevents duplicate delivery; tracks retry count, next retry timestamp, `DEAD_LETTER` state, and verified signature status. |
| `payment_refunds` | `PaymentRefund` | Full and partial refunds; `UNIQUE (idempotency_key)` and `UNIQUE (razorpay_refund_id)`; tracks `PENDING` → `PROCESSED` / `FAILED` transitions and reason/audit metadata. |
| `platform_commission_configs` | `PlatformCommissionConfig` | Admin-managed commission rules (`rate_bps`, `flat_fee_paise`, effective window, active flag). Unset by default → 0% commission until explicitly configured. |
| `owner_linked_accounts` | `OwnerLinkedAccount` | Razorpay Route linked-account onboarding records per owner (`razorpay_account_id`, KYC/activation status, route eligibility). |
| `owner_earnings_ledger` | `OwnerEarningsLedger` | Per-payment integer-paise owner financial ledger (`gross_amount_paise`, `commission_amount_paise`, `gateway_fee_paise`, `refunded_amount_paise`, `net_owner_amount_paise`, `status`: `PENDING_COMPLETION`, `ELIGIBLE_FOR_SETTLEMENT`, `TRANSFERRED`, `SETTLED`, `REVERSED`, `ON_HOLD`). |
| `owner_settlements` | `OwnerSettlement` | Settlement / Route transfer executions (`razorpay_transfer_id`, `razorpay_settlement_id`, hold flags, reversal status, failure metadata). |
| `payment_reconciliation_records` | `PaymentReconciliationRecord` | Audit trail of scheduled and manual reconciliation runs, gateway-vs-local status comparisons, and unresolved discrepancies. |
| `payment_audit_logs` | `PaymentAuditLog` | Append-only financial audit log recording every order creation, signature verification, webhook state change, refund, commission change, Route transfer, and reconciliation action. |
