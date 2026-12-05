# ParkEase Phase 3 — Implementation Roadmap, Testing & Open Decisions

---

## 1. Incremental Milestone Plan (Starts Only After Explicit Approval)

| Milestone | Scope | Verification Gate |
| :--- | :--- | :--- |
| **P3-M1 — Prisma Schema & PostGIS Migration** | Add `ParkingListing`, `ParkingCapacity`, `ParkingImage`, `ParkingAmenity`, `ParkingOperatingHours`, `ParkingPricing`, `ListingApproval`, GiST spatial indexes, and dev seed listings (clearly seeded for dev/test). | `prisma migrate deploy` on dev & test DBs; `EXPLAIN` confirms GiST index readiness; `tsc --noEmit` passes. |
| **P3-M2 — Media Storage & Upload Pipeline** | Implement `MediaStorageProvider`, `LocalDiskStorageProvider`, Multer + magic-byte MIME/size validation (`JPEG`/`PNG`/`WebP`, `<= 5 MB`, max `8` images), static safe serving. | Unit & integration tests reject disguised non-images, oversized files, and >8 image uploads. |
| **P3-M3 — Owner Listings Backend APIs** | Implement `/api/v1/owner/listings/*` CRUD, capacity/pricing/hours validation, image upload/reorder/delete, draft submission (`OWNER_NOT_APPROVED` guard), ownership isolation. | Integration tests cover full owner lifecycle, cross-owner `404` isolation, and re-review trigger on core edits. |
| **P3-M4 — Public PostGIS Discovery APIs** | Implement `GET /api/v1/listings/search` (`ST_DWithin`, `ST_Distance`, destination text match, vehicle/price/amenity/24h filters, pagination) and `GET /api/v1/listings/:idOrSlug`. | PostGIS accuracy tests verify radius filtering, distance sorting, and exclusion of non-`APPROVED` listings/owners. |
| **P3-M5 — Admin Moderation Backend APIs** | Implement `/api/v1/admin/listings/*` queue, detail inspection, approve, reject (mandatory reason), suspend (mandatory reason), reinstate, and immutable `ListingApproval` history. | RBAC & moderation integration tests verify `ADMIN`-only transitions and immediate search visibility changes. |
| **P3-M6 — Frontend Owner Studio & Admin Moderation UI** | Build `/owner/listings`, multi-step listing wizard with Leaflet coordinate/entrance pin picker, photo uploader, and `/admin/listings` review queue (linked only from `/admin/portal`). | Frontend Vitest component tests + `tsc` + `oxlint` + `vite build`. |
| **P3-M7 — Frontend Customer Discovery & Detail Page** | Build `/search` (Leaflet + OpenStreetMap map synced with listing cards, radius/vehicle/price/amenity filters, current location & destination search) and `/listings/:idOrSlug` detail page. | Component tests + full responsive/visual QA + zero real-time availability claim audit. |
| **P3-M8 — Phase 3 Verification & Security Review** | Run full backend & frontend test suites, SQL-injection/ownership/upload security audit, bundle optimization check, and Phase 3 walkthrough. | 100% tests passing, 0 TypeScript/lint errors across monorepo. |

---

## 2. Security & Quality Guardrails for Phase 3

- **SQL Injection Safety:** All PostGIS raw queries strictly use Prisma tagged template parameterization (`Prisma.sql` / `$queryRaw`) — zero string concatenation.
- **Ownership Enforcement (IDOR Prevention):** Every `/owner/listings/:id*` endpoint scopes queries by `{ id, ownerProfileId }` derived from `req.auth.userId`.
- **Upload Hardening:** Validate actual binary magic bytes (`FF D8 FF`, `89 50 4E 47`, `52 49 46 46 ... 57 45 42 50`), generate UUID filenames, block SVG uploads (prevents stored XSS), and cap at 5 MB × 8 images.
- **Public PII Protection:** Public discovery endpoints never return owner personal emails, user IDs, or private gate PIN codes.
- **Data Honesty:** All discovery cards and detail views explicitly represent **owner-configured total capacity** and **reference pricing**; booking/real-time availability remains deferred until Phase 4.

---

## 3. Open Decisions Requiring User Approval Before Phase 3 Implementation

1. **Draft Creation Before Owner Approval:**
   - *Proposed:* Allow `INCOMPLETE` / `PENDING_REVIEW` owners to create and edit `DRAFT` listings right away, while gating **submission for listing review** (`POST /owner/listings/:id/submit`) behind `ownerVerificationStatus === 'APPROVED'`. Confirm if you prefer blocking even draft creation until owner approval.
2. **Capacity Model Confirmation:**
   - *Proposed:* Use **Vehicle-Based Capacity (`ParkingCapacity`)** per vehicle class in Phase 3 (with an optional `ParkingBay` table deferred to Phase 4+ for facilities needing numbered bays). Confirm approval.
3. **Editing an Approved Listing:**
   - *Proposed:* Editing core fields (`latitude`, `longitude`, `entranceLatitude`, `entranceLongitude`, `address`, `capacities`) automatically moves an `APPROVED` listing back to `PENDING_REVIEW`, whereas editing description or gallery alt text keeps it `APPROVED`. Confirm if *all* edits to an approved listing should trigger re-review.
4. **Landing Page Search Transition:**
   - *Proposed:* Keep the Phase 1 landing page preview explorer intact, and optionally add a button/redirect from the Hero search bar to `/search` once live PostGIS discovery is ready. Confirm whether the Hero search bar should navigate directly to `/search` in Phase 3 or keep the on-page preview alongside a "View Live Marketplace" link.
5. **Destination Geocoding in Phase 3:**
   - *Proposed:* Start with zero-dependency PostgreSQL text search across approved listings (`title`, `neighborhood`, `city`, `address_line1`, `postal_code`) + browser Current Location (`lat/lng`), plus an optional `GeocodingProvider` adapter for free OpenStreetMap Nominatim. Confirm approval.
