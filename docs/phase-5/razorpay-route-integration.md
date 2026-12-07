# Phase 5 – Razorpay Route Marketplace Integration

## 1. Feature-Flagged Activation (`RAZORPAY_ROUTE_ENABLED=false`)
Razorpay Route requires explicit merchant-account eligibility and product activation by Razorpay. Parqorbit keeps Route **disabled by default** (`RAZORPAY_ROUTE_ENABLED=false`) and refuses to enable Route when `PAYMENTS_ENABLED=false`.

### When Route Is Disabled
- Owner earnings are still tracked accurately in `owner_earnings_ledger` with `settlementStatus = NOT_CONFIGURED`.
- `/owner/earnings`, `/owner/settlements`, and `/admin/settlements` explicitly display that automatic Route payouts are not configured/activated.
- Linked account onboarding (`POST /api/v1/owners/route/linked-account`) and transfer initiation (`POST /api/v1/admin/settlements/:earningsLedgerId/transfer`) return `503 ROUTE_NOT_ENABLED` without making external transfer calls.
- No fake payouts or RazorpayX substitutes are used.

## 2. Capabilities Implemented (Active When `RAZORPAY_ROUTE_ENABLED=true`)
1. **Linked Account Onboarding:** `POST /api/v1/owners/route/linked-account` creates a Razorpay Route linked account (`POST /v2/accounts`) storing only provider account ID (`acc_*`), legal business name, business type, contact email, and status — never raw bank credentials or unnecessary sensitive KYC documents.
2. **Status Synchronization:** `POST /api/v1/owners/route/linked-account/sync` syncs linked-account verification status (`PENDING_VERIFICATION → ACTIVE / NEEDS_CLARIFICATION / SUSPENDED / REJECTED`).
3. **Transfer Creation & Settlement Holds:** `POST /api/v1/admin/settlements/:earningsLedgerId/transfer` validates that the linked account is `ACTIVE`, payment is `CAPTURED`, net earnings > 0, and no duplicate transfer exists. For upfront bookings not yet completed, transfers default to `on_hold = 1` (`ON_HOLD`) until the parking session finishes.
4. **Settlement Tracking:** Transfers start as `CREATED` / `PENDING` or `ON_HOLD` and only transition to `SETTLED` upon `transfer.settled` / `settlement.processed` webhooks or Razorpay API reconciliation (`GET /v1/transfers/:id`).
5. **Transfer Reversal:** Integrated directly into `RefundService` before refunding captured payments with active transfers.
