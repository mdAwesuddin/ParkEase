# Phase 5 – Razorpay Dashboard Configuration

This guide lists the exact merchant-side Razorpay Dashboard settings required before testing in **Razorpay Test Mode** or deploying to **Live Mode**.

## 1. API Keys

1. Sign in to the [Razorpay Dashboard](https://dashboard.razorpay.com/) and toggle **Test Mode** first.
2. Navigate to **Account & Settings → API Keys → Generate Key**.
3. Copy:
   - `Key Id` (`rzp_test_...`) → set `RAZORPAY_KEY_ID` in `backend/.env`.
   - `Key Secret` → set `RAZORPAY_KEY_SECRET` in `backend/.env` (backend-only; **never** expose in frontend `.env` or source code).
4. Set `PAYMENTS_ENABLED=true` and `RAZORPAY_MODE=test`.
5. For production, switch to **Live Mode**, generate live keys (`rzp_live_...`), and set `RAZORPAY_MODE=live`.

## 2. Payment Capture Settings

- Parqorbit recommends **Automatic Capture** (`RAZORPAY_AUTO_CAPTURE=true` in backend and Razorpay Dashboard **Account & Settings → Payment Capture Settings → Automatic capture**).
- If manual capture is used on the Razorpay account, set `RAZORPAY_AUTO_CAPTURE=false` so Parqorbit explicitly captures authorized payments during verification/webhook/reconciliation.

## 3. Webhook Endpoint & Events

1. Navigate to **Account & Settings → Webhooks → Add New Webhook**.
2. **Webhook URL:** `https://<your-public-backend-domain>/api/v1/payments/razorpay/webhook`
   - For local Test Mode testing, use an HTTPS tunnel (e.g., `ngrok` or Cloudflare Tunnel) forwarding to `http://localhost:4000`.
3. **Secret:** Create a strong dedicated random secret (distinct from `RAZORPAY_KEY_SECRET`) and set `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.
4. **Subscribe to Events:**
   - `payment.authorized`
   - `payment.captured`
   - `payment.failed`
   - `order.paid`
   - `refund.created`
   - `refund.processed`
   - `refund.failed`
   - `payment.dispute.created` *(recommended for dispute alerting)*
   - *(Only if Razorpay Route is activated on the merchant account)*:
     - `transfer.processed`
     - `transfer.settled`
     - `transfer.failed`
     - `transfer.reversed`
     - `account.activated` / `account.needs_clarification` / `account.suspended`

## 4. Razorpay Route (Optional Marketplace Settlements)

1. Razorpay Route requires merchant eligibility approval and activation by Razorpay.
2. Keep `RAZORPAY_ROUTE_ENABLED=false` until Razorpay confirms Route is active on your merchant account (in Test Mode first, then Live Mode).
3. Once activated:
   - Set `RAZORPAY_ROUTE_ENABLED=true`.
   - Test linked-account onboarding (`POST /api/v1/owners/route/linked-account`), status sync, and admin-initiated transfer (`POST /api/v1/admin/settlements/:earningsLedgerId/transfer`) in Test Mode before enabling in Live Mode.

## 5. Merchant Checkout Branding

- In Razorpay Dashboard **Account & Settings → Checkout Theme**, set the brand name to **Parqorbit**, upload the Parqorbit mark, and configure the primary accent color (`#0f766e`) to match the frontend checkout modal.
