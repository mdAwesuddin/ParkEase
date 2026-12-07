# Phase 5 – Testing Strategy & Verification Status

## 1. Automated Verification Pyramid

Parqorbit Phase 5 includes automated unit, backend integration (against real PostgreSQL + PostGIS), and frontend component/portal tests:

### Backend Unit Tests (`backend/tests/unit/razorpay-crypto-and-commission.test.ts`)
- Real `HMAC-SHA256` Checkout signature generation and `timingSafeEqual` verification (valid, tampered order/payment ID, malformed hex length, wrong secret).
- Real `HMAC-SHA256` raw-body Webhook signature verification using `RAZORPAY_WEBHOOK_SECRET` (valid, whitespace mutation, wrong secret).
- Integer-paise `calculateCommissionPaise()` verification: unset (`0%`), percentage (`rateBps`), flat fee (`flatFeePaise`), combined rules, and clamping so commission never exceeds gross amount.
- Audience-scoped serialization (`CUSTOMER` vs `OWNER` vs `ADMIN` redaction).

### Backend Integration Tests (Real PostgreSQL `parkease_test` + Real HMAC-SHA256 + `FakeRazorpayProvider`)
- `backend/tests/integration/payments.checkout.test.ts`:
  - `GET /api/v1/payments/config` public safety check (no secrets leaked).
  - `UPFRONT` order creation, duplicate order reuse, invalid Checkout signature rejection (`400`), valid HMAC + capture verification confirming booking & issuing QR pass.
  - `AFTER_PARKING` check-in/check-out obligation creation, obligation order creation, payment verification marking obligation `PAID`.
  - Payment fail-closed behavior (`503 PAYMENTS_DISABLED`) when `PAYMENTS_ENABLED=false`.
  - Cross-customer ownership isolation (`403`/`404`).
- `backend/tests/integration/payments.webhooks.test.ts`:
  - Raw-body `x-razorpay-signature` verification (rejects invalid signatures with `401`).
  - `x-razorpay-event-id` replay deduplication (replayed webhook is acknowledged without double side effects).
  - Out-of-order delivery protection (`payment.authorized` or `payment.failed` after `payment.captured` cannot downgrade booking/payment).
  - `refund.processed` and `refund.failed` synchronization.
  - `CAPTURED_ON_EXPIRED_HOLD` detection flagging admin reconciliation instead of overbooking expired capacity.
  - `DEAD_LETTER` retry via `POST /api/v1/admin/webhooks/:id/retry`.
- `backend/tests/integration/payments.refunds-earnings-reconciliation.test.ts`:
  - Full & partial refunds, idempotency replay (`X-Refund-Idempotency`), over-refund rejection (`409 REFUND_EXCEEDS_AVAILABLE`), and automatic cancellation refund trigger.
  - Owner earnings ledger lifecycle (`PENDING_COMPLETION` → `ELIGIBLE_FOR_SETTLEMENT`), default `0%` unset commission behavior, admin commission configuration, and Route transfer fail-closed enforcement when `RAZORPAY_ROUTE_ENABLED=false`.
  - Admin scheduled & single-payment reconciliation (`POST /api/v1/admin/payments/:id/reconcile`, `POST /api/v1/admin/reconciliation/run`) resolving a stuck `ORDER_CREATED` payment whose client callback never arrived.

### Frontend Tests (`frontend/src/features/payments/__tests__/PaymentPortals.test.tsx`)
- `RazorpayPayButton` fail-closed notice when payments are disabled and Standard Checkout invocation + verify handoff when enabled.
- Customer `/payments`, Owner `/owner/earnings` (verifying 0% unset commission transparency and Route-not-activated badge), and Admin `/admin/payments` + `/admin/reconciliation` rendering and empty/error states.

### Regression & Build Checks
- All Phase 2, Phase 3, and Phase 4 backend tests remain green (`18/18` test files, `50/50` tests).
- All frontend unit/component tests remain green (`9/9` test files, `23/23` tests).
- TypeScript strict typecheck (`tsc`), `oxlint` (`0` warnings, `0` errors), and production builds (`npm run build`) pass cleanly on both backend and frontend.

## 2. Live Razorpay Test Mode & Route Verification Boundary

> [!IMPORTANT]
> Automated tests validate all Parqorbit logic, PostgreSQL transactions/constraints, RBAC, CSRF, raw-body HMAC-SHA256 verification, and UI flows using `FakeRazorpayProvider` because no merchant Razorpay Test Mode API keys or internet egress to `api.razorpay.com` exist in this local VM.

Before going live, execute the real **Razorpay Test Mode** E2E verification checklist in `docs/phase-5/razorpay-dashboard-configuration.md` and `docs/phase-5/deployment-checklist.md` with real `rzp_test_*` keys and a public webhook tunnel/staging URL.
