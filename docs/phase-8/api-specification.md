# Phase 8 API Specification

All JSON endpoints follow the uniform Parqorbit envelope `{ "success": true, "data": { ... } }` or `{ "success": false, "error": { "code": "...", "message": "..." } }`.

## Public & Customer Endpoints

| Method | Path | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/coupons/available` | Optional | List eligible active coupons (optional `listingId`, `city`, `vehicleType`) |
| `POST` | `/api/v1/coupons/validate` | `CUSTOMER` | Validate coupon code & compute authoritative discount |
| `GET` | `/api/v1/campaigns/active` | Public | List active public marketplace campaigns |
| `POST` | `/api/v1/featured-listings/:id/click` | Public | Increment click engagement counter on active featured placement |
| `GET` | `/api/v1/referrals/me` | `CUSTOMER` | Customer referral code, share URL, stats & recent referrals |
| `GET` | `/api/v1/referrals/history` | `CUSTOMER` | Paginated referral transaction history |
| `POST` | `/api/v1/referrals/validate` | Optional | Validate referral code before registration |
| `GET` | `/api/v1/loyalty/me` | `CUSTOMER` | Loyalty points balance, tier progress & non-cash terms |
| `GET` | `/api/v1/loyalty/transactions` | `CUSTOMER` | Paginated loyalty ledger |
| `POST` | `/api/v1/loyalty/preview-redemption` | `CUSTOMER` | Server-authoritative redemption discount preview |
| `GET` | `/api/v1/subscriptions/plans` | Public | Active owner subscription plan catalog |
| `GET` | `/api/v1/seo/cities` | Public | Cities with >=1 approved listing |
| `GET` | `/api/v1/seo/cities/:citySlug` | Public | Approved listings for city landing page (`404` if empty) |
| `GET` | `/api/v1/seo/sitemap.xml` | Public | Dynamic XML sitemap of live approved listings & cities |
| `GET` | `/api/v1/users/notification-preferences` | Authenticated | Read promotional/subscription email consent preferences |
| `PATCH` | `/api/v1/users/notification-preferences` | Authenticated | Update opt-in / opt-out preferences |

## Owner Endpoints (`OWNER`)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/owners/subscription` | Current subscription, entitlements, usage, recent invoices |
| `POST` | `/api/v1/owners/subscription/checkout` | Activate free/trial plan or initiate Razorpay checkout |
| `POST` | `/api/v1/owners/subscription/verify` | Verify HMAC signature & gateway capture before activating |
| `POST` | `/api/v1/owners/subscription/change-plan` | Upgrade or downgrade subscription plan |
| `POST` | `/api/v1/owners/subscription/cancel` | Cancel renewal at period end or immediately |
| `GET` | `/api/v1/owners/subscription/history` | Paginated subscription & payment history |
| `GET/POST` | `/api/v1/owners/promotions` | List or create owner promotional campaigns |
| `PATCH` | `/api/v1/owners/promotions/:id` | Update/pause/resume owner promotional campaign |
| `GET/POST` | `/api/v1/owners/featured-listings` | List packages/placements or initiate featured placement |
| `POST` | `/api/v1/owners/featured-listings/verify` | Verify Razorpay order payment before activating featured placement |
| `GET` | `/api/v1/owners/growth/overview` | Owner promotions, featured CTR & Phase 5 net earnings summary |

## Webhooks

| Method | Path | Verification |
| --- | --- | --- |
| `POST` | `/api/v1/payments/razorpay/subscription-webhook` | Raw-body HMAC-SHA256 (`x-razorpay-signature`) + `x-razorpay-event-id` DB deduplication |

## Admin Endpoints (`ADMIN`)

- **Coupons**: `GET/POST /api/v1/admin/coupons`, `PATCH /api/v1/admin/coupons/:id`, `POST /api/v1/admin/coupons/:id/activate`, `POST /api/v1/admin/coupons/:id/deactivate`
- **Referrals**: `GET /api/v1/admin/referrals`, `PATCH /api/v1/admin/referrals/config`
- **Loyalty**: `GET /api/v1/admin/loyalty`, `PATCH /api/v1/admin/loyalty/config`, `POST /api/v1/admin/loyalty/adjust`
- **Subscriptions**: `GET/POST /api/v1/admin/subscriptions/plans`, `PATCH /api/v1/admin/subscriptions/plans/:id`, `GET /api/v1/admin/subscriptions`
- **Scoped Commissions**: `GET/POST /api/v1/admin/monetization/commissions`, `PATCH /api/v1/admin/monetization/commissions/:id/toggle`
- **Owner Promotions Moderation**: `GET /api/v1/admin/promotions`, `POST /api/v1/admin/promotions/:id/disable`
- **Featured Packages & Moderation**: `GET/POST /api/v1/admin/featured-packages`, `PATCH /api/v1/admin/featured-packages/:id`, `GET /api/v1/admin/featured-listings`, `POST /api/v1/admin/featured-listings/:id/moderate`
- **Campaigns**: `GET/POST /api/v1/admin/campaigns`, `PATCH /api/v1/admin/campaigns/:id`, `POST /api/v1/admin/campaigns/:id/transition`
- **Growth BI**: `GET /api/v1/admin/growth/{overview,acquisition,revenue,referrals,subscriptions}` (`?dateFrom&dateTo&city&format=csv`)
