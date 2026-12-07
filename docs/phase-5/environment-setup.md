# Phase 5 – Environment Setup

All Razorpay secrets and payment runtime flags live strictly in `backend/.env` (template at `backend/.env.example`). No Razorpay secrets are ever placed in `frontend/.env`.

## 1. Phase 5 Backend Environment Variables

| Variable | Default (`.env.example`) | Required When `PAYMENTS_ENABLED=true` | Purpose |
| --- | --- | --- | --- |
| `PAYMENTS_ENABLED` | `false` | Yes (`true`) | Master switch. When `false`, payment initiation fails closed with `503 PAYMENTS_DISABLED` (never simulates payments). |
| `RAZORPAY_MODE` | `"test"` | Yes (`test` or `live`) | Validates key prefix (`rzp_test_` in test mode, `rzp_live_` in live mode). |
| `RAZORPAY_KEY_ID` | `""` | Yes | Public Razorpay Key ID (returned to frontend via `GET /api/v1/payments/config`). |
| `RAZORPAY_KEY_SECRET` | `""` | Yes | **Backend-only secret.** Used for Razorpay REST Basic Auth and Checkout HMAC-SHA256 verification. |
| `RAZORPAY_WEBHOOK_SECRET` | `""` | Yes | **Backend-only secret.** Dedicated webhook HMAC-SHA256 secret configured in Razorpay Dashboard (must differ from Key Secret). |
| `RAZORPAY_API_BASE_URL` | `"https://api.razorpay.com"` | No | Official Razorpay API host (overridable for sandbox/testing). |
| `RAZORPAY_ROUTE_ENABLED` | `false` | No | Feature flag for Razorpay Route linked accounts & transfers. Keep `false` until Razorpay activates Route on the merchant account. |
| `RAZORPAY_AUTO_CAPTURE` | `true` | No | Matches Razorpay Dashboard capture setting; if `false`, backend explicitly captures authorized payments. |
| `RAZORPAY_API_TIMEOUT_MS` | `15000` | No | `AbortSignal.timeout` timeout (ms) for outbound Razorpay API requests. |
| `PAYMENT_RECONCILE_INTERVAL_MS` | `120000` | No | Scheduled payment reconciliation sweeper interval (default 2 minutes). |
| `PAYMENT_RECONCILE_STALE_MINUTES` | `5` | No | Minimum age (minutes) before an unsettled payment record is reconciled against Razorpay. |
| `WEBHOOK_WORKER_INTERVAL_MS` | `10000` | No | Interval (ms) for retrying failed/pending webhook events from `payment_webhook_events`. |
| `RATE_LIMIT_PAYMENT_MAX` | `60` | No | Max payment initiation/verification/refund requests per IP per rate-limit window. |
| `ADMIN_ALERT_EMAIL` | `"admin@parkease.local"` | No | Recipient email for reconciliation discrepancies, dead-letter webhooks, and payment disputes. |

## 2. Local Development Boot Sequence

```bash
# 1. Ensure PostgreSQL + PostGIS and Mailpit are running
docker compose up -d

# 2. Apply Prisma migrations (includes both Phase 5 additive migrations)
cd backend
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed

# 3. Build and start backend
npm run build
npm start

# 4. Start frontend dev server
cd ../frontend
npm run dev
```

## 3. Enabling Razorpay Test Mode Locally

1. Update `backend/.env`:
   ```env
   PAYMENTS_ENABLED=true
   RAZORPAY_MODE="test"
   RAZORPAY_KEY_ID="rzp_test_<your_test_key_id>"
   RAZORPAY_KEY_SECRET="<your_test_key_secret>"
   RAZORPAY_WEBHOOK_SECRET="<your_dedicated_webhook_secret>"
   RAZORPAY_ROUTE_ENABLED=false
   ```
2. Restart the backend so `env.ts` validates the key prefix and registers `RazorpayPaymentGatewayProvider` in live Test Mode.
3. Expose `http://localhost:4000/api/v1/payments/razorpay/webhook` via an HTTPS tunnel (e.g., `ngrok http 4000`) and register the webhook URL and secret in Razorpay Test Mode Dashboard.
