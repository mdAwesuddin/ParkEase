# ParkEase – Phase 3 REST API Specification

All responses follow the unified ParkEase envelope:
- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": { ... } } }`

---

## 1. Owner Listing Management APIs

Requires `Authorization: Bearer <accessToken>` and live DB `OWNER` role. Every `:id` operation strictly enforces `listing.ownerId === req.auth.userId` (returning `404` otherwise). Strict Zod schemas reject `status`, `ownerId`, and `publishedAt` mutations.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/owners/parking-listings` | Create a new `DRAFT` parking listing with coordinates (PostGIS synced), capacities, pricing, amenities, and operating hours. |
| `GET` | `/api/v1/owners/parking-listings` | List authenticated owner's listings (`?status=&page=&limit=`) with status breakdown counts. |
| `GET` | `/api/v1/owners/parking-listings/:id` | Retrieve full owner-scoped listing details including `approvalHistory`. |
| `PATCH` | `/api/v1/owners/parking-listings/:id` | Update listing details. Editing an `APPROVED` listing automatically transitions status to `PENDING_REVIEW` and logs history. Blocked for `SUSPENDED` listings (`409`). |
| `DELETE` | `/api/v1/owners/parking-listings/:id` | Delete a `DRAFT` or `REJECTED` listing and clean up stored images. |
| `POST` | `/api/v1/owners/parking-listings/:id/submit` | Validate completeness (title, description, address, coordinates, >=1 capacity, >=1 pricing, >=1 image) and transition `DRAFT`/`REJECTED` → `PENDING_REVIEW`. |

### Parking Image Management APIs (Owner-scoped)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/owners/parking-listings/:id/images` | Upload `multipart/form-data` (`image` field, optional `altText`). Validates size (<=5 MB), MIME type, and JPEG/PNG/WebP magic bytes. Auto-marks first image as primary. Max 8 images/listing. |
| `DELETE` | `/api/v1/owners/parking-listings/:id/images/:imageId` | Delete image from DB and storage; promotes next image if primary was deleted. |
| `PATCH` | `/api/v1/owners/parking-listings/:id/images/:imageId/primary` | Transactionally switch primary image. |
| `PATCH` | `/api/v1/owners/parking-listings/:id/images/reorder` | Reorder listing gallery (`{ "imageIds": ["uuid1", "uuid2"] }`). |

---

## 2. Customer Public Discovery APIs

Public read-only endpoints protected by `searchRateLimiter` (default 120 req / 15 min per IP). Strictly return `APPROVED` listings owned by `ACTIVE` users. Private owner contact fields (`contactName`, `contactPhone`, `contactEmail`, `owner.email`) are stripped at serialization time.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/parking/amenities` | Retrieve the structured 10-item `ParkingAmenity` catalog. |
| `GET` | `/api/v1/parking/geocode?q=...` | Server-side cached destination lookup via `GeocodingProvider`. |
| `GET` | `/api/v1/parking/search` | Spatial & filtered search. Supports `lat`, `lng`, `radiusMeters`, `radiusKm` (<=50), `destination`, `city`, `vehicleType`, `minPrice`, `maxPrice`, `category`, `amenities` (comma-separated codes), `covered`, `openParking`, `evCharging`, `cctv`, `security`, `access247`, `sortBy` (`nearest`, `price_asc`, `price_desc`), `page`, `limit` (<=50). |
| `GET` | `/api/v1/parking/:id` | Public listing detail by UUID or slug. Optional `?lat=&lng=` computes `distanceMeters`. Returns `404` for non-approved listings. Includes `capacityNotice: "OWNER_CONFIGURED_CAPACITY"`. |

---

## 3. Admin Listing Moderation APIs

Requires `Authorization: Bearer <accessToken>` and live DB `ADMIN` role.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/admin/overview` | Platform overview including `totalUsers`, `pendingOwnerReviews`, `pendingListingReviews`, and `approvedListings`. |
| `GET` | `/api/v1/admin/parking-listings` | Paginated moderation queue (`?status=&city=&search=&page=&limit=`) with status summary counts. |
| `GET` | `/api/v1/admin/parking-listings/:id` | Full audit view including owner profile/email, private site contact, gallery, coordinates, pricing, capacities, and `approvalHistory`. |
| `POST` | `/api/v1/admin/parking-listings/:id/approve` | Body `{ "note"?: string }`. Transitions submitted/rejected/suspended listing to `APPROVED`, sets `publishedAt`, logs history. |
| `POST` | `/api/v1/admin/parking-listings/:id/reject` | Body `{ "reason": string }` (mandatory, >=5 chars). Transitions to `REJECTED`, stores `rejectionReason`, logs history. |
| `POST` | `/api/v1/admin/parking-listings/:id/suspend` | Body `{ "reason": string }` (mandatory, >=5 chars). Transitions to `SUSPENDED`, removes from public discovery immediately, logs history. |
