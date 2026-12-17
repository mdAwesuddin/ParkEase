# Phase 8 Database Design & Additive Migrations

## Additive Migration Files (Historical Migrations Untouched)

1. `backend/prisma/migrations/20261215100000_phase8_growth_monetization_enums/migration.sql` — Adds 13 PostgreSQL enums (`DiscountType`, `CouponStatus`, `CouponRestorationPolicy`, `ReferralStatus`, `LoyaltyTransactionType`, `BillingInterval`, `SubscriptionStatus`, `SubscriptionPaymentStatus`, `FeaturedPlacementType`, `FeaturedListingStatus`, `PromotionCampaignStatus`, `GrowthCampaignType`, `GrowthCampaignStatus`).
2. `backend/prisma/migrations/20261215100100_phase8_growth_monetization/migration.sql` — Creates 17 new tables, indexes, and foreign keys, plus additive columns on existing models.

## Additive Columns on Existing Models

- `customer_profiles`: `marketing_emails_enabled` (default `true`), `promotional_alerts_enabled` (default `true`).
- `owner_profiles`: `subscription_alerts_enabled` (default `true`), `campaign_emails_enabled` (default `true`).
- `platform_commission_configs`: nullable `owner_id`, `subscription_plan_id`, `listing_id` with foreign keys and composite indexes (preserving existing Phase 5 rows and 0% unset default).

## New Models (17 Tables)

- **Coupons**: `coupons`, `coupon_redemptions` (unique `booking_id`).
- **Referrals**: `referral_program_config`, `referral_codes` (unique `customer_id`, `code`), `referral_transactions` (unique `referred_user_id`, unique `qualifying_booking_id`).
- **Loyalty**: `loyalty_program_config`, `loyalty_accounts` (unique `customer_id`), `loyalty_transactions` (unique `idempotency_key`).
- **Subscriptions**: `subscription_plans` (unique `code`), `owner_subscriptions` (unique `razorpay_subscription_id`), `subscription_payments` (unique `invoice_reference`, `razorpay_order_id`, `razorpay_payment_id`, `razorpay_invoice_id`).
- **Featured Visibility**: `featured_listing_packages` (unique `code`), `featured_listings` (unique `razorpay_order_id`, `razorpay_payment_id`).
- **Owner Promotions**: `promotion_campaigns`, `promotion_redemptions` (unique `booking_id`).
- **Admin Campaigns & Funnel Events**: `growth_campaigns`, `customer_acquisition_events`.

## Integrity & Anti-Duplication

- Zero Phase 5 financial tables (`payment_records`, `payment_refunds`, `owner_earnings_ledger`, `owner_settlements`) are duplicated.
- All monetary columns use integer paise (`INTEGER`).
- Row-level PostgreSQL `FOR UPDATE` locking is used on `coupons`, `referral_codes`, `referral_transactions`, `loyalty_accounts`, and `promotion_campaigns`.
