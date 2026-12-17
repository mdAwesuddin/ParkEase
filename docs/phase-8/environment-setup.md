# Phase 8 Environment Setup

## Backend Environment Variables (`backend/.env`)

Phase 8 adds four optional server-side environment variables (all have safe local defaults in `backend/src/config/env.ts` and `backend/.env.example`):

```env
# Optional dedicated webhook secret for Razorpay Subscriptions
# Falls back to RAZORPAY_WEBHOOK_SECRET when blank
RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET=""

# Rate limit for growth, coupon, referral, loyalty & subscription endpoints (per 15m window)
RATE_LIMIT_GROWTH_MAX=60

# Public canonical site URL used in referral invite links and dynamic XML sitemap
PUBLIC_SITE_URL="http://localhost:5173"

# Periodic sweeper interval (ms) for loyalty expiry, subscription grace/trials & featured expiry
GROWTH_SWEEP_INTERVAL_MS=300000
```

## Database Migration Commands

```powershell
Set-Location backend
npx prisma validate
npx prisma generate
npx prisma migrate deploy
```

## Razorpay Subscription Merchant Setup (Required for Real Test/Live Recurring Billing)

1. Set `PAYMENTS_ENABLED=true`, `RAZORPAY_MODE=test` (or `live`), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` (plus optional `RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET`).
2. Enable **Razorpay Subscriptions** in the Razorpay Dashboard.
3. Create monthly/annual Razorpay Plans and paste their `plan_...` IDs into Admin `/admin/monetization` -> Subscription Plans.
4. Configure Razorpay webhook endpoint `POST /api/v1/payments/razorpay/subscription-webhook` for events: `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`, `invoice.paid`, `invoice.payment_failed`.
