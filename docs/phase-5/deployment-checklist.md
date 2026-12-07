# Phase 5 – Production & Test Mode Deployment Checklist

> [!CAUTION]
> **Do not enable Live Mode (`RAZORPAY_MODE=live`)** until every item in Stage A (Test Mode Verification) has been executed end-to-end against real Razorpay Test Mode APIs and webhooks.

## Stage A – Staging / Razorpay Test Mode Verification (Required Before Launch)

- [ ] Provision Razorpay Test Mode API keys (`rzp_test_*`) and a dedicated `RAZORPAY_WEBHOOK_SECRET`.
- [ ] Run `npx prisma migrate deploy` against the staging database and confirm both Phase 5 migrations (`20261207100000_phase5_payment_enums`, `20261207100100_phase5_razorpay_payments`) apply cleanly without dropping PostGIS GiST indexes.
- [ ] Verify `GET /api/v1/payments/config` returns `paymentsEnabled: true`, `mode: "test"`, and only the public `razorpayKeyId` (no secrets).
- [ ] Verify `UPFRONT` reservation flow end-to-end with Razorpay Test Mode Checkout (UPI / Test Card): order creation → Checkout completion → `/api/v1/payments/razorpay/verify` → booking `CONFIRMED` + QR pass issued + confirmation email received.
- [ ] Verify `AFTER_PARKING` flow: booking → check-in → check-out → `PaymentObligation` created → Checkout payment → obligation marked `PAID`.
- [ ] Verify real Razorpay webhook delivery (`payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, `refund.failed`) hits `POST /api/v1/payments/razorpay/webhook`, passes raw-body HMAC verification, and deduplicates duplicate `x-razorpay-event-id` deliveries.
- [ ] Verify client-drop recovery: pay in Razorpay Test Mode, close the browser tab before `/verify` executes, and confirm either the `payment.captured` webhook or `POST /api/v1/admin/reconciliation/run` confirms the booking accurately.
- [ ] Verify full and partial refunds from both Customer cancellation and Admin `/admin/payments/:id`, confirming `PENDING` → `PROCESSED` via `refund.processed` webhook or reconciliation.
- [ ] Verify Owner `/owner/earnings` accurately shows integer-paise gross, commission (`0%` until configured by Admin via `/admin/settlements` or `POST /api/v1/admin/commissions`), refunds, and net earnings.
- [ ] If Razorpay Route is activated on the merchant account, enable `RAZORPAY_ROUTE_ENABLED=true` in Test Mode and verify linked-account creation, KYC sync, transfer initiation, and transfer reversal before refunding a transferred payment.

## Stage B – Live Mode Go-Live Checklist

- [ ] Switch credentials to Live Mode (`RAZORPAY_MODE=live`, `RAZORPAY_KEY_ID=rzp_live_*`, live `RAZORPAY_KEY_SECRET`, live `RAZORPAY_WEBHOOK_SECRET`).
- [ ] Register the production HTTPS webhook URL in the Razorpay Live Dashboard and confirm TLS certificate validity and `200 OK` response times.
- [ ] Configure `ADMIN_ALERT_EMAIL` and verify Mail/SMTP production delivery (replacing local Mailpit).
- [ ] Confirm reverse-proxy / ingress forwards raw request body intact to `/api/v1/payments/razorpay/webhook` (no JSON re-serialization or body rewriting).
- [ ] Confirm the Admin portal commission rule (`POST /api/v1/admin/commissions`) matches the approved business agreement before live payouts.
- [ ] Verify background workers (reservation hold expiration, webhook retry processor, payment reconciliation sweeper) are running on a single coordinator instance or guarded cleanly under multi-instance deployment.
- [ ] Monitor `/admin/reconciliation` and `payment_audit_logs` during initial live transactions (start with a small live ₹1 test booking and refund).
