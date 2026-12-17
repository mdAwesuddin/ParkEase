# Razorpay Recurring Subscription Billing

## Provider Abstraction (`backend/src/modules/bookings/payment.provider.ts`)

`PaymentGatewayProvider` and `RazorpayPaymentGatewayProvider` extend the Phase 5 Razorpay REST integration with official Razorpay Subscriptions API v1 methods:
- `createSubscriptionPlan` -> `POST /v1/plans`
- `createSubscription` -> `POST /v1/subscriptions`
- `fetchSubscription` -> `GET /v1/subscriptions/:id`
- `cancelSubscription` -> `POST /v1/subscriptions/:id/cancel`
- `verifySubscriptionCheckoutSignature` -> constant-time HMAC-SHA256 of `${razorpay_payment_id}|${razorpay_subscription_id}` using `RAZORPAY_KEY_SECRET`
- `verifySubscriptionWebhookSignature` -> constant-time HMAC-SHA256 of raw request bytes using `RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET` (falling back to `RAZORPAY_WEBHOOK_SECRET`)

## Checkout & Verification Security

1. Initiating a paid plan creates an `OwnerSubscription` in `PAST_DUE` status (never `ACTIVE`) and a `SubscriptionPayment` in `CREATED` status.
2. Free plans (`pricePaise === 0`) or eligible first-time configured trials (`trialDays > 0`) activate immediately without payment.
3. Paid plans activate **only** after `POST /api/v1/owners/subscription/verify` validates both the HMAC signature AND authoritative gateway payment capture via `fetchPayment` (matching amount & currency), OR upon verified Razorpay webhook delivery.

## Webhook Synchronization (`POST /api/v1/payments/razorpay/subscription-webhook`)

Mounted BEFORE `express.json()` alongside the Phase 5 webhook router so raw-body HMAC verification operates on exact unmodified bytes and persists every event into the deduplicated `PaymentWebhookEvent` inbox (`x-razorpay-event-id` unique constraint):
- `subscription.authenticated` / `subscription.activated` -> `ACTIVE` (ignores out-of-order events for already-cancelled subscriptions)
- `subscription.charged` / `invoice.paid` -> records deduplicated `CAPTURED` `SubscriptionPayment` and advances billing period
- `subscription.pending` / `subscription.halted` / `invoice.payment_failed` -> moves subscription to `PAST_DUE`, sets `gracePeriodEndsAt`, logs `FAILED` invoice, and notifies owner
- `subscription.cancelled` / `subscription.completed` -> transitions to `CANCELLED` or `EXPIRED`

## Merchant Dashboard Prerequisites (Not Verified Live Without Test/Live Credentials)

Live Razorpay recurring billing requires enabling **Subscriptions** in the Razorpay Merchant Dashboard, creating/linking Razorpay Plan IDs (`plan_...`), and registering webhook URL `https://<domain>/api/v1/payments/razorpay/subscription-webhook` for `subscription.*` and `invoice.*` events. All automated tests in this phase were verified using `FakeRazorpayProvider` implementing the exact Razorpay HMAC-SHA256 algorithms.
