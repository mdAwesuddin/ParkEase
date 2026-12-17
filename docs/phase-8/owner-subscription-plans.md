# Owner Subscription Plans

## Plan Configuration & Lifecycle

Administrators create and activate owner subscription plans at `/admin/monetization` (`POST /api/v1/admin/subscriptions/plans`). Plans default to **inactive** (`isActive: false`) with zero hardcoded commercial prices.

### Configurable Attributes
- `code`, `name`, `description`, `currency` (INR)
- `monthlyPricePaise`, `annualPricePaise`
- `trialDays`, `gracePeriodDays`
- Entitlements: `maxActiveListings`, `analyticsAccess`, `advancedAiInsights`, `promotionsAllowed`, `maxActivePromotions`, `featuredListingSlots`, `commissionOverrideBps`
- Razorpay plan mappings: `razorpayMonthlyPlanId`, `razorpayAnnualPlanId`

### Subscription Status Lifecycle
`TRIALING` · `ACTIVE` · `PAST_DUE` · `PAUSED` · `CANCELLED` · `EXPIRED`

## Owner Portal (`/owner/subscription`)
- `/owner/subscription`: Active plan summary, entitlement usage meters, grace-period status, cancel-at-period-end controls.
- `/owner/subscription/plans`: Monthly vs. Annual comparison and upgrade/downgrade checkout initiation.
- `/owner/subscription/billing` & `/owner/subscription/history`: Invoice ledger (`SubscriptionPayment`) with verified status and billing period dates.

## Backend Entitlement Enforcement & Non-Destructive Expiry

- **Listing quota (`OwnerListingsService.submitListing`)**: Calls `SubscriptionService.assertOwnerCanSubmitListing(ownerId, listingId)` to prevent submitting new listings beyond `maxActiveListings` (or after a `PAST_DUE` grace period lapses).
- **Promotions (`PromotionService`)**: Enforces `promotionsAllowed` and `maxActivePromotions`.
- **Featured slots (`FeaturedListingService`)**: Enforces `featuredListingSlots`.
- **Non-destructive expiry**: `SubscriptionService.sweepExpiredSubscriptions()` transitions elapsed trials, lapsed grace periods, and period-end cancellations without ever deleting existing approved listings or cancelling confirmed customer bookings.
