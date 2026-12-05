# ParkEase – Phase 3 Database Design

**Database:** PostgreSQL 16 + PostGIS 3.7
**ORM:** Prisma ORM (`backend/prisma/schema.prisma`)
**Migration:** `backend/prisma/migrations/20261205150000_phase3_parking_listings/migration.sql` (additive; Phase 2 migration `20261205000000_init_auth_and_postgis` is untouched)

---

## 1. Enums Added

- **`ListingStatus`**: `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`, `SUSPENDED`
- **`ParkingCategory`**: `COVERED_GARAGE`, `OPEN_LOT`, `BASEMENT`, `VALET_HUB`, `EV_HUB`, `MULTI_LEVEL`, `RESIDENTIAL_DRIVEWAY`, `COMMERCIAL_PLAZA`
- **`VehicleType`**: `TWO_WHEELER`, `HATCHBACK`, `SEDAN`, `SUV`, `EV`, `COMMERCIAL`

---

## 2. Tables & Integrity Constraints

### `parking_listings` (`ParkingListing`)
- Primary spatial and commercial entity owned by `users(id)` (`owner_id`, `ON DELETE CASCADE`).
- Stores core details (`title`, unique `slug`, `description`, `category`, `rules`, `currency`), full structured address (`address_line1`, `address_line2`, `landmark`, `city`, `state`, `country`, `postal_code`), coordinates (`latitude`, `longitude`, optional `entrance_latitude`, `entrance_longitude`, `entrance_instructions`), and private site contact fields (`contact_name`, `contact_phone`, `contact_email` — hidden from public discovery endpoints).
- **PostGIS Geography Columns:**
  - `location geography(Point, 4326)` — populated transactionally via `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography`.
  - `entrance_location geography(Point, 4326)` — populated from entrance coordinates (defaulting to main point when separate entrance coordinates are omitted).
- **Spatial & Relational Indexes:**
  - `parking_listings_location_gist_idx` (`USING GIST (location)`)
  - `parking_listings_entrance_location_gist_idx` (`USING GIST (entrance_location)`)
  - Composite B-tree indexes on `(owner_id, status)`, `(status, city)`, `(status, category)`, `(status, published_at DESC)`.
- **Check Constraints:** Latitude in `[-90, 90]`, longitude in `[-180, 180]`.

### `parking_capacities` (`ParkingCapacity`)
- Capacity-based inventory per vehicle category (no slot-level reservations in Phase 3).
- Columns: `id`, `listing_id`, `vehicle_type`, `total_capacity` (`CHECK > 0`), `max_height_cm`, `notes`.
- Unique constraint: `(listing_id, vehicle_type)`.

### `parking_images` (`ParkingImage`)
- Stores validated listing photos with ordering and primary selection.
- Columns: `id`, `listing_id`, `storage_key` (`UNIQUE`), `public_url`, `mime_type`, `file_size_bytes` (`CHECK > 0`), `alt_text`, `is_primary`, `sort_order`, `created_at`.
- Indexes on `(listing_id, sort_order)` and `(listing_id, is_primary)`.

### `parking_amenities` (`ParkingAmenity`) & `listing_amenities` (`ListingAmenity`)
- Normalized reusable amenity catalog (`code` unique, `name`, `description`, `category`, `icon_key`) linked via `listing_amenities(listing_id, amenity_id)` (`UNIQUE`).
- Idempotently seeded via `npm run prisma:seed` with 10 structured items:
  `COVERED_PARKING`, `OPEN_PARKING`, `CCTV`, `SECURITY_GUARD`, `EV_CHARGING`, `LIGHTING`, `WHEELCHAIR_ACCESSIBLE`, `VALET_PARKING`, `WASHROOM`, `ACCESS_24_7`.

### `parking_operating_hours` (`ParkingOperatingHours`)
- Per-day schedule (`day_of_week` `0..6`, `UNIQUE(listing_id, day_of_week)`).
- Supports `is_closed`, `is_24_hours`, `open_time` (`HH:MM`), `close_time` (`HH:MM`), and `is_overnight` (automatically computed true when `close_time < open_time`).

### `parking_pricing` (`ParkingPricing`)
- Transparent base and vehicle-specific rates (`vehicle_type` nullable for default rate).
- Columns: `hourly_rate` (`>= 0`), `daily_rate`, `overnight_rate`, `min_duration_minutes` (`> 0`), `additional_charges`, `additional_charges_note`, `currency`.
- Partial unique indexes guarantee at most one default rate (`WHERE vehicle_type IS NULL`) and at most one rate per `(listing_id, vehicle_type)` (`WHERE vehicle_type IS NOT NULL`).

### `listing_approval_history` (`ListingApprovalHistory`)
- Immutable moderation audit log tracking every submission, approval, rejection, suspension, and owner re-submission.
- Columns: `id`, `listing_id`, `actor_user_id` (`ON DELETE RESTRICT`), `previous_status`, `new_status`, `reason`, `created_at`.
- Indexed on `(listing_id, created_at DESC)` and `(actor_user_id)`.

---

## 3. PostGIS Spatial Query Strategy

Public proximity searches execute a single parameterized CTE query against `parking_listings`:
- Bounding filter: `ST_DWithin(pl.location, ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography, $radiusMeters)` — leverages `parking_listings_location_gist_idx`.
- Exact spherical distance in meters: `ST_Distance(pl.location, ST_SetSRID(ST_MakePoint($lng, $lat), 4326)::geography)`.
- Numeric effective hourly rate computed per listing (`::double precision`) for accurate `price_asc` / `price_desc` sorting without lexicographical string-sorting defects.
- Bounded pagination via `LIMIT` (max 50) and `OFFSET` with `COUNT(*) OVER()`.
