# Growth Analytics & Business Intelligence

## Backend-Aggregated Endpoints

All business metrics are aggregated in PostgreSQL via `GrowthAnalyticsService` (`backend/src/modules/growth/growthAnalytics.service.ts`) — never calculated client-side:
- `GET /api/v1/admin/growth/overview` (supports `dateFrom`, `dateTo`, `city`, and `format=csv` export)
- `GET /api/v1/admin/growth/acquisition`
- `GET /api/v1/admin/growth/revenue`
- `GET /api/v1/admin/growth/referrals`
- `GET /api/v1/admin/growth/subscriptions`
- `GET /api/v1/owners/growth/overview`

## Authoritative Financial Definitions

| Metric | Authoritative Source |
| --- | --- |
| Captured Customer Payments | `PaymentRecord` where `attemptStatus = CAPTURED` (excludes `CREATED`, `AUTHORIZED`, `FAILED`) |
| Processed Refunds | `PaymentRefund` where `status = PROCESSED` |
| Refund-Adjusted Booking Volume | `max(0, capturedCustomerPaymentsPaise - processedRefundsPaise)` |
| Platform Commission Revenue | `OwnerEarningsLedger.commissionAmountPaise` |
| Owner Net Earnings | `OwnerEarningsLedger.netEarningsPaise` |
| Subscription Revenue | `SubscriptionPayment` where `status = CAPTURED` |
| Featured Visibility Revenue | `FeaturedListing` where `fundedBySubscriptionEntitlement = false`, `amountPaise > 0`, `razorpayPaymentId IS NOT NULL` |
| Pending Payment Obligations | `PaymentObligation` where `status = PAYMENT_DUE` (`dueAmountPaise`) |
| Promotional Discounts Granted | Sum of applied `CouponRedemption` + `PromotionRedemption` discounts (tracked separately from cash refunds) |

## CSV Export Safety

`buildCsvDocument` neutralizes spreadsheet formula injection prefixes (`=`, `+`, `-`, `@`, tab, CR) before escaping quotes and commas.
