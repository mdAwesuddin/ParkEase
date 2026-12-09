# Parqorbit Phase 6 – Owner Account Management

## Overview

Admin Owner Management provides complete visibility and governance over parking-space owners across `/admin/owners`, `/admin/owners/:ownerId`, `/admin/owners/verification`, and `/admin/owners/:ownerId/verification`.

## Directory Capabilities (`GET /api/v1/admin/owners`)

Backend-driven search, filtering, sorting, and pagination (never client-side full-table fetching):
- **Search (`q`):** Matches owner full name, user email, business email, phone/business phone, or business name (case-insensitive).
- **Filters:**
  - `verificationStatus` (`INCOMPLETE`, `PENDING_REVIEW`, `INFORMATION_REQUESTED`, `APPROVED`, `REJECTED`)
  - `accountStatus` (`ACTIVE`, `SUSPENDED`, `DISABLED`)
  - `registeredFrom` / `registeredTo` (ISO date range)
- **Sorting (`sortBy`, `sortOrder`):** `createdAt`, `businessName`, `lastActiveAt`, `verificationStatus`.
- **Aggregated Columns:** Owner name, email, phone, business name, registration date, verification status, account status, parking listing count, booking count, and last activity timestamp.

## Owner 360° Detail (`GET /api/v1/admin/owners/:ownerId`)

Consolidates into a single authorized response:
1. **Personal Information:** name, email, email verification state, phone, registration date, account status, suspension timestamp & reason, last activity.
2. **Business Information:** business name, business type, business email/phone, full business address, business registration number, tax ID.
3. **Verification Information:** current verification status, versioned submissions, uploaded private documents (with admin review controls & secure preview/download), and chronological verification review history.
4. **Marketplace Summary:** total/approved/pending/rejected/suspended listings, booking count, completed parking sessions, pending payment obligations, gross/net owner earnings & settlement totals (from Phase 5 ledger).
5. **Account Action History:** chronological `UserAccountAction` records (all suspensions and reactivations with actor admin, reason, and timestamp).

## Account Suspension & Reactivation Policy

Account suspension is strictly separate from verification status — an `APPROVED` owner can be suspended for policy or safety violations, and later reactivated without losing historical data.

### Suspending an Owner (`POST /api/v1/admin/owners/:ownerId/suspend`)
- Requires a mandatory `reason` (min 5 characters).
- Atomically in a database transaction:
  1. Updates `User.accountStatus = SUSPENDED`, `suspendedAt`, `suspensionReason`.
  2. Revokes active refresh tokens so existing sessions cannot silently refresh.
  3. Sets `acceptingBookings = false` on all of the owner's parking listings so **no new bookings** can be placed.
  4. Records a `UserAccountAction` (`SUSPENDED`) and an append-only `AdminAuditLog` entry.
- **Preservation of Existing Confirmed Bookings:** Existing confirmed or active customer reservations are **never silently deleted or auto-cancelled**. The API computes `activeFutureBookingsCount` and returns an explicit `operationalNotice` alerting the admin to coordinate affected bookings/refunds via `/admin/bookings` and Phase 5 `RefundService`.
- **Live Access Enforcement:** `authorize.ts` verifies `user.accountStatus === ACTIVE` against the database on every protected request, immediately blocking suspended owners (`403 ACCOUNT_INACTIVE`) from creating listings, publishing listings, or performing check-in/out operations.

### Reactivating an Owner (`POST /api/v1/admin/owners/:ownerId/reactivate`)
- Requires a mandatory reactivation `reason`.
- Restores `User.accountStatus = ACTIVE`, clears `suspendedAt` / `suspensionReason`, records `UserAccountAction` (`REACTIVATED`) and `AdminAuditLog`, and sends a Parqorbit reactivation email notification.
- Previously disabled `acceptingBookings` flags on approved listings can be restored or reviewed intentionally by operations.
