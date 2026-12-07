# Phase 5 – Owner Earnings Ledger & Commission Configuration

## 1. Auditable Financial Ledger (`owner_earnings_ledger`)
Every verified `CAPTURED` Razorpay payment idempotently creates a single `OwnerEarningsLedger` row (`@unique payment_record_id`) storing all amounts in integer paise (`INR`):
- `grossAmountPaise`: captured customer payment
- `commissionAmountPaise` & `commissionLabel`: applied from an active `PlatformCommissionConfig` (or `0` if none is configured)
- `gatewayFeePaise` & `gatewayTaxPaise`: populated from Razorpay's authoritative payment object when available
- `refundDeductionPaise`: updated atomically when refunds are confirmed `PROCESSED`
- `netEarningsPaise`: `max(0, gross - commission - gatewayFee - gatewayTax - refundDeduction)`
- `transferStatus` & `settlementStatus`: tracked separately from customer payment collection

## 2. Configurable Commission Policy (Zero Invented Rates)
Parqorbit **never** invents a commercial commission percentage by default.
- When no active `PlatformCommissionConfig` matches the capture timestamp and payment policy, `calculateCommissionPaise` returns `0` paise (`"Not configured (0% applied)"`).
- Administrators can configure rules via `POST /api/v1/admin/commissions`:
  - `commissionType`: `PERCENTAGE` (`percentageBps` 0..10000, where 1000 = 10.00%) or `FIXED` (`fixedAmountPaise`)
  - `commissionBasis`: `GROSS_BOOKING` or `BASE_AMOUNT`
  - `effectiveFrom` / `effectiveUntil` and optional `appliesToPolicy` (`UPFRONT`, `AFTER_PARKING`, `BOTH`)
  - `isActive`: defaults to `false` until explicitly enabled

## 3. Owner Earnings & Settlements Portals
- `/owner/earnings` (`OwnerEarningsPage.tsx`): Read-only KPI grid (Gross, Commission, Fees, Refunds, Net, Pending, Transferred, Settled), commission disclosure, Route linked-account status, and full ledger table.
- `/owner/settlements` (`OwnerSettlementsPage.tsx`): Transfer and settlement history table clearly separating pending transfers from bank-settled payouts. Owners cannot edit their own earnings or settlement statuses.
