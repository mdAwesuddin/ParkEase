# Parqorbit Phase 6 – Administrative Audit Logging

## Overview

Parqorbit maintains an append-only operational audit ledger (`AdminAuditLog` table, managed by `backend/src/modules/trust-ops/audit.service.ts`) that complements Phase 5's financial `PaymentAuditLog`.

## Recorded Administrative Actions

Every sensitive administrative action records an immutable row containing:
- `actorUserId` (reviewing administrator)
- `action` (e.g., `OWNER_APPROVED`, `OWNER_REJECTED`, `OWNER_INFO_REQUESTED`, `OWNER_DOCUMENT_REVIEWED`, `USER_SUSPENDED`, `USER_REACTIVATED`, `LISTING_APPROVED`, `LISTING_REJECTED`, `LISTING_CORRECTIONS_REQUESTED`, `LISTING_SUSPENDED`, `LISTING_REINSTATED`, `REVIEW_MODERATED`, `REPORT_UPDATED`, `SUPPORT_TICKET_ASSIGNED`, `SUPPORT_TICKET_RESOLVED`, `DISPUTE_RESOLVED`, `DISPUTE_DISMISSED`, `RISK_FLAG_REVIEWED`)
- `entityType` (`OWNER_PROFILE`, `OWNER_DOCUMENT`, `USER_ACCOUNT`, `PARKING_LISTING`, `CUSTOMER_REVIEW`, `MARKETPLACE_REPORT`, `SUPPORT_TICKET`, `BOOKING_DISPUTE`, `OPERATIONAL_RISK_FLAG`)
- `entityId` and optional human-readable `correlationId` (e.g., booking/ticket/dispute reference)
- `reason` (mandatory justification for rejections, suspensions, moderation, resolutions)
- `beforeStateJson` and `afterStateJson` snapshots
- `ipAddress`, `userAgent`, and `createdAt` timestamp

## Immutability & Sensitive Data Redaction

- **Append-Only Design:** There are **no** `PUT`, `PATCH`, or `DELETE` endpoints for `AdminAuditLog`, and `AdminAuditService` exposes only `record(...)` and `list(...)`.
- **Automatic Redaction (`redactAuditValue`):** Before persisting `beforeStateJson` / `afterStateJson`, `AdminAuditService` recursively strips or masks keys matching sensitive patterns (`password`, `secret`, `token`, `signature`, `otp`, `cookie`, `authorization`, `bankAccount`, `pan`, `aadhaar`, `taxId`, `ssn`, `keySecret`, `webhookSecret`). Sensitive identity documents and secrets are never copied into audit logs.
- **Transactional Integrity:** `AdminAuditService.record(entry, tx)` accepts an active Prisma transaction client so audit records commit atomically with the state change they document.

## Admin Audit Viewer (`/admin/audit-logs`)

Backed by `GET /api/v1/admin/audit-logs`:
- Filter by `action`, `entityType`, `entityId`, `actorUserId`, free-text search (`q`), and date range (`from`, `to`).
- Paginated chronologically (`createdAt DESC`) with expandable before/after JSON diff inspection.
