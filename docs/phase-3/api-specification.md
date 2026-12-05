# ParkEase Phase 3 — REST API Specification (Parking Listings & Discovery)

> **Base Prefix:** `/api/v1`
> **Envelope Convention:** Identical to Phase 2 (`{ success: true, data }` / `{ success: false, error: { code, message, details? } }`).

---

## 1. Owner Listing Management APIs (`Authorization: Bearer` + `Role: OWNER`)

All routes under `/api/v1/owner/listings/*` enforce strict ownership scoping (`listing.ownerProfileId === authenticatedOwnerProfile.id`). Accessing another owner's listing returns `404 NOT_FOUND` (avoiding listing ID enumeration).

### 1.1 `POST /api/v1/owner/listings`
Creates a new parking listing in `DRAFT` status.

- **Request Body:**
  ```json
  {
    "title": "Mercer Exchange Underground",
    "description": "Well-lit underground commercial garage with elevator access to Exchange Plaza.",
    "facilityType": "UNDERGROUND_GARAGE",
    "addressLine1": "240 Mercer St",
    "neighborhood": "Downtown Core",
    "city": "San Francisco",
    "state": "CA",
    "postalCode": "94104",
    "countryCode": "US",
    "latitude": 37.7897,
    "longitude": -122.4014,
    "entranceLatitude": 37.7895,
    "entranceLongitude": -122.4011,
    "clearanceHeightCm": 210,
    "accessInstructions": "Enter via Mercer St ramp north of 2nd Ave.",
    "is24Hours": true,
    "capacities": [
      { "vehicleType": "SEDAN", "totalSpaces": 45, "evChargerCount": 0 },
      { "vehicleType": "SUV", "totalSpaces": 20, "maxClearanceCm": 210, "evChargerCount": 0 },
      { "vehicleType": "EV", "totalSpaces": 10, "evChargerCount": 10 }
    ],
    "amenities": ["COVERED", "EV_CHARGING", "SECURITY_24_7", "ADA_ACCESSIBLE"],
    "pricing": [
      { "vehicleType": null, "hourlyRateCents": 700, "dailyMaxCents": 2800, "currency": "USD" },
      { "vehicleType": "EV", "hourlyRateCents": 900, "dailyMaxCents": 3400, "currency": "USD" }
    ],
    "operatingHours": [
      { "dayOfWeek": 0, "isClosed": false, "openTime": "00:00", "closeTime": "23:59" }
    ]
  }
  ```
- **201 Created:** Returns created `listing` (`status: "DRAFT"`) with capacities, amenities, pricing, operatingHours, and PostGIS coordinates stored.

### 1.2 `GET /api/v1/owner/listings`
Lists all listings owned by the authenticated owner (`?status=DRAFT|PENDING_REVIEW|APPROVED|REJECTED|SUSPENDED&page=1&limit=20`).

### 1.3 `GET /api/v1/owner/listings/:id`
Returns full details of one owner-owned listing, including `images` and `approvals` moderation history (e.g., admin rejection reason).

### 1.4 `PATCH /api/v1/owner/listings/:id`
Updates listing metadata, coordinates, capacities, amenities, pricing, or operating hours.
- **Guard:** Cannot directly set `status`. If an `APPROVED` listing has its coordinates, address, or capacities modified, status automatically transitions to `PENDING_REVIEW` and appends a `ListingApproval` audit row.

### 1.5 `POST /api/v1/owner/listings/:id/submit`
Submits a `DRAFT` or `REJECTED` listing for admin moderation (`-> PENDING_REVIEW`).
- **Preconditions:**
  - Owner's `ownerVerificationStatus === 'APPROVED'` (returns `403 OWNER_NOT_APPROVED` otherwise).
  - Listing has at least 1 `ParkingCapacity`, 1 base `ParkingPricing`, valid coordinates, and at least 1 `ParkingImage`.
- **200 OK:** Returns `{ listing, approval }` with `status: "PENDING_REVIEW"`.

### 1.6 `POST /api/v1/owner/listings/:id/images`
Uploads 1 image (`multipart/form-data`, field `image`, optional `altText`, `isPrimary`).
- Validates MIME (`image/jpeg`, `image/png`, `image/webp`), magic-byte signature, `<= 5 MB`, and max `8` images per listing.

### 1.7 `PATCH /api/v1/owner/listings/:id/images/reorder` & `DELETE /api/v1/owner/listings/:id/images/:imageId`
Reorders gallery (`{ orderedImageIds: string[] }`, first item becomes primary) or deletes an image from both `MediaStorageProvider` and PostgreSQL.

### 1.8 `DELETE /api/v1/owner/listings/:id`
Deletes a `DRAFT` or `REJECTED` listing (approved/suspended listings require archival/suspension rather than hard delete to preserve audit trail).

---

## 2. Public Customer Discovery APIs (Read-Only, Unauthenticated or Authenticated)

Returns **only** listings where `listing.status === 'APPROVED'` AND `ownerProfile.ownerVerificationStatus === 'APPROVED'` AND `user.accountStatus === 'ACTIVE'`.

### 2.1 `GET /api/v1/listings/search`
PostGIS spatial & attribute discovery endpoint.

- **Query Parameters:**
  | Parameter | Type | Default | Description |
  | :--- | :--- | :--- | :--- |
  | `lat` | `number` (`-90..90`) | — | Search center latitude (required for radius/distance search) |
  | `lng` | `number` (`-180..180`) | — | Search center longitude (required with `lat`) |
  | `radiusKm` | `number` (`0.5..50`) | `5` | PostGIS `ST_DWithin` radius in kilometers |
  | `destination` | `string` | — | Optional neighborhood/city/address/title search query |
  | `vehicleType` | `VehicleType` | — | Filters to listings having `ParkingCapacity` for this class |
  | `minHourlyCents` | `integer` | — | Minimum hourly rate filter (cents) |
  | `maxHourlyCents` | `integer` | — | Maximum hourly rate filter (cents) |
  | `amenities` | `CSV AmenityCode` | — | Requires all listed amenities (e.g., `COVERED,EV_CHARGING`) |
  | `is24Hours` | `boolean` | — | Filter for 24/7 structures |
  | `sortBy` | `distance \| price_asc \| price_desc \| newest` | `distance` (when `lat/lng` provided) else `newest` | Ordering |
  | `page` / `limit` | `integer` | `1` / `20` (max `50`) | Pagination |

- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "items": [
        {
          "id": "uuid",
          "slug": "mercer-exchange-underground",
          "title": "Mercer Exchange Underground",
          "facilityType": "UNDERGROUND_GARAGE",
          "neighborhood": "Downtown Core",
          "city": "San Francisco",
          "addressLine1": "240 Mercer St",
          "latitude": 37.7897,
          "longitude": -122.4014,
          "entranceLatitude": 37.7895,
          "entranceLongitude": -122.4011,
          "distanceKm": 0.34,
          "clearanceHeightCm": 210,
          "is24Hours": true,
          "primaryImageUrl": "/uploads/listings/.../cover.jpg",
          "hourlyRateCents": 700,
          "dailyMaxCents": 2800,
          "currency": "USD",
          "configuredCapacitySummary": {
            "totalSpaces": 75,
            "vehicleTypes": ["SEDAN", "SUV", "EV"]
          },
          "amenities": ["COVERED", "EV_CHARGING", "SECURITY_24_7"],
          "availabilityDisclaimer": "Owner-configured capacity shown; live reservation availability begins in Phase 4."
        }
      ],
      "pagination": {
        "page": 1,
        "limit": 20,
        "total": 14,
        "totalPages": 1
      }
    }
  }
  ```

### 2.2 `GET /api/v1/listings/:idOrSlug`
Returns complete public details of an `APPROVED` listing: full gallery (`images`), facility & entrance coordinates (`latitude/longitude`, `entranceLatitude/entranceLongitude`), per-vehicle `capacities`, `pricing` rules, weekly `operatingHours`, `amenities`, owner business display name (never owner email/private PII), and non-real-time capacity notice.

---

## 3. Admin Listing Moderation APIs (`Authorization: Bearer` + Live DB `Role: ADMIN`)

### 3.1 `GET /api/v1/admin/listings`
Lists listings across all statuses (`?status=PENDING_REVIEW|APPROVED|REJECTED|SUSPENDED|DRAFT&page=1&limit=20`), including owner business name, owner verification status, and submission timestamp.

### 3.2 `GET /api/v1/admin/listings/:id`
Returns full listing inspection payload including gallery, coordinates, capacities, pricing, owner profile summary, and full `approvals` audit history.

### 3.3 `PATCH /api/v1/admin/listings/:id/approve`
Transitions `PENDING_REVIEW` → `APPROVED`, sets `publishedAt` if first approval, and records `ListingApproval(action: APPROVED)`. Optional `{ "note": "..." }`.

### 3.4 `PATCH /api/v1/admin/listings/:id/reject`
Transitions `PENDING_REVIEW` → `REJECTED`. Requires `{ "reason": "Clear rejection feedback (min 10 chars)" }` and records `ListingApproval(action: REJECTED)`.

### 3.5 `PATCH /api/v1/admin/listings/:id/suspend`
Transitions `APPROVED` → `SUSPENDED` (immediately hides listing from customer search). Requires `{ "reason": "..." }` and records `ListingApproval(action: SUSPENDED)`.

### 3.6 `PATCH /api/v1/admin/listings/:id/reinstate`
Transitions `SUSPENDED` → `APPROVED` and records `ListingApproval(action: REINSTATED)`. Optional `{ "reason": "..." }`.
