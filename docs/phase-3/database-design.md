# ParkEase Phase 3 — Database Design & PostGIS Geospatial Strategy

> **Database Engine:** PostgreSQL 16 + PostGIS 3.7 (already enabled in Phase 2 migration)
> **ORM:** Prisma ORM (`schema.prisma` + versioned SQL migrations for PostGIS `geography(Point, 4326)` columns and GiST indexes)

---

## 1. Architectural Evaluation: Numbered Slots vs. Vehicle-Based Capacity

| Dimension | Option A: Individually Numbered Slots (`ParkingSpace` per stall) | Option B: Vehicle-Based Capacity (`ParkingCapacity` per vehicle class) |
| :--- | :--- | :--- |
| **Owner Onboarding Friction** | High — a 120-space downtown garage must create/label 120 individual stall records before publishing. | **Low** — owner enters vehicle classes (`SEDAN: 60`, `SUV: 30`, `EV: 12`, `MOTORCYCLE: 18`) + clearance height in under 2 minutes. |
| **Multi-Vehicle / Shared Bays** | Rigid — many real urban garages allow compact cars in sedan bays without fixed stall assignments. | **Flexible** — cleanly models capacity per vehicle category alongside height/width constraints. |
| **Search & Filtering Performance** | Requires aggregating hundreds of child rows per listing during spatial search. | **Fast** — 1–5 compact rows per listing; indexed directly on `(listing_id, vehicle_type)`. |
| **Phase 4 Reservation Compatibility** | Useful *only* for assigned-bay garages or valet/EV-charger stall locks. | Compatible with pool-based time-window inventory (`booked_count < total_spaces`), and allows an **optional** `ParkingBay` child table in Phase 4+ for facilities that do assign numbered bays. |

### Recommended Decision for Phase 3
Adopt **Option B — Vehicle-Based Capacity (`ParkingCapacity`)** as the primary Phase 3 model, with optional `supportsAssignedBays: Boolean` metadata on `ParkingListing` so Phase 4+ can attach an optional `ParkingBay` table for facilities requiring stall numbers without breaking Phase 3 schemas or APIs.

---

## 2. New Enums

```prisma
enum ListingStatus {
  DRAFT
  PENDING_REVIEW
  APPROVED
  REJECTED
  SUSPENDED
}

enum FacilityType {
  COVERED_GARAGE
  OPEN_LOT
  UNDERGROUND_GARAGE
  EV_CHARGING_HUB
  PRIVATE_DRIVEWAY
  COURTYARD_DECK
}

enum VehicleType {
  COMPACT
  SEDAN
  SUV
  EV
  MOTORCYCLE
}

enum AmenityCode {
  COVERED
  EV_CHARGING
  SECURITY_24_7
  CCTV
  ADA_ACCESSIBLE
  CONTACTLESS_ENTRY
  ATTENDED
  WELL_LIT
  ELEVATOR
  HEIGHT_CLEARANCE_HIGH
}

enum PricingUnit {
  HOURLY
  DAILY_MAX
  WEEKEND_DAILY
}

enum ApprovalAction {
  SUBMITTED
  APPROVED
  REJECTED
  SUSPENDED
  REINSTATED
}
```

---

## 3. Model Specifications

### 3.1 `parking_listings` (`ParkingListing`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Listing ID |
| `owner_profile_id` | `UUID` | `NOT NULL`, `FK -> owner_profiles.id` (`CASCADE`) | Links strictly to Phase 2 `OwnerProfile` |
| `title` | `VARCHAR(140)` | `NOT NULL` | Display name |
| `slug` | `VARCHAR(180)` | `NOT NULL`, `UNIQUE` | URL-safe identifier |
| `description` | `TEXT` | `NOT NULL` | Facility details, access notes |
| `facility_type` | `FacilityType` | `NOT NULL` | Garage / lot classification |
| `address_line1` | `VARCHAR(200)` | `NOT NULL` | Street address |
| `address_line2` | `VARCHAR(120)` | Nullable | Suite / entry landmark |
| `neighborhood` | `VARCHAR(120)` | Nullable, indexed | District name for destination search |
| `city` | `VARCHAR(100)` | `NOT NULL`, indexed | City |
| `state` | `VARCHAR(100)` | `NOT NULL` | State / region |
| `postal_code` | `VARCHAR(20)` | `NOT NULL` | ZIP / postal code |
| `country_code` | `CHAR(2)` | `NOT NULL`, default `'US'` | ISO-3166-1 alpha-2 |
| `latitude` | `DOUBLE PRECISION` | `NOT NULL` | Facility pin latitude (`-90..90`) |
| `longitude` | `DOUBLE PRECISION` | `NOT NULL` | Facility pin longitude (`-180..180`) |
| `entrance_latitude` | `DOUBLE PRECISION` | `NOT NULL` | Driveway/gate entry latitude |
| `entrance_longitude` | `DOUBLE PRECISION` | `NOT NULL` | Driveway/gate entry longitude |
| `location` | `geography(Point, 4326)` | `NOT NULL`, **GiST indexed** | PostGIS spatial column (`ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography`) |
| `entrance_location` | `geography(Point, 4326)` | `NOT NULL`, **GiST indexed** | PostGIS entrance gate point |
| `clearance_height_cm` | `INTEGER` | Nullable | Maximum vehicle height in centimeters (null for open lots) |
| `access_instructions` | `TEXT` | Nullable | Entry instructions (non-sensitive; gate PINs reserved for post-booking in Phase 4) |
| `status` | `ListingStatus` | `NOT NULL`, default `DRAFT`, indexed | Only `APPROVED` listings appear in public discovery |
| `is_24_hours` | `BOOLEAN` | `NOT NULL`, default `false` | Fast filter for 24/7 structures |
| `submitted_at` | `TIMESTAMPTZ` | Nullable | Last review submission time |
| `published_at` | `TIMESTAMPTZ` | Nullable | First approval time |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Audit timestamps |

### 3.2 `parking_capacities` (`ParkingCapacity`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Capacity row ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Owning listing |
| `vehicle_type` | `VehicleType` | `NOT NULL` | `COMPACT`, `SEDAN`, `SUV`, `EV`, `MOTORCYCLE` |
| `total_spaces` | `INTEGER` | `NOT NULL`, `CHECK (total_spaces > 0)` | Owner-configured total capacity (not live occupancy) |
| `max_clearance_cm` | `INTEGER` | Nullable | Optional per-class clearance override |
| `ev_charger_count` | `INTEGER` | `NOT NULL`, default `0` | Number of EV-equipped bays in this class |
| **Unique** | `(listing_id, vehicle_type)` | `UNIQUE` | One capacity configuration per vehicle type per listing |

### 3.3 `parking_images` (`ParkingImage`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Image ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Owning listing |
| `storage_key` | `VARCHAR(300)` | `NOT NULL`, `UNIQUE` | Storage provider key (disk path or S3 key) |
| `url` | `VARCHAR(500)` | `NOT NULL` | Publicly served image URL |
| `alt_text` | `VARCHAR(160)` | Nullable | Accessibility description |
| `sort_order` | `INTEGER` | `NOT NULL`, default `0` | Display ordering (`0` = primary cover) |
| `is_primary` | `BOOLEAN` | `NOT NULL`, default `false` | Cover photo marker |
| `mime_type` | `VARCHAR(50)` | `NOT NULL` | Validated MIME (`image/jpeg`, `image/png`, `image/webp`) |
| `size_bytes` | `INTEGER` | `NOT NULL` | File size (`<= 5_242_880`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL` | Upload timestamp |

### 3.4 `parking_amenities` (`ParkingAmenity`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Row ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Owning listing |
| `amenity` | `AmenityCode` | `NOT NULL`, indexed | Standardized amenity enum |
| **Unique** | `(listing_id, amenity)` | `UNIQUE` | Prevents duplicate amenity tags |

### 3.5 `parking_operating_hours` (`ParkingOperatingHours`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Row ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Owning listing |
| `day_of_week` | `SMALLINT` | `NOT NULL`, `CHECK (0..6)` | `0` = Sunday … `6` = Saturday |
| `is_closed` | `BOOLEAN` | `NOT NULL`, default `false` | Facility closed this day |
| `open_time` | `VARCHAR(5)` | Nullable (`HH:MM`) | 24-hour local time (e.g., `06:00`) |
| `close_time` | `VARCHAR(5)` | Nullable (`HH:MM`) | 24-hour local time (e.g., `23:00`) |
| **Unique** | `(listing_id, day_of_week)` | `UNIQUE` | One schedule rule per weekday |

### 3.6 `parking_pricing` (`ParkingPricing`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Row ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Owning listing |
| `vehicle_type` | `VehicleType` | Nullable | `NULL` = base rate for all classes; non-null = vehicle-specific override |
| `hourly_rate_cents` | `INTEGER` | `NOT NULL`, `CHECK (> 0)` | Stored in integer minor units (cents) to avoid floating-point errors |
| `daily_max_cents` | `INTEGER` | `NOT NULL`, `CHECK (>= hourly_rate_cents)` | Daily maximum cap in cents |
| `currency` | `CHAR(3)` | `NOT NULL`, default `'USD'` | ISO-4217 currency code |
| `is_active` | `BOOLEAN` | `NOT NULL`, default `true` | Active pricing flag |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL` | Audit timestamps |

### 3.7 `listing_approvals` (`ListingApproval`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Audit record ID |
| `listing_id` | `UUID` | `NOT NULL`, `FK -> parking_listings.id` (`CASCADE`) | Reviewed listing |
| `actor_user_id` | `UUID` | `NOT NULL`, `FK -> users.id` (`RESTRICT`) | Owner (on submit) or Admin (on approve/reject/suspend/reinstate) |
| `action` | `ApprovalAction` | `NOT NULL` | Transition performed |
| `from_status` | `ListingStatus` | `NOT NULL` | Prior status |
| `to_status` | `ListingStatus` | `NOT NULL` | Resulting status |
| `reason` | `TEXT` | Nullable | Mandatory on `REJECTED` and `SUSPENDED` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, indexed | Immutable audit timestamp |

---

## 4. PostGIS Spatial Indexing & Query Strategy

### Indexes (Versioned Prisma SQL Migration)
```sql
CREATE INDEX idx_parking_listings_location_gist
  ON parking_listings USING GIST (location);

CREATE INDEX idx_parking_listings_entrance_gist
  ON parking_listings USING GIST (entrance_location);

CREATE INDEX idx_parking_listings_status_city
  ON parking_listings (status, city);
```

### Parameterized Nearby Radius & Distance-Sorted Query
Because Prisma represents PostGIS geography columns as `Unsupported("geography(Point, 4326)")`, writes and spatial radius queries use **strictly parameterized `prisma.$queryRaw` / `$executeRaw`** (zero string interpolation; SQL-injection safe):

```sql
SELECT
  l.id,
  ROUND((ST_Distance(
    l.location,
    ST_SetSRID(ST_MakePoint($1::double precision, $2::double precision), 4326)::geography
  ) / 1000.0)::numeric, 2) AS distance_km
FROM parking_listings l
INNER JOIN owner_profiles op ON op.id = l.owner_profile_id
WHERE l.status = 'APPROVED'
  AND op.owner_verification_status = 'APPROVED'
  AND ST_DWithin(
    l.location,
    ST_SetSRID(ST_MakePoint($1::double precision, $2::double precision), 4326)::geography,
    $3::double precision * 1000.0
  )
ORDER BY distance_km ASC
LIMIT $4 OFFSET $5;
```

- **`ST_DWithin` on `geography(Point, 4326)`** automatically uses the GiST spatial index and computes accurate great-circle spherical distances in meters.
- **Double Visibility Gate:** Public discovery enforces **both** `parking_listings.status = 'APPROVED'` AND `owner_profiles.owner_verification_status = 'APPROVED'` (plus `users.account_status = 'ACTIVE'`) so suspending an owner or listing immediately hides it from customers.
- **Destination Text Search:** When `destination` text is provided without `lat`/`lng`, filters approved listings by case-insensitive match across `title`, `neighborhood`, `city`, `address_line1`, and `postal_code` (prepared for `pg_trgm` GIN indexing when catalog grows).
