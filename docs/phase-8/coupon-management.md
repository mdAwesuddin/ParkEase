# Coupon & Promotional Offer Management

## Capabilities

Administrators manage promotional coupons at `/admin/campaigns` (API: `/api/v1/admin/coupons`), while drivers discover eligible public offers at `/offers` and apply codes directly in `BookingWidget`.

### Supported Rule Dimensions
- **Discount Types**: `PERCENTAGE` (stored in basis points, 1–10000) and `FIXED` (integer paise).
- **Thresholds & Caps**: `minBookingValuePaise` and `maxDiscountPaise`.
- **Validity Windows**: `startsAt`, `expiresAt`, and optional UTC time-of-day windows (`validTimeStart`, `validTimeEnd`).
- **Usage Limits**: `totalRedemptionLimit` (platform-wide) and `perCustomerLimit`.
- **Targeting**: `firstBookingOnly`, `newCustomerOnly`, `eligibleListingIds`, `eligibleOwnerIds`, `eligibleVehicleTypes`, `eligibleCities`, `eligibleCustomerIds`, and `applicablePaymentPolicies`.
- **Stacking & Restoration**: `stackable` (default `false`) and `restorationPolicy` (`RESTORE_ON_CANCEL` or `NO_RESTORE`).

## Atomic Concurrency & Booking Integration

1. `POST /api/v1/coupons/validate` and `POST /api/v1/parking/:listingId/quote` compute the authoritative subtotal via `BookingPricingService` and evaluate all rules server-side.
2. Inside `BookingService.createBooking`'s PostgreSQL transaction, `CouponService.redeemCouponInTx` acquires a `SELECT ... FOR UPDATE` row lock on `coupons` before re-checking limits, incrementing `currentRedemptions`, and inserting `CouponRedemption` (with a unique `bookingId` constraint).
3. Concurrent booking requests competing for the last coupon slot are serialized safely: strictly one succeeds (`201`) and competing requests receive `409 COUPON_LIMIT_EXCEEDED`.
4. When a booking is cancelled or its upfront reservation hold expires, `handleBookingCancelledInTx` restores the coupon quota when `restorationPolicy === RESTORE_ON_CANCEL` (or marks it `FORFEITED` when `NO_RESTORE`). Promotional discounts are never refunded as cash.
