# Phase 8 Testing Strategy & Verification Results

## Automated Test Layers

1. **Backend Unit Tests (`backend/tests/unit/growth-monetization.unit.test.ts`)**:
   - Integer-paise coupon percentage/fixed math, `maxDiscountPaise` capping, subtotal floor bounds.
   - Dynamic loyalty tier threshold resolution.
   - Razorpay subscription HMAC-SHA256 signature verification (authentic vs. forged).
   - CSV formula injection neutralization (`=`, `+`, `-`, `@`).
2. **Backend Integration — Coupons, Referrals & Loyalty (`backend/tests/integration/growth.coupons-referrals-loyalty.test.ts`)**:
   - End-to-end PostgreSQL + PostGIS + Express tests covering RBAC (`403`), expired/future/min-order/listing-scoped coupons, authoritative quotes, **concurrent coupon redemption** (`Promise.all` competing for `totalRedemptionLimit=1` -> strictly `[201, 409]`), cancellation restoration (`RESTORE_ON_CANCEL`), referral attribution on new OTP signup, self-referral rejection, zero reward on bare signup, idempotent reward issuance on completed+paid booking, loyalty redemption & cancel restore, refund reversal of both loyalty & referral rewards, and points expiry processing.
3. **Backend Integration — Subscriptions, Commissions, Featured Listings, Campaigns, Analytics & SEO (`backend/tests/integration/growth.subscriptions-commissions-featured-analytics.test.ts`)**:
   - Paid plan checkout (`PAST_DUE` before payment), forged callback signature rejection (`400`), authentic HMAC + gateway capture activation (`ACTIVE`), `maxActiveListings` backend enforcement (`403`), Razorpay recurring webhooks (`subscription.charged`, duplicate `x-razorpay-event-id` deduplication, `invoice.payment_failed` -> `PAST_DUE` grace period), non-destructive expiry preserving existing listings, featured listing eligibility (draft rejected), sponsored search disclosure, suspension exclusion, scoped commission precedence (listing override over global, 0% unset default), captured-only refund-adjusted Growth Analytics + CSV export, owner promotion disable by Admin, and opt-out enforcement on campaign broadcasts.
4. **Frontend Unit & Component Tests (`frontend/src/features/growth/__tests__/Phase8GrowthPortals.test.tsx`)**:
   - `CouponInput`, `CouponDiscountCard`, `ReferralDashboard`, `LoyaltyBalanceCard`, `LoyaltyTransactionList`, `SubscriptionPlanCard`, `SubscriptionStatusBadge`, `FeaturedListingCard`, `GrowthMetricCard`, `RevenueBreakdownChart`, and `SeoHead`.
5. **Regression & Build Verification**:
   - Backend & frontend TypeScript typecheck, `oxlint`, Prisma schema validation & migrations (`parkease_dev` & `parkease_test`), full Vitest regression suites, production builds (`tsc` / `vite build`), and live browser verification.

## Mocked vs. Live Provider Distinction

- All Razorpay Subscriptions, Order verification, and Webhook tests run deterministically against `FakeRazorpayProvider` implementing the exact Razorpay HMAC-SHA256 specification.
- Live Razorpay Test/Live Mode recurring billing verification was **not** executed because no live Razorpay merchant subscription credentials are configured in `.env`.
