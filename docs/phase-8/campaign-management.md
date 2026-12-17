# Admin Campaign Management

## Overview

Administrators manage platform-wide growth campaigns at `/admin/campaigns` via `CampaignService` (`backend/src/modules/growth/campaign.service.ts`) and `/api/v1/admin/campaigns`.

### Supported Campaign Types (`GrowthCampaignType`)
- `COUPON`
- `REFERRAL`
- `LOYALTY`
- `FEATURED_LISTING`
- `OWNER_PROMOTION`
- `RETENTION_EMAIL`

### Lifecycle State Machine (`GrowthCampaignStatus`)
`DRAFT` -> `SCHEDULED` / `ACTIVE` -> `PAUSED` <-> `ACTIVE` -> `ENDED`

## Safety & Governance Controls

- **Date validation**: `endsAt` must be strictly after `startsAt`.
- **Budget cap protection**: Rejects lowering `budgetCapPaise` below `budgetSpentPaise`, blocks activating a budget-exhausted campaign, and increments `budgetSpentPaise` & `redemptionsCount` atomically when linked coupons are redeemed.
- **No duplicate or post-end transitions**: Prevents transitioning to the same status (`409`) or reactivating an `ENDED` campaign (`400`).
- **Opt-in audience dispatch**: Optional activation broadcasts (`notifyEligibleUsers: true`) check `CustomerProfile.marketingEmailsEnabled` / `OwnerProfile.campaignEmailsEnabled` before sending emails and deduplicate per `(campaignId, userId)`.
- **Audit trail**: Every campaign create, update, and lifecycle transition writes an `AdminAuditLog` record.
