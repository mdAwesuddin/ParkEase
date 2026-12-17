# Monetization Strategy & Financial Governance

## Supported Revenue Streams

1. **Platform Commission on Eligible Bookings**: Reuses Phase 5 `PlatformCommissionConfig` and `OwnerEarningsLedger` with Phase 8 scoped precedence (Listing -> Owner -> Subscription Plan -> Global). Default unset commission remains **0%** until explicitly configured by an authorized Administrator.
2. **Owner Subscription Plans**: Admin-configured monthly/annual recurring plans (`SubscriptionPlan`, `OwnerSubscription`, `SubscriptionPayment`) with trial periods, listing/promotion/featured entitlements, and Razorpay Subscriptions integration.
3. **Featured Listings & Sponsored Visibility**: Admin-configured placement packages (`FeaturedListingPackage`, `FeaturedListing`) funded via verified Razorpay payment or an active subscription's `featuredListingSlots` entitlement.
4. **Owner Promotional Campaigns**: Owner-funded discounts (`PromotionCampaign`) tracked separately from cash refunds and platform revenue.

## Non-Negotiable Financial Rules

- **No invented pricing or commission rates**: Subscription plans, featured packages, referral rewards, loyalty rates, and commissions default to inactive or `0` until explicitly configured by an Administrator.
- **Integer paise arithmetic**: All monetary amounts (`amountPaise`, `discountAppliedPaise`, `budgetCapPaise`, `monthlyPricePaise`, `pricePaise`) use integer paise (INR) and basis points (`1000` bps = 10%) to eliminate floating-point drift.
- **Authoritative backend calculation**: Frontend quote widgets never submit discount totals or final payable amounts; strict Zod schemas reject tampered pricing fields.
- **Captured vs. pending revenue**: Growth analytics strictly distinguish `CAPTURED` payments minus `PROCESSED` refunds from `OPEN`/`PAYMENT_DUE` obligations and promotional discounts.
- **Immutable historical records**: Updating commission rules or subscription plan prices never retroactively alters historical `OwnerEarningsLedger` entries or booking price snapshots.
