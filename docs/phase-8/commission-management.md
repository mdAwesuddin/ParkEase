# Platform Commission & Monetization Configuration

## Scoped Commission Precedence

Phase 8 extends Phase 5's `PlatformCommissionConfig` with three optional scope columns (`listingId`, `ownerId`, `subscriptionPlanId`) while preserving backward compatibility with all Phase 5 APIs and the default **0%** unset commission policy.

When `OwnerEarningsAndRouteService.recordCapturedPaymentEarningsInTx` records a captured payment in `OwnerEarningsLedger`, `getActiveCommissionRule` evaluates active, effective-dated rules in strict precedence order:
1. **Listing-specific override** (`listingId = booking.listingId`)
2. **Owner-specific override** (`ownerId = booking.ownerId`)
3. **Owner's active Subscription Plan override** (`subscriptionPlanId = activeSub.planId`)
4. **Global platform rule** (`listingId IS NULL AND ownerId IS NULL AND subscriptionPlanId IS NULL`)
5. **No rule active -> `null` (0% commission applied; never invented)**

## Historical Immutability & Auditability

- Each `OwnerEarningsLedger` entry stores `commissionConfigId`, `commissionAmountPaise`, and `commissionLabel` as an immutable snapshot at capture time.
- Updating or disabling a commission rule at `/admin/monetization` only applies to future captured payments and never recalculates historical completed bookings.
- Every rule creation and activation/deactivation toggle is recorded in `AdminAuditLog` (`COMMISSION_RULE_CREATED`, `COMMISSION_RULE_ACTIVATED`, `COMMISSION_RULE_DEACTIVATED`).
