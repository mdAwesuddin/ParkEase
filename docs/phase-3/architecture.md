# ParkEase Phase 3 — Parking Listings & Discovery Architecture

> **Status:** Planning Only (Awaiting Approval Before Implementation)
> **Scope:** Owner Parking Listing Management, PostGIS Geospatial Customer Discovery & Detail Views, and Admin Listing Moderation.
> **Strictly Deferred:** Real-time booking/reservation engine, dynamic live slot occupancy, Razorpay payments, and AI integration.

---

## 1. Document Map (`docs/phase-3/`)

1. [architecture.md](./architecture.md) — System boundaries, module layout, media storage abstraction, map integration, and honest capacity rules
2. [database-design.md](./database-design.md) — PostgreSQL + PostGIS schema, Slot vs. Vehicle-Capacity evaluation, spatial indexing, and queries
3. [er-diagram.md](./er-diagram.md) — Complete Mermaid ER diagram (extending Phase 2) and listing moderation state machine
4. [api-specification.md](./api-specification.md) — Owner CRUD, public PostGIS discovery search, and Admin moderation REST contracts
5. [ui-screens-and-permissions.md](./ui-screens-and-permissions.md) — Frontend screen architecture, RTK Query integration, and Role Permissions Matrix
6. [implementation-roadmap.md](./implementation-roadmap.md) — Incremental milestones, test strategy, security checks, and open decisions

---

## 2. Core Business & Data-Honesty Rules

- **No Real-Time Availability Claims in Phase 3:** Because the reservation engine is deferred to Phase 4, ParkEase must **never** display "X spots left right now", "live occupancy", or "guaranteed availability" in Phase 3.
- **Owner-Configured Capacity & Schedules Only:** Public listing cards and detail pages present **owner-configured total capacity per vehicle class**, **operating hours**, **clearance limits**, **hourly/daily reference rates**, and **verification badge (`Verified Listing`)**.
- **Phase 1 & Phase 2 Preservation:**
  - All Phase 2 authentication (`CUSTOMER`, `OWNER`, `ADMIN`), Email OTP, HttpOnly refresh rotation, CSRF, and RBAC middleware remain untouched.
  - Phase 1 landing page (`/`), design tokens (`#0F172A`, `#0D9488`, `#F59E0B`, `#FFFFFF`, `#F8FAFC`), and reusable Shadcn/Radix UI primitives are preserved and reused.
  - Zero paid external APIs required in Phase 3 (free Leaflet + OpenStreetMap tiles + optional free Nominatim/local city directory for destination geocoding; local disk media storage behind a clean `MediaStorageProvider` interface).

---

## 3. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Client["React + TypeScript SPA (frontend/)"]
        LP["Landing Page (/)\nHero Search -> /search"]
        DISC["Customer Discovery\n/search (Split Map + Cards)\n/listings/:id (Detail Page)"]
        OWNUI["Owner Listing Studio\n/owner/listings\n/owner/listings/new & :id/edit"]
        ADMUI["Admin Moderation Queue\n/admin/listings\n(Unlinked Publicly)"]
        RTKQ["RTK Query\nlistingsApi + ownerListingsApi + adminListingsApi"]
    end

    subgraph API["Express + TypeScript Backend (backend/)"]
        PUB["Public Discovery Module\n/api/v1/listings/search\n/api/v1/listings/:id"]
        OWN["Owner Listings Module\n/api/v1/owner/listings/*\n(Role: OWNER)"]
        ADM["Admin Moderation Module\n/api/v1/admin/listings/*\n(Role: ADMIN)"]
        MEDIA["MediaStorageProvider\n(LocalDiskStorage in Dev\nS3-Compatible Ready)"]
    end

    subgraph Data["PostgreSQL 16 + PostGIS 3.7"]
        PG[("parking_listings + GiST\nparking_capacities | images\namenities | hours | pricing\nlisting_approvals")]
    end

    LP --> DISC
    DISC --> RTKQ
    OWNUI --> RTKQ
    ADMUI --> RTKQ
    RTKQ --> PUB
    RTKQ --> OWN
    RTKQ --> ADM
    PUB -->|"ST_DWithin / ST_Distance / GiST"| PG
    OWN --> PG
    OWN --> MEDIA
    ADM --> PG
```

---

## 4. Backend Modular Extensions (`backend/src/modules/`)

Phase 3 adds four cohesive modules alongside the existing Phase 2 `auth`, `sessions`, `email`, `users`, `owners`, and `admin` modules:

```text
backend/src/modules/
├── media/
│   ├── media.storage.ts            # MediaStorageProvider interface + LocalDiskStorageProvider
│   └── media.upload.ts             # Multer MIME/magic-byte & size validation (JPEG/PNG/WebP, <= 5 MB)
├── listings/                       # Public customer discovery & detail queries (read-only)
│   ├── listings.routes.ts
│   ├── listings.controller.ts
│   ├── listings.service.ts         # PostGIS raw parameterized SQL + Prisma hydration
│   └── listings.validation.ts
├── owner-listings/                 # Owner listing lifecycle (DRAFT -> PENDING_REVIEW -> manage)
│   ├── ownerListings.routes.ts
│   ├── ownerListings.controller.ts
│   ├── ownerListings.service.ts
│   └── ownerListings.validation.ts
└── admin/                          # Extended with listing moderation endpoints
    ├── admin.routes.ts
    └── adminListings.routes.ts     # Approve, reject, suspend, reinstate + ListingApproval audit trail
```

---

## 5. Free Map & Destination Search Strategy (Zero Paid APIs)

1. **Interactive Map Adapter (`ParkingMapProps`):**
   - Phase 1 isolated map rendering behind [`ParkingMapProps`](file:///home/antigravity/parking-management-platform/frontend/src/features/landing/components/map/mapTypes.ts).
   - In Phase 3, `/search` introduces `LeafletDiscoveryMap` (`leaflet` + free OpenStreetMap / Carto Positron tiles, no API key required) implementing the same synchronized marker/card contract, with `StylizedCityMap` retained as a clean offline/fallback preview on the landing page.
2. **Current Location & Destination Search:**
   - **Current Location:** Explicit opt-in browser Geolocation API (`lat`, `lng`) → sent directly to `GET /api/v1/listings/search?lat=...&lng=...&radiusKm=...`.
   - **Destination Search (Free Tier / Zero Paid Keys):**
     - Primary: Full-text/trigram match against approved listing titles, neighborhoods, cities, addresses, and curated local landmarks stored in PostgreSQL (`pg_trgm` / `ILIKE`).
     - Optional Geocoding Adapter (`GeocodingProvider` interface): Can optionally query free OpenStreetMap Nominatim with strict rate-limit caching (1 req/sec policy + User-Agent) or swap to a paid provider in later phases without altering discovery endpoints.
3. **Entrance Coordinates vs. Parcel Coordinates:**
   - Every `ParkingListing` stores both `location` (main facility pin shown on search maps) and `entranceLocation` (exact driveway/gate entry coordinate shown on the Parking Detail page for accurate turn-by-turn navigation).

---

## 6. Image Upload & Storage Strategy

- Behind `MediaStorageProvider` (`upload`, `delete`, `getPublicUrl`):
  - **Phase 3 Dev Implementation:** `LocalDiskStorageProvider` saving sanitized UUID filenames under `backend/uploads/listings/<listingId>/` served read-only via Express static middleware with `Cross-Origin-Resource-Policy: cross-origin` and `X-Content-Type-Options: nosniff`.
  - **Security Controls:** Whitelist `image/jpeg`, `image/png`, `image/webp`; verify file signature bytes (not just filename extension); enforce `<= 5 MB` per image and max `8` images per listing; strip unsafe original filenames.
  - **Future Cloud Upgrade:** Drop-in S3 / Cloudflare R2 / GCS provider implementing `MediaStorageProvider` without changing database columns (`storageKey`, `url`).
