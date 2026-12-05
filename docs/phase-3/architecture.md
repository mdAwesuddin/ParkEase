# ParkEase – Phase 3 System Architecture

**Status:** Implemented & Verified
**Scope:** Parking Listing Management, Media Uploads, PostGIS Spatial Discovery, and Admin Moderation

---

## 1. High-Level Architecture

Phase 3 extends the Phase 1 (React/Vite/Tailwind/Shadcn UI) and Phase 2 (Express/TypeScript/PostgreSQL/PostGIS/Prisma/Email OTP Auth) foundation with three cohesive domain modules while strictly preserving all Phase 1 and Phase 2 behavior.

```mermaid
flowchart LR
  subgraph Client["React + TypeScript + Vite Frontend"]
    OwnerUI["Owner Workspace\n/owner/listings, /new, /:id/edit"]
    DiscoveryUI["Customer Discovery\n/search, /parking/:id\nLeaflet + OpenStreetMap"]
    AdminUI["Admin Moderation\n/admin/listings, /:id\n(Not publicly linked)"]
    RTKQ["RTK Query (parkingApi)\ninjected into authApi"]
  end

  subgraph Backend["Node.js + Express + TypeScript Backend"]
    OwnerAPI["/api/v1/owners/parking-listings\nOwnerListingsService"]
    DiscoveryAPI["/api/v1/parking/*\nParkingDiscoveryService"]
    AdminAPI["/api/v1/admin/parking-listings\nAdminListingsService"]
    Media["MediaStorageProvider\n(LocalDiskStorageProvider)"]
    Geo["GeocodingProvider\n(NominatimGeocodingProvider)"]
  end

  subgraph Data["PostgreSQL 16 + PostGIS 3.7"]
    PG["Prisma ORM + Parameterized\nPostGIS ST_DWithin / ST_Distance\nGiST Spatial Indexes"]
  end

  OwnerUI --> RTKQ
  DiscoveryUI --> RTKQ
  AdminUI --> RTKQ

  RTKQ --> OwnerAPI
  RTKQ --> DiscoveryAPI
  RTKQ --> AdminAPI

  OwnerAPI --> Media
  OwnerAPI --> PG
  DiscoveryAPI --> Geo
  DiscoveryAPI --> PG
  AdminAPI --> PG
```

---

## 2. Backend Module Layout

- **`backend/src/modules/owner-listings/`**:
  - `ownerListings.service.ts` — Draft creation, PostGIS geography syncing (`ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography`), strict owner-scoped reads/updates/deletes, completeness-checked submission, image upload/primary/reorder/delete, and controlled resubmission (`APPROVED` edits automatically return to `PENDING_REVIEW` with an audit log entry).
  - `ownerListings.routes.ts` — Mounted at `/api/v1/owners/parking-listings`, guarded by `authenticate` + live DB `authorize(Role.OWNER)`.
- **`backend/src/modules/parking/`**:
  - `amenities.catalog.ts` — Canonical 10-item structured `ParkingAmenity` catalog + idempotent `seedParkingAmenities` helper.
  - `parking.validators.ts` — Strict Zod schemas (rejecting owner-injected `status`/`ownerId`/`publishedAt` fields), overnight operating-hours helpers, and separate `serializeOwnerOrAdminListing` vs. sanitized `serializePublicListing` projections.
  - `parkingDiscovery.service.ts` — Public spatial search using parameterized `Prisma.sql` (`ST_DWithin` + `ST_Distance`), multi-facet filtering (vehicle type, min/max price, category, structured amenities), deterministic numeric sorting (`nearest`, `price_asc`, `price_desc`), and public listing details.
  - `parkingDiscovery.routes.ts` — Mounted at `/api/v1/parking`, protected by `createSearchRateLimiter`.
- **`backend/src/modules/admin/`**:
  - `adminListings.service.ts` & `admin.routes.ts` — Mounted at `/api/v1/admin/parking-listings`, guarded by `authenticate` + live DB `authorize(Role.ADMIN)`. Supports listing review queue, detail inspection (including owner & private site contact for audit), approval, rejection (mandatory reason), suspension (mandatory reason), and `ListingApprovalHistory` audit trail.
- **`backend/src/modules/media/`**:
  - `media.storage.ts` — `MediaStorageProvider` interface + `LocalDiskStorageProvider` with UUID filenames, path-traversal assertions, and clean `/uploads` static serving (`X-Content-Type-Options: nosniff`). Replaceable with S3/R2/Cloudinary without changing route handlers.
  - `media.upload.ts` — Multer `memoryStorage` middleware + binary header magic-byte inspection (`JPEG`, `PNG`, `WebP`), strictly rejecting forged MIME types, SVG/HTML uploads, and oversized payloads.
- **`backend/src/modules/geocoding/`**:
  - `geocoding.provider.ts` — `GeocodingProvider` interface + server-side `NominatimGeocodingProvider` with custom `User-Agent`, bounded LRU/TTL cache, 1.1s request throttle, 4s timeout, and graceful offline fallback to parameterized DB text search.

---

## 3. Documented Business Rules & Assumptions

1. **Listing Submission vs. Owner Verification:** Any authenticated `OWNER` can create drafts, upload images, and submit complete listings to `PENDING_REVIEW` so newly onboarded owners can configure and submit spaces immediately. Only an authorized `ADMIN` can transition a listing to `APPROVED`, and the admin review screen surfaces the owner's `ownerVerificationStatus` alongside the listing details.
2. **Public Visibility Rule:** Public discovery (`GET /api/v1/parking/search` and `GET /api/v1/parking/:id`) strictly filters `parking_listings.status = 'APPROVED'` AND `users.account_status = 'ACTIVE'`. `DRAFT`, `PENDING_REVIEW`, `REJECTED`, and `SUSPENDED` listings are never visible publicly and return `404` on direct detail lookup.
3. **Controlled Resubmission on Approved Edits:** When an owner updates an `APPROVED` listing via `PATCH /api/v1/owners/parking-listings/:id`, the backend automatically transitions its status back to `PENDING_REVIEW`, sets `submittedAt`, and appends a `ListingApprovalHistory` record (`APPROVED -> PENDING_REVIEW`).
4. **Honest Capacity & Scope Boundaries:** Capacities represent owner-configured total bays by vehicle category (`capacityNotice: "OWNER_CONFIGURED_CAPACITY"`). No ratings, review counts, or live real-time occupancy numbers are fabricated. Booking CTAs on `/parking/:id` are explicitly disabled placeholders for Phase 4.
5. **Zero Paid Services:** Uses OpenStreetMap tiles via Leaflet (`leaflet`), server-side Nominatim with offline fallback, PostgreSQL + PostGIS, and local disk media storage behind replaceable interfaces.
