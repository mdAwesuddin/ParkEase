# Phase 8 Architecture — Growth & Monetization

## Overview

Phase 8 extends the existing Parqorbit Express + Prisma + PostgreSQL/PostGIS + React/RTK Query foundation with centralized growth, rewards, monetization, recurring billing, sponsored visibility, SEO, and business intelligence capabilities—without duplicating Phase 5 financial models (`PaymentRecord`, `PaymentRefund`, `OwnerEarningsLedger`, `PlatformCommissionConfig`) or Phase 7 AI analytics.

## Backend Service Architecture (`backend/src/modules/growth/`)

| Service | Responsibility |
| --- | --- |
| `MonetizationService` | Authoritative booking discount orchestrator (coupons, owner promotions, loyalty redemption, anti-stacking, cancellation restoration, post-booking rewards, refund reversals). |
| `CouponService` | Admin coupon CRUD/lifecycle, public offer discovery, backend eligibility evaluation, PostgreSQL `FOR UPDATE` atomic redemption, cancellation restoration (`RESTORE_ON_CANCEL` / `NO_RESTORE`). |
| `ReferralService` | Admin-configurable referral rules (default inactive), code provisioning, genuine new-customer attribution during OTP verification, self-referral/velocity fraud blocking, idempotent qualifying booking rewards. |
| `LoyaltyService` | Configurable promotional points ledger (`EARN`, `REDEEM`, `REVERSE`, `EXPIRE`, `ADMIN_ADJUST`), dynamic tiers, authoritative server-side redemption discount calculation, non-cash enforcement. |
| `SubscriptionService` | Owner subscription plans, trial/free/paid lifecycle (`TRIALING`, `ACTIVE`, `PAST_DUE`, `PAUSED`, `CANCELLED`, `EXPIRED`), Razorpay Subscriptions checkout/verification/webhooks, non-destructive grace/expiry sweeper, backend `maxActiveListings` enforcement. |
| `CommissionService` | Extends Phase 5 `PlatformCommissionConfig` with scoped overrides (Listing -> Owner -> Active Subscription Plan -> Global -> 0% unset default) and immutable historical snapshots. |
| `PromotionService` | Owner-created listing promotions with subscription entitlement checks, atomic `usageLimit` & `budgetCapPaise` locking, non-overlapping best-offer selection, admin disable controls. |
| `FeaturedListingService` | Paid or subscription-entitled sponsored/featured visibility packages, strict `APPROVED`/`ACTIVE` eligibility checks, transparent search/detail disclosure, impression & click tracking. |
| `CampaignService` | Admin growth campaigns across coupon/referral/loyalty/featured/retention channels with budget caps and opt-out-respecting notifications. |
| `GrowthAnalyticsService` | Backend-aggregated acquisition, booking conversion, Phase 5 captured-only & refund-adjusted revenue, referral, subscription, and owner BI with date/city filters and CSV export. |

## Core Integrations into Existing Phases

- **Phase 2 (`AuthService.verifyOtp`)**: Captures `CustomerAcquisitionEvent` on genuine new registrations and attributes `referralCode` strictly for new `CUSTOMER` accounts.
- **Phase 3 (`OwnerListingsService.submitListing`, `ParkingDiscoveryService`)**: Enforces subscription `maxActiveListings` non-destructively at listing submission; enriches already-approved/filtered search & detail results with disclosed `sponsorship` metadata.
- **Phase 4 (`BookingService`)**: Integrates authoritative quote & booking discounts inside the reservation `$transaction`, restores coupons/promotions/loyalty on cancel/hold-expiry, and triggers idempotent rewards on check-out.
- **Phase 5 (`PaymentService`, `RefundService`, `OwnerEarningsAndRouteService`, `PaymentWebhookService`)**: Triggers post-payment rewards on capture, reverses rewards on full refund, resolves scoped commission rules, and processes `POST /api/v1/payments/razorpay/subscription-webhook` through the existing raw-body HMAC & idempotent inbox pipeline.
- **Phase 6 (`AdminAuditService`, `OperationalRiskService`)**: Audits every admin financial/growth configuration change and raises operational risk flags for referral/coupon abuse signals.
