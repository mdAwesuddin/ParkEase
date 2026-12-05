# ParkEase – Phase 3 UI Screens, Workflows & Permissions Matrix

---

## 1. Implemented Frontend Routes

| Route | Access Role | Linked From | Purpose |
| :--- | :--- | :--- | :--- |
| `/` | Public | Header Logo / Home | Preserved Phase 1 Landing Page; search bar navigates to `/search` with query parameters. |
| `/search` | Public | Navbar (`Find Parking`), Landing Search Bar | Live PostGIS parking discovery with destination/current-location search, radius, filters, sorting, desktop split Leaflet+OSM map, and mobile List/Map switcher. |
| `/parking/:id` | Public | Search Result Cards | Full Parking Detail Page with gallery, Leaflet facility + entrance map, capacities (explicitly labeled owner-configured), pricing schedule, operating hours, amenities, rules, operator business name, and disabled Phase 4 booking CTA. |
| `/owner/listings` | `OWNER` | Navbar (`My Listings`), `/owner/onboarding` | Owner Parking Overview (status KPI cards), filter pills, rejection/suspension banners, edit/submit/delete actions. |
| `/owner/listings/new` | `OWNER` | `/owner/listings` | Guided 6-step Create Parking Listing Wizard (Basics, Address & Map/Entrance Pin, Capacities, Pricing, Amenities & Hours, Photos & Submit). |
| `/owner/listings/:id/edit` | `OWNER` | `/owner/listings` | Edit existing listing draft, fix rejected listing and resubmit, or update approved listing (displays controlled-resubmission notice). |
| `/admin/portal` | `ADMIN` | `/admin/login` only (never publicly linked) | Admin overview showing user, owner review, pending listing, and approved listing counts with CTA to `/admin/listings`. |
| `/admin/listings` | `ADMIN` | `/admin/portal` only | Admin Parking Moderation Queue with status KPIs, tabs (`Pending Review`, `Approved`, `Rejected`, `Suspended`, `Drafts`, `All`), and search. |
| `/admin/listings/:id` | `ADMIN` | `/admin/listings` | Admin Listing Review screen with gallery, owner account & private site contact audit view, Leaflet map, approve/reject/suspend actions, and `ListingApprovalHistory` timeline. |

---

## 2. Role & Resource Permissions Matrix

| Operation | Public / Unauthenticated | `CUSTOMER` | `OWNER` (Own Listing) | `OWNER` (Other's Listing) | `ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Search approved listings (`GET /api/v1/parking/search`) | Allowed | Allowed | Allowed | Allowed | Allowed |
| View approved listing detail (`GET /api/v1/parking/:id`) | Allowed (sanitized) | Allowed (sanitized) | Allowed (sanitized) | Allowed (sanitized) | Allowed (sanitized) |
| View unapproved listing via public API | `404` | `404` | `404` | `404` | `404` |
| Create/Edit/Submit/Upload images on listing | `401` | `403` | Allowed (blocked if `SUSPENDED`) | `404` | `403` (unless also `OWNER`) |
| Delete `DRAFT`/`REJECTED` listing | `401` | `403` | Allowed | `404` | `403` |
| Directly set `status: APPROVED` in Owner API | `401` | `403` | `400` (rejected by strict Zod) | `400` | `403` |
| View moderation queue / Approve / Reject / Suspend | `401` | `403` | `403` | `403` | Allowed (live DB role check) |

---

## 3. Navigation & Trust Guardrails Verified

- **Zero Public Admin Links:** No `Admin Login` or `/admin/*` link exists in `Navbar.tsx`, `Footer.tsx`, or `LandingPage.tsx`.
- **Zero Private Owner PII Leaks:** `serializePublicListing` strips `contactName`, `contactPhone`, `contactEmail`, `owner.email`, and `approvalHistory` before returning JSON on `/api/v1/parking/*`.
- **Honest Phase 3 Scope:** Zero fabricated ratings, review counts, or live occupancy counters; capacities explicitly state owner-configured total bays; booking CTA is visually and programmatically disabled (`disabled` + `aria-disabled="true"`) with Phase 4 messaging.
