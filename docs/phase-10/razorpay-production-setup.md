# Parqorbit Phase 10 – Razorpay Production Readiness & Verification

> **Honest Status Declaration:** Real Razorpay Test Mode and Live Mode end-to-end verification **have NOT been executed against Razorpay's external API** in this local environment because live merchant credentials, a public HTTPS webhook endpoint, and merchant dashboard webhook configuration are external account dependencies. **Do NOT activate `PAYMENTS_ENABLED=true` with `RAZORPAY_MODE=live` until Stage A and Stage B below are completed and explicitly authorized.**

## Implemented Production Architecture (Verified via Unit & Integration Tests)
- Raw-body HMAC-SHA256 webhook verification mounted **before** `express.json()` (`/api/v1/payments/razorpay/webhook` and `/api/v1/payments/razorpay/subscription-webhook`).
- Strict env validation (`backend/src/config/env.ts`) verifying `rzp_test_` prefix in `test` mode, `rzp_live_` prefix in `live` mode, secret minimum lengths, and `RAZORPAY_ROUTE_ENABLED=false` guard when `PAYMENTS_ENABLED=false`.
- Durable webhook event inbox (`PaymentWebhookEvent`), event-ID deduplication, out-of-order protection, bounded retry worker, and scheduled reconciliation (`DistributedJobRunner`).
- Non-trusting checkout verification (frontend callbacks never confirm bookings without server-side signature & captured-status verification).

## Stage A – Staging Test Mode Verification (Required Before Live)
1. Obtain Razorpay **Test Mode** credentials (`rzp_test_*`, Key Secret, Webhook Secret, optional Subscription Webhook Secret) and store them in Staging AWS Secrets Manager.
2. Deploy staging API over public HTTPS (`https://api-staging.<domain>`).
3. Configure Razorpay Dashboard (Test Mode) webhooks:
   - Booking webhook URL: `https://api-staging.<domain>/api/v1/payments/razorpay/webhook`
   - Events: `payment.authorized`, `payment.captured`, `payment.failed`, `refund.created`, `refund.processed`, `refund.failed`, `order.paid`
   - Subscription webhook URL: `https://api-staging.<domain>/api/v1/payments/razorpay/subscription-webhook`
   - Events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`
4. Verify in staging with real Razorpay Test cards/UPI:
   - `UPFRONT`, `AFTER_PARKING`, and `BOTH` booking payment flows.
   - Signature verification, payment capture, failed payment retry, duplicate webhook delivery, delayed webhook reconciliation, partial/full refunds, and owner subscription checkout/renewal.

## Stage B – Production Live Mode Activation (Explicit Authorization Required)
1. Complete Razorpay Merchant KYC and business activation.
2. Store **Live Mode** secrets (`rzp_live_*`) exclusively in Production AWS Secrets Manager (never in Git, CI logs, or frontend bundles).
3. Configure Live Dashboard webhook URLs and secrets pointing to `https://api.<domain>`.
4. Execute a low-value live penny-test booking + capture + refund + reconciliation audit, verifying CloudWatch logs and alerting.

## Razorpay Route (Owner Settlements)
- Keep `RAZORPAY_ROUTE_ENABLED=false` until Razorpay explicitly approves and activates Route on the merchant account.
- Until activated, owner earnings remain accurately tracked in `OwnerEarningsLedger` for manual settlement reconciliation.
