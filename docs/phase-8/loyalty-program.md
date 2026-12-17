# Customer Loyalty Program

## Overview & Non-Cash Governance

Parqorbit's loyalty program (`LoyaltyProgramConfig`, `LoyaltyAccount`, `LoyaltyTransaction`) is a **configurable promotional rewards ledger**. Points are strictly non-withdrawable, non-transferable booking discounts and are never presented or operated as a cash-equivalent customer wallet.

## Configuration (Admin-Controlled)

The program starts **inactive** with `pointsPer100Inr = 0` and `pointRedemptionValuePaise = 0` until explicitly configured at `/admin/campaigns` (`PATCH /api/v1/admin/loyalty/config`):
- `pointsPer100Inr`: Points earned per ₹100 of qualifying spend.
- `earnBasis`: `DISCOUNTED_AMOUNT` (default) or `ORIGINAL_AMOUNT`.
- `pointRedemptionValuePaise`: Server-side INR paise discount per redeemed point.
- `minPointsToRedeem` and `maxRedemptionPctBps`: Minimum threshold and maximum share of booking payable amount covered by points.
- `pointsExpiryDays`: Expiration window attached to every `EARN` transaction lot.
- `tiers`: Dynamic tier definitions (`name`, `minLifetimePoints`, `bonusMultiplierBps`, `perks`).

## Atomic Ledger Integrity

- Every balance mutation locks the `loyalty_accounts` row with PostgreSQL `FOR UPDATE` and writes an immutable `LoyaltyTransaction` with a unique `idempotencyKey` (`earn:booking:<id>`, `redeem:booking:<id>`, `restore-redeem:booking:<id>`, `reverse-earn:booking:<id>`, `expire:lot:<id>`).
- **Earn**: Triggered only on `COMPLETED` + `PAID` bookings.
- **Redeem**: Calculated authoritatively on the backend (`LoyaltyService.evaluateRedemption`); rejects negative balances, sub-minimum redemptions, or over-cap requests.
- **Cancel/Hold Expiry**: Restores redeemed points atomically.
- **Full Refund**: Reverses earned points for that booking.
- **Expiry Sweeper**: `LoyaltyService.expireDuePoints()` runs periodically via `server.ts` to expire un-processed `EARN` lots past `expiresAt` without allowing balances to go negative.
