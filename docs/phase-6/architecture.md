# Parqorbit Phase 6 – Marketplace Trust & Operations Architecture

## Overview

Phase 6 introduces marketplace trust, verification, moderation, customer support, booking disputes, advisory operational risk monitoring, and centralized administrative operations for **Parqorbit** on top of Phases 1–5 without duplicating or breaking earlier functionality.

```mermaid
flowchart TB
  subgraph Clients["Frontend Portals (React + RTK Query)"]
    Cust["Customer Portal\n(/parking/:id, /bookings/:id, /support, /support/disputes)"]
    Own["Owner Portal\n(/owner/onboarding, /owner/reviews, /owner/support)"]
    Adm["Unified Admin Portal\n(AdminLayout: /admin/portal, /admin/owners/*, /admin/customers/*, /admin/reviews, /admin/reports, /admin/support, /admin/disputes, /admin/risk-flags, /admin/audit-logs)"]
  end

  subgraph Backend["Node.js + Express + TypeScript Backend"]
    OM["OwnerAndCustomerManagementService\n(Owner verification, private docs, account suspension)"]
    RR["ReviewsAndReportsService\n(Verified reviews, owner responses, reports)"]
    SD["SupportAndDisputesService\n(Tickets, internal notes, booking disputes)"]
    ALM["AdminListingsService (Phase 3 extended)\n(Request corrections, reinstate, suspension guards)"]
    REF["RefundService (Phase 5 reused)\n(Provider-verified Razorpay refunds)"]
    AUD["AdminAuditService\n(Append-only redacted audit logs)"]
    RSK["OperationalRiskService\n(Configurable rules-based advisory flags)"]
    PDS["PrivateDocumentStorageProvider\n(Local private disk, magic-byte check, NoopDocumentScanner hook)"]
    NOTIF["EmailService (Nodemailer/Mailpit) + RealtimeService (Socket.IO)"]
  end

  subgraph Storage["Data & Private Storage"]
    PG[("PostgreSQL + PostGIS\n(17 additive Phase 6 tables)")]
    DISK["Private Document Root\n(PRIVATE_UPLOAD_DIR — NOT static-mounted)"]
  end

  Clients -->|REST + JWT + CSRF| Backend
  Clients <-->|Authenticated Socket.IO| NOTIF
  SD -->|Authorized refunds only| REF
  OM --> PDS
  SD --> PDS
  OM & RR & SD & ALM --> AUD
  OM & RR & SD --> RSK
  OM & RR & SD & ALM --> NOTIF
  Backend --> PG
  PDS --> DISK
```

## Module Layout

### Backend (`backend/src/modules/trust-ops/` & supporting modules)
- `backend/src/modules/media/privateDocument.storage.ts` — `PrivateDocumentStorageProvider` abstraction, `LocalPrivateDiskStorageProvider`, magic-byte validation (`PDF`, `JPEG`, `PNG`, `WEBP`), path traversal defense, and `NoopDocumentScanner` integration hook.
- `backend/src/modules/trust-ops/audit.service.ts` — Append-only `AdminAuditService` with sensitive-field redaction.
- `backend/src/modules/trust-ops/risk.service.ts` — Configurable rules-based `OperationalRiskService` (strictly advisory; never auto-bans users).
- `backend/src/modules/trust-ops/ownerManagement.service.ts` — Complete owner verification queue, document review, owner/customer directories, detail views, audited account suspension/reactivation, and Admin Portal operational overview analytics.
- `backend/src/modules/trust-ops/reviewsAndReports.service.ts` — Completed-booking verified reviews, listing rating summary computation, single owner responses, review moderation, and unified marketplace abuse reports.
- `backend/src/modules/trust-ops/supportAndDisputes.service.ts` — Customer/Owner support tickets with strictly isolated admin internal notes, private attachments, and booking disputes linked to Phase 4 sessions and Phase 5 `RefundService`.
- `backend/src/modules/trust-ops/trustOps.validators.ts` — Centralized Zod validation schemas and helper formatters.
- `backend/src/modules/trust-ops/trustOps.routes.ts` — Express routers mounted in `backend/src/app.ts` with RBAC, rate limiters, and secure private document streaming.
- Extended existing modules: `backend/src/modules/admin/adminListings.service.ts`, `backend/src/modules/admin/admin.routes.ts`, `backend/src/modules/owners/owners.routes.ts`, `backend/src/modules/email/email.templates.ts`, `backend/src/modules/email/email.service.ts`, and `backend/src/modules/realtime/socket.service.ts`.

### Frontend (`frontend/src/`)
- `frontend/src/components/layout/AdminLayout.tsx` — Unified responsive sidebar + mobile drawer shell used across every Admin screen.
- `frontend/src/features/trustOps/` — TypeScript types (`trustOpsTypes.ts`), RTK Query endpoints (`trustOpsApi.ts`), shared UI components (`TrustOpsComponents.tsx`, `BookingTrustActions.tsx`, `ListingReviewsSection.tsx`), and unit tests (`TrustOpsPortals.test.tsx`).
- Pages added/enhanced across Admin (`/admin/*`), Owner (`/owner/onboarding`, `/owner/reviews`, `/owner/support`), Customer (`/support`, `/support/disputes`, `/bookings/:id`), and Public discovery (`/parking/:id`).

## Design Principles Enforced
1. **Strict Reuse of Phases 1–5:** Existing auth (`authenticate`, `authorize`), PostGIS listing moderation (`AdminListingsService`), booking/session models, and Razorpay `RefundService` are reused rather than duplicated.
2. **Financial Integrity:** Neither Admin Disputes nor Customer Management can mutate `PaymentRecord` statuses directly; authorized dispute refunds strictly invoke Phase 5 `RefundService.initiateRefund`.
3. **Separation of Concerns:** Owner verification status (`OwnerVerificationStatus`) is completely separate from account status (`AccountStatus`), and customer-facing support messages are physically filtered from `isInternalNote: true` records.
4. **Deferred Scope Honesty:** Production cloud storage/deployment and antivirus scanning (`NoopDocumentScanner`) are explicitly documented as deferred rather than simulated.
