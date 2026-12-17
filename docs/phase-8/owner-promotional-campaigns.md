# Owner Promotional Campaigns

## Capabilities

Eligible parking owners create time-bound listing discounts (`PromotionCampaign`) at `/owner/promotions` and `/owner/promotions/create` (e.g., weekend offers, off-peak discounts, holiday specials):
- Eligible owner-owned listings (ownership verified server-side)
- `PERCENTAGE` (capped at 80% / 8000 bps) or `FIXED` integer-paise discounts
- `minBookingDurationMinutes`, `maxDiscountPaise`, `applicableVehicleTypes`
- `startsAt` / `endsAt`, `usageLimit`, `budgetCapPaise`, `stackableWithCoupons`

## Entitlement, Budget & Anti-Stacking Enforcement

- **Subscription entitlements**: Enforces `promotionsAllowed` and `maxActivePromotions` when active subscription plans exist on the platform.
- **No overlapping owner promotion stacking**: `PromotionService.findBestEligiblePromotion` selects at most one best eligible owner promotion per booking.
- **Coupon stacking**: Combined with a platform coupon only when BOTH `coupon.stackable === true` AND `promotion.stackableWithCoupons === true`.
- **Atomic budget & usage caps**: Inside `BookingService.createBooking`, `redeemPromotionInTx` acquires a PostgreSQL `FOR UPDATE` row lock on `promotion_campaigns`, verifies `currentUsage < usageLimit` and `budgetSpentPaise + discountPaise <= budgetCapPaise`, increments counters atomically, and records `PromotionRedemption`.
- **Cancellation release**: Cancelling a booking or expiring a hold releases `currentUsage` and `budgetSpentPaise` atomically.
- **Admin moderation**: Administrators can monitor all owner campaigns at `/admin/promotions` and disable policy-violating campaigns (`POST /api/v1/admin/promotions/:id/disable`) with an audited reason; owners cannot reactivate an admin-disabled campaign.
