# Parqorbit Phase 6 – Admin Portal Architecture

## Overview

The Parqorbit Admin Portal uses a single unified shell component (`frontend/src/components/layout/AdminLayout.tsx`) wrapped behind `ProtectedRoute` (`allowedRoles={['ADMIN']}`). No Admin login link is exposed in public navigation (`Navbar` or `Footer`); administrators authenticate exclusively at the dedicated hidden route `/admin/login`.

## Unified Navigation Structure

`AdminLayout` renders a persistent desktop sidebar (`lg:flex`) and an accessible responsive mobile drawer on smaller viewports, organized into 6 operational groups with live active-route highlighting:

| Group | Route | Screen | Phase |
| --- | --- | --- | --- |
| **Dashboard** | `/admin/portal` | Overview & Operational Analytics (date-range filter: `7d`, `30d`, `90d`, `all`) | Phase 2 + 6 |
| **User Management** | `/admin/customers` | Customer Directory & Search/Filter | Phase 6 |
| **User Management** | `/admin/customers/:customerId` | Customer 360° Detail & Suspend/Reactivate | Phase 6 |
| **User Management** | `/admin/owners` | Owner Directory & Search/Filter | Phase 6 |
| **User Management** | `/admin/owners/verification` | Owner Verification Queue (tabbed by status) | Phase 6 |
| **User Management** | `/admin/owners/:ownerId` | Owner Profile, Documents, Marketplace & Financials | Phase 6 |
| **User Management** | `/admin/owners/:ownerId/verification` | Focused Owner Verification Review View | Phase 6 |
| **Marketplace** | `/admin/listings` | Parking Listings & Moderation Queue | Phase 3 + 6 |
| **Marketplace** | `/admin/listings/:id` | Listing Review, Request Corrections & Reinstate | Phase 3 + 6 |
| **Marketplace** | `/admin/reviews` | Reviews & Owner Responses Moderation | Phase 6 |
| **Marketplace** | `/admin/reports` | Unified Abuse & Marketplace Reports | Phase 6 |
| **Operations** | `/admin/bookings` | Platform Bookings Directory | Phase 4 |
| **Operations** | `/admin/bookings/:id` | Booking & Parking Session Detail | Phase 4 |
| **Operations** | `/admin/support` | Customer & Owner Support Desk | Phase 6 |
| **Operations** | `/admin/disputes` | Booking Disputes Queue | Phase 6 |
| **Operations** | `/admin/disputes/:disputeId` | Dispute Evidence, Payments & Refund Resolution | Phase 6 |
| **Financials** | `/admin/payments` | Platform Payments Ledger | Phase 5 |
| **Financials** | `/admin/refunds` | Razorpay Refunds Queue | Phase 5 |
| **Financials** | `/admin/settlements` | Owner Earnings & Route Settlements | Phase 5 |
| **Financials** | `/admin/reconciliation` | Payment Reconciliation & Exceptions | Phase 5 |
| **Administration** | `/admin/risk-flags` | Advisory Operational Risk Flags | Phase 6 |
| **Administration** | `/admin/audit-logs` | Append-Only Admin Audit Trail | Phase 6 |

## Overview Dashboard Analytics (`GET /api/v1/admin/overview`)

`AdminPortalPage.tsx` consumes a single consolidated backend endpoint (`GET /api/v1/admin/overview?range=30d`) returning real database aggregates across 6 domains:
1. **Customers:** total, active, suspended, new registrations in selected window.
2. **Owners:** total, pending verification, information requested, approved, rejected, suspended accounts.
3. **Marketplace:** total listings, pending review, approved, suspended, published reviews, reported reviews, open abuse reports.
4. **Bookings:** total, active sessions, completed, cancelled, disputes open.
5. **Payments:** total captured INR volume (formatted from integer paise), pending payment obligations, processed refunds total, unresolved reconciliation exceptions.
6. **Trust & Operations:** open support tickets, waiting-for-support tickets, open disputes, active risk flags, recent audit actions, and quick action queue counters.

## Security & Authorization
- All Admin API routes under `/api/v1/admin/*` require valid JWT authentication (`authenticate`) AND `authorize(Role.ADMIN)` which verifies live database `AccountStatus.ACTIVE` and `Role.ADMIN`.
- `CUSTOMER` and `OWNER` tokens receive `403 FORBIDDEN` on every Admin endpoint.
- Real-time Admin updates use the dedicated authenticated Socket.IO room `admin:operations`, which verifies `Role.ADMIN` on handshake before joining.
