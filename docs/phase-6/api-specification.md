# Parqorbit Phase 6 – REST API Specification

All endpoints use the standard Parqorbit JSON envelope:
- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`
- Authenticated mutations require `Authorization: Bearer <accessToken>` and CSRF protection when cookie-backed.

## 1. Admin Overview & Operational Analytics (`ADMIN`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/overview?range=7d\|30d\|90d\|all` | Consolidated dashboard metrics across Customers, Owners, Marketplace, Bookings, Payments, and Trust & Operations |

## 2. Owner Verification & Private Documents (`OWNER` & `ADMIN`)
| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/owners/verification` | `OWNER` | Fetch current owner profile, required doc categories, uploaded documents, and review history |
| `POST` | `/api/v1/owners/verification/documents` | `OWNER` | Multipart upload (`file`, `category`, optional `replacesDocumentId`) with magic-byte validation |
| `GET` | `/api/v1/owners/verification/documents/:documentId/download` | `OWNER` | Authorized private download/preview of owner's own document |
| `POST` | `/api/v1/owners/verification/submit` | `OWNER` | Submit/resubmit profile + documents for admin verification (`PENDING_REVIEW`) |
| `GET` | `/api/v1/admin/owners` | `ADMIN` | Paginated owner directory with search (`q`), status filters, date filters, and sorting |
| `GET` | `/api/v1/admin/owners/verification-queue` | `ADMIN` | Dedicated verification queue grouped by status tabs |
| `GET` | `/api/v1/admin/owners/:ownerId` | `ADMIN` | Full 360° owner detail (personal, business, verification, docs, listings, bookings, earnings, account actions) |
| `POST` | `/api/v1/admin/owners/:ownerId/approve` | `ADMIN` | Validate profile & required documents and approve owner |
| `POST` | `/api/v1/admin/owners/:ownerId/reject` | `ADMIN` | Reject owner with mandatory `reason` |
| `POST` | `/api/v1/admin/owners/:ownerId/request-information` | `ADMIN` | Request additional info with mandatory `message` (`INFORMATION_REQUESTED`) |
| `POST` | `/api/v1/admin/owners/:ownerId/suspend` | `ADMIN` | Suspend owner account with mandatory `reason`; disables new bookings while preserving confirmed bookings |
| `POST` | `/api/v1/admin/owners/:ownerId/reactivate` | `ADMIN` | Reactivate suspended owner with mandatory `reason` |
| `POST` | `/api/v1/admin/owners/documents/:documentId/review` | `ADMIN` | Approve, Reject, or Request Replacement on a specific private document |
| `GET` | `/api/v1/admin/owners/documents/:documentId/download` | `ADMIN` | Authorized private preview (`?preview=true`) or attachment download |

## 3. Admin Customer Management (`ADMIN`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/customers` | Paginated customer directory with search, status/date filters, booking/report metrics |
| `GET` | `/api/v1/admin/customers/:customerId` | Full customer detail (bookings, cancellations, read-only payment/refund summary, tickets, disputes, reports, account history) |
| `POST` | `/api/v1/admin/customers/:customerId/suspend` | Audited customer suspension with mandatory `reason` |
| `POST` | `/api/v1/admin/customers/:customerId/reactivate` | Audited customer reactivation with mandatory `reason` |

## 4. Enhanced Admin Parking Listing Moderation (`ADMIN`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/v1/admin/parking-listings/:id/approve` | Approves listing (enforces owner `APPROVED` + `ACTIVE`) |
| `POST` | `/api/v1/admin/parking-listings/:id/reject` | Rejects listing with mandatory `reason` |
| `POST` | `/api/v1/admin/parking-listings/:id/request-corrections` | Requests targeted corrections with mandatory `reason` |
| `POST` | `/api/v1/admin/parking-listings/:id/suspend` | Suspends listing while preserving existing bookings and returning affected booking count |
| `POST` | `/api/v1/admin/parking-listings/:id/reinstate` | Reinstates suspended listing with mandatory `reason` |

## 5. Reviews, Owner Responses & Review Moderation
| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/reviews?listingId=...` | Public | Published reviews + live backend `ratingSummary` |
| `POST` | `/api/v1/bookings/:bookingId/review` | `CUSTOMER` | Submit verified review for completed booking |
| `GET` | `/api/v1/reviews/mine` | `CUSTOMER` | Customer's submitted review history |
| `PATCH` | `/api/v1/reviews/:reviewId` | `CUSTOMER` | Edit own review within `REVIEW_EDIT_WINDOW_HOURS` |
| `GET` | `/api/v1/owners/reviews` | `OWNER` | Reviews across owner's listings |
| `POST` | `/api/v1/owners/reviews/:reviewId/response` | `OWNER` | Single official owner response |
| `GET` | `/api/v1/admin/reviews` | `ADMIN` | Moderation queue (filter by status, `reportedOnly`, listing, search) |
| `POST` | `/api/v1/admin/reviews/:reviewId/moderate` | `ADMIN` | Moderate `REVIEW` or `OWNER_RESPONSE` (`PUBLISHED`, `HIDDEN`, `REJECTED`) with mandatory `reason` |

## 6. Reporting & Abuse Management
| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/reports` | Authenticated | Submit rate-limited, duplicate-throttled abuse report (reporter kept private) |
| `GET` | `/api/v1/admin/reports` | `ADMIN` | Paginated abuse reports queue |
| `PATCH` | `/api/v1/admin/reports/:reportId` | `ADMIN` | Update status (`UNDER_REVIEW`, `ESCALATED`, `RESOLVED`, `DISMISSED`), assign, add notes |

## 7. Support Tickets
| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/support/tickets` | `CUSTOMER` / `OWNER` | Create support ticket (optional `bookingId`) |
| `GET` | `/api/v1/support/tickets` | `CUSTOMER` / `OWNER` | List own tickets |
| `GET` | `/api/v1/support/tickets/:ticketId` | `CUSTOMER` / `OWNER` | Ticket detail (internal admin notes strictly excluded) |
| `POST` | `/api/v1/support/tickets/:ticketId/messages` | `CUSTOMER` / `OWNER` | Reply to own ticket |
| `POST` | `/api/v1/support/tickets/:ticketId/attachments` | `CUSTOMER` / `OWNER` / `ADMIN` | Upload private attachment |
| `GET` | `/api/v1/support/attachments/:attachmentId` | Participant / `ADMIN` | Download private attachment |
| `GET` | `/api/v1/admin/support/tickets` | `ADMIN` | Full support desk queue |
| `GET` | `/api/v1/admin/support/tickets/:ticketId` | `ADMIN` | Full ticket detail including internal admin notes |
| `PATCH` | `/api/v1/admin/support/tickets/:ticketId/assign` | `ADMIN` | Assign ticket & adjust priority |
| `POST` | `/api/v1/admin/support/tickets/:ticketId/reply` | `ADMIN` | Post public reply OR internal admin note (`isInternalNote: true`) |
| `POST` | `/api/v1/admin/support/tickets/:ticketId/resolve` | `ADMIN` | Resolve, close, or reopen ticket |

## 8. Booking Disputes
| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/bookings/:bookingId/disputes` | `CUSTOMER` / `OWNER` | Open dispute against a booking you participated in |
| `GET` | `/api/v1/disputes` | `CUSTOMER` / `OWNER` | List own disputes |
| `GET` | `/api/v1/disputes/:disputeId` | Participant | Dispute detail (internal notes hidden) |
| `POST` | `/api/v1/disputes/:disputeId/messages` | Participant | Post participant message |
| `POST` | `/api/v1/disputes/:disputeId/evidence` | Participant / `ADMIN` | Upload private evidence file |
| `GET` | `/api/v1/disputes/evidence/:evidenceId` | Participant / `ADMIN` | Authorized evidence download |
| `GET` | `/api/v1/admin/disputes` | `ADMIN` | Admin disputes queue |
| `GET` | `/api/v1/admin/disputes/:disputeId` | `ADMIN` | Full dispute view + Phase 4 session + Phase 5 payments/obligations/refunds |
| `POST` | `/api/v1/admin/disputes/:disputeId/messages` | `ADMIN` | Public message or internal note + status transition |
| `POST` | `/api/v1/admin/disputes/:disputeId/resolve` | `ADMIN` | Resolve/dismiss dispute; optional refund strictly delegates to Phase 5 `RefundService` |

## 9. Advisory Risk Flags & Append-Only Audit Logs (`ADMIN`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/v1/admin/operational-risk-flags` | List advisory risk flags with filters |
| `POST` | `/api/v1/admin/operational-risk-flags/evaluate` | Run on-demand rules-based risk evaluation sweep |
| `PATCH` | `/api/v1/admin/operational-risk-flags/:flagId` | Mark flag `REVIEWED`, `DISMISSED`, or `ACTION_TAKEN` with mandatory notes |
| `GET` | `/api/v1/admin/audit-logs` | Query append-only, redacted administrative audit logs |
