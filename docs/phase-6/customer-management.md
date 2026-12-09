# Parqorbit Phase 6 – Admin Customer Management

## Overview

Customer Management enables administrators to inspect customer accounts, review booking/cancellation/payment/report history, and perform audited account suspensions or reactivations via `/admin/customers` and `/admin/customers/:customerId`.

## Customer Directory (`GET /api/v1/admin/customers`)

Backend-paginated, searchable, filterable, and sortable listing displaying:
- Customer full name, email, phone number
- Registration date and last activity
- Account status (`ACTIVE`, `SUSPENDED`, `DISABLED`)
- Booking metrics: total bookings, completed bookings, cancelled bookings
- Report count (reports filed against the customer)
- Filters: `q` (name/email/phone), `accountStatus`, `registeredFrom`, `registeredTo`, `sortBy`, `sortOrder`, `page`, `limit`.

## Customer 360° Detail (`GET /api/v1/admin/customers/:customerId`)

Displays:
- **Account & Profile:** name, email, phone, registration timestamp, last active timestamp, account status, active suspension reason if suspended.
- **Booking & Cancellation Summary:** total, active, completed, cancelled, expired bookings plus recent booking history (linking directly to `/admin/bookings/:id`).
- **Financial Summary (Read-Only):** total captured payments, pending payment obligations, and processed refunds (calculated from Phase 5 `PaymentRecord`, `PaymentObligation`, and `PaymentRefund` tables).
- **Trust & Operations Records:** support tickets, booking disputes, submitted/received abuse reports, and active operational risk flags.
- **Account Action History:** complete chronological `UserAccountAction` trail.

## Administrative Actions

- **Suspend Customer (`POST /api/v1/admin/customers/:customerId/suspend`):**
  - Requires mandatory `reason`.
  - Sets `User.accountStatus = SUSPENDED`, revokes active refresh sessions, records `UserAccountAction` and `AdminAuditLog`, and notifies the customer by email.
  - Preserves all historical bookings, payments, and audit data (zero destructive deletion).
  - Returns count of any active/upcoming bookings so operations can handle them explicitly rather than silently discarding customer records.
- **Reactivate Customer (`POST /api/v1/admin/customers/:customerId/reactivate`):**
  - Requires mandatory `reason`.
  - Restores `User.accountStatus = ACTIVE`, logs `UserAccountAction` + `AdminAuditLog`, and emails the customer.

## Financial Boundary Enforcement
The Admin Customer Management UI and endpoints are strictly read-only with respect to payments and refunds. Administrators cannot manipulate payment statuses directly; all refund operations must go through the Phase 5 `RefundService` (either from `/admin/payments`, `/admin/refunds`, or `/admin/disputes/:disputeId`).
