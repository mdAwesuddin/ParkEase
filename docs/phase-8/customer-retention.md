# Customer Retention, Notifications & Real-Time Engagement

## Notification Infrastructure

Phase 8 extends the existing **Nodemailer** (`EmailService` / `email.templates.ts`) and **Socket.IO** (`RealtimeService.emitGrowthEvent`) infrastructure without introducing unrelated messaging providers.

### Email Events Added
- `GROWTH_CAMPAIGN_ANNOUNCEMENT`: Opt-in campaign announcements with deduplication key `campaign:<campaignId>:user:<userId>`.
- `GROWTH_LOYALTY_EARNED`: Credited loyalty points confirmation (`loyalty-earn:<bookingId>`).
- `GROWTH_REFERRAL_REWARDED`: Referrer notification when invited driver completes qualifying booking (`ref-reward:referrer:<txId>`).
- `GROWTH_SUBSCRIPTION_UPDATED` & `GROWTH_SUBSCRIPTION_PAYMENT_FAILED`: Owner renewal and grace-period alerts (`sub-failed:<subId>:<paymentOrDate>`).

### Socket.IO Real-Time Growth Events
Emitted exclusively to authenticated `user:<userId>` or `admin:operations` rooms:
- `growth:loyalty_earned`
- `growth:referral_rewarded`
- `growth:campaign_announced`
- `growth:subscription_activated`
- `growth:subscription_renewed`
- `growth:subscription_payment_failed`
- `growth:promotion_activated`
- `growth:admin_alert`

Socket.IO events serve as UI refresh hints only; PostgreSQL remains the authoritative data source.

## Consent & Opt-Out Controls

- **Customer preferences (`CustomerProfile`)**: `marketingEmailsEnabled`, `promotionalAlertsEnabled` (editable at `/account` via `PATCH /api/v1/users/notification-preferences`).
- **Owner preferences (`OwnerProfile`)**: `subscriptionAlertsEnabled`, `campaignEmailsEnabled`.
- Opted-out users are strictly skipped by promotional campaign broadcasts and optional reward emails while essential transactional booking, payment, and security emails continue uninterrupted.
