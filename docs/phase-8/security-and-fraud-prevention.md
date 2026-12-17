# Security, Fraud Prevention & Financial Integrity

## Implemented Safeguards

1. **Zero Frontend Pricing Trust**: Strict Zod schemas on booking quotes and creation reject client-submitted prices, discounts, or payment statuses; coupons, owner promotions, and loyalty point values are always calculated server-side in integer paise.
2. **Atomic Concurrency Controls**: PostgreSQL `SELECT ... FOR UPDATE` row locks prevent race conditions on `coupons.current_redemptions`, `promotion_campaigns.current_usage` / `budget_spent_paise`, `referral_codes.total_signups`, `referral_transactions.status`, and `loyalty_accounts.points_balance`.
3. **Payment & Webhook Authenticity**:
   - Paid owner subscriptions and paid featured listings never activate on browser callbacks alone; both require timing-safe HMAC-SHA256 signature verification AND authoritative gateway capture confirmation via `fetchPayment`.
   - `POST /api/v1/payments/razorpay/subscription-webhook` executes before `express.json()` on exact raw bytes, verifies HMAC signatures, and deduplicates events via unique `x-razorpay-event-id`.
4. **Referral & Promotional Abuse Detection**:
   - Self-referrals (same user ID or email) are rejected (`400 REFERRAL_SELF_FORBIDDEN`) and raise an operational risk flag.
   - High 24-hour referral velocity (>=5 signups/24h), excessive coupon redemptions (>=5/24h), or repeated cancelled/no-show bookings (>=5/7d) raise advisory flags in Phase 6 `OperationalRiskService` without auto-banning accounts.
5. **Strict RBAC & Audit Trail**: All coupon, referral, loyalty, subscription plan, commission, featured package, and campaign configuration mutations require `ADMIN` role and append immutable `AdminAuditLog` records.
6. **Non-Cash Loyalty Isolation**: Loyalty accounts have zero withdrawal, transfer, or bank payout endpoints.
7. **Rate Limiting**: Dedicated `createGrowthRateLimiter` (`RATE_LIMIT_GROWTH_MAX`, default 60 req/15min per user/IP) protects validation, checkout, and promotional endpoints.
