# Referral & Rewards Program

## Lifecycle Flow

1. **Admin Configuration**: Program starts **inactive** (`ReferralProgramConfig.isActive = false`, `0` rewards). Admins configure reward points, minimum qualifying booking value, qualifying status (`COMPLETED` recommended), `requirePaidBooking`, `maxReferralsPerCustomer`, and expiry rules via `PATCH /api/v1/admin/referrals/config`.
2. **Code Provisioning**: Authenticated drivers automatically receive a unique code (`PQ...`) and share URL (`/login?ref=<code>`) via `GET /api/v1/referrals/me`.
3. **Attribution**: New drivers arriving via `?ref=<code>` (or typing a code in `AuthShell`) pass `referralCode` during `POST /api/v1/auth/email/verify-otp`. Attribution executes strictly when `isNewUser === true && intendedRole === 'CUSTOMER'`, creating a `PENDING` `ReferralTransaction`. **No rewards are granted on account creation.**
4. **Qualification & Idempotent Rewards**: When the referred driver's booking reaches the configured qualifying status and paid state, `ReferralService.evaluateAndRewardQualifyingBooking` locks the `ReferralTransaction` row (`FOR UPDATE`) and credits both referrer and referred accounts via idempotent `LoyaltyTransaction` keys (`referral:referrer:<id>`, `referral:referred:<id>`).
5. **Refund Reversal**: If the qualifying booking is fully refunded, `reverseReferralForRefundedBooking` reverses both parties' referral points and transitions the referral to `REVERSED`.

## Fraud Prevention

- **Self-referral blocked** (`REFERRAL_SELF_FORBIDDEN`): Rejects matching user ID or email and raises an advisory risk flag in Phase 6 `OperationalRiskService`.
- **Duplicate attribution blocked**: Unique constraint on `referral_transactions.referred_user_id`.
- **Velocity & cancelled-booking abuse checks**: High 24-hour signup velocity or repeated cancelled/no-show bookings (>=5 in 7 days) trigger `REJECTED_FRAUD` and raise an Admin risk flag.
- **Webhook/event replay safety**: Row lock + unique loyalty idempotency keys guarantee zero duplicate rewards.
