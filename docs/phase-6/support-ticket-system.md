# Parqorbit Phase 6 – Support Ticket System

## Overview

Customers and Owners can open, track, reply to, and upload private supporting attachments for support tickets via `/support` (Customers) and `/owner/support` (Owners), while Administrators manage the full desk at `/admin/support`.

## Ticket Categories, Priorities & Lifecycle

- **Categories (`SupportTicketCategory`):** `BOOKING_ISSUE`, `PAYMENT_ISSUE`, `REFUND_ISSUE`, `PARKING_LOCATION_ISSUE`, `OWNER_ISSUE`, `CUSTOMER_ISSUE`, `VERIFICATION_ISSUE`, `TECHNICAL_ISSUE`, `OTHER`.
- **Priorities (`SupportTicketPriority`):** `LOW`, `MEDIUM`, `HIGH`, `URGENT`.
- **Status Workflow (`SupportTicketStatus`):**
  - `OPEN` → Newly created ticket.
  - `IN_PROGRESS` → Assigned/triaged by an administrator.
  - `WAITING_FOR_USER` → Admin replied publicly and awaits customer/owner response.
  - `WAITING_FOR_SUPPORT` → Customer/owner replied and awaits admin follow-up.
  - `RESOLVED` → Admin resolved with resolution summary.
  - `CLOSED` → Ticket closed (can be reopened by admin where policy permits).

## Strict Internal Note Isolation

Support conversations support three message types inside `SupportTicketMessage`:
1. Customer/Owner messages (`isInternalNote: false`).
2. Public Admin replies (`isInternalNote: false`).
3. **Internal Admin Notes (`isInternalNote: true`):**
   - Strictly filtered out at the database query layer (`where: { isInternalNote: false }`) for all non-Admin callers (`GET /api/v1/support/tickets/:ticketId`).
   - Never emailed to customers or owners and never broadcast to customer/owner Socket.IO rooms.
   - Clearly badged as `Internal Note` in `/admin/support`.

## Ownership & Private Attachments

- Customers and owners can only view, reply to, or upload attachments on tickets they created (`ticket.creatorUserId === req.auth.userId`). Unauthorized attempts return `403 FORBIDDEN`.
- Optional `bookingId` linkage validates that the user is actually the customer or listing owner for that booking.
- Supporting files uploaded via `POST /api/v1/support/tickets/:ticketId/attachments` are stored in `LocalPrivateDiskStorageProvider` under `support-attachments/<ticketId>/` with magic-byte validation (`PDF`, `JPEG`, `PNG`, `WEBP`) and downloaded strictly through `GET /api/v1/support/attachments/:attachmentId` after ownership/admin verification.
- Protected by `createSupportRateLimiter` to prevent ticket/attachment spam.
