# Parqorbit Phase 6 – Operational Email & Real-Time Notifications

## Overview

Phase 6 extends the existing Parqorbit email infrastructure (Nodemailer + Mailpit in local development) and Socket.IO real-time service (`backend/src/modules/realtime/socket.service.ts`) to cover marketplace trust, verification, moderation, support, and dispute events.

## Email Notifications (`sendTrustOpsNotificationSafe`)

Implemented in `backend/src/modules/email/email.templates.ts` and `backend/src/modules/email/email.service.ts` with consistent **Parqorbit** branding, responsive HTML + plain-text fallback, and failure-safe execution (email delivery failures never roll back or corrupt committed database transactions).

Supported event types:
- **Owner Verification & Account Lifecycle:**
  - `OWNER_VERIFICATION_SUBMITTED`
  - `OWNER_APPROVED`
  - `OWNER_REJECTED`
  - `OWNER_INFO_REQUESTED`
  - `OWNER_DOCUMENT_REJECTED`
  - `OWNER_DOCUMENT_REPLACEMENT_REQUESTED`
  - `ACCOUNT_SUSPENDED`
  - `ACCOUNT_REACTIVATED`
- **Listing Moderation:**
  - `LISTING_APPROVED`
  - `LISTING_REJECTED`
  - `LISTING_CORRECTIONS_REQUESTED`
  - `LISTING_SUSPENDED`
  - `LISTING_REINSTATED`
- **Reviews & Reports:**
  - `REVIEW_SUBMITTED_OWNER`
  - `REVIEW_OWNER_REPLIED`
  - `REVIEW_MODERATED`
  - `ADMIN_REPORT_CREATED`
- **Support Tickets & Booking Disputes:**
  - `SUPPORT_TICKET_CREATED`
  - `SUPPORT_TICKET_REPLY` (strictly skipped when `isInternalNote === true`)
  - `SUPPORT_TICKET_RESOLVED`
  - `DISPUTE_OPENED`
  - `DISPUTE_UPDATED`
  - `DISPUTE_RESOLVED`

### Privacy Safeguards
- Private identity document contents and file bytes are **never** attached to or printed inside emails.
- Internal admin notes on support tickets and disputes are **never** sent to customers or owners.
- Reporter identities are **never** disclosed in notifications sent to reported parties.

## Real-Time Socket.IO Events (`emitTrustOpsEvent`)

Implemented in `backend/src/modules/realtime/socket.service.ts` and subscribed in `frontend/src/features/bookings/BookingRealtimeBridge.tsx`:

- **Authenticated Rooms:**
  - `user:<userId>` — Personal operational notifications (owner verification decisions, ticket/dispute updates, review alerts).
  - `admin:operations` — Joined **only** after JWT verification confirms `Role.ADMIN` on handshake.
- **Emitted Phase 6 Events:**
  - `owner.verification_updated`
  - `owner.document_reviewed`
  - `user.account_status_updated`
  - `listing.moderated`
  - `review.created`
  - `review.responded`
  - `review.moderated`
  - `report.created` / `report.updated`
  - `support.ticket_updated`
  - `dispute.created` / `dispute.updated` / `dispute.resolved`
  - `risk_flag.created`
- **Cache Revalidation:** Socket events are treated strictly as invalidation signals—not as authoritative state—triggering targeted RTK Query tag invalidations (`AdminOverview`, `AdminOwners`, `OwnerVerification`, `AdminCustomers`, `Reviews`, `AdminReports`, `SupportTickets`, `Disputes`, `RiskFlags`, `AuditLogs`) while degrading gracefully if WebSockets are unavailable.
