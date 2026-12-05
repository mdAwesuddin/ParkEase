# ParkEase Phase 3 — Entity-Relationship Diagram & Listing Lifecycle

## 1. Complete Phase 2 + Phase 3 ER Diagram

```mermaid
erDiagram
    User {
        uuid id PK
        varchar normalized_email UK
        AccountStatus account_status
    }

    OwnerProfile {
        uuid id PK
        uuid user_id FK, UK
        varchar business_name
        OwnerVerificationStatus owner_verification_status
    }

    ParkingListing {
        uuid id PK
        uuid owner_profile_id FK
        varchar title
        varchar slug UK
        FacilityType facility_type
        varchar address_line1
        varchar neighborhood
        varchar city
        double latitude
        double longitude
        double entrance_latitude
        double entrance_longitude
        geography location
        geography entrance_location
        int clearance_height_cm
        ListingStatus status
        boolean is_24_hours
        timestamptz created_at
        timestamptz updated_at
    }

    ParkingCapacity {
        uuid id PK
        uuid listing_id FK
        VehicleType vehicle_type
        int total_spaces
        int max_clearance_cm
        int ev_charger_count
    }

    ParkingImage {
        uuid id PK
        uuid listing_id FK
        varchar storage_key UK
        varchar url
        int sort_order
        boolean is_primary
        varchar mime_type
        int size_bytes
    }

    ParkingAmenity {
        uuid id PK
        uuid listing_id FK
        AmenityCode amenity
    }

    ParkingOperatingHours {
        uuid id PK
        uuid listing_id FK
        smallint day_of_week
        boolean is_closed
        varchar open_time
        varchar close_time
    }

    ParkingPricing {
        uuid id PK
        uuid listing_id FK
        VehicleType vehicle_type
        int hourly_rate_cents
        int daily_max_cents
        char currency
        boolean is_active
    }

    ListingApproval {
        uuid id PK
        uuid listing_id FK
        uuid actor_user_id FK
        ApprovalAction action
        ListingStatus from_status
        ListingStatus to_status
        text reason
        timestamptz created_at
    }

    User ||--o| OwnerProfile : "owns profile"
    OwnerProfile ||--o{ ParkingListing : "publishes listings"
    ParkingListing ||--|{ ParkingCapacity : "vehicle-class capacity"
    ParkingListing ||--o{ ParkingImage : "has up to 8 images"
    ParkingListing ||--o{ ParkingAmenity : "has amenities"
    ParkingListing ||--o{ ParkingOperatingHours : "weekly schedule"
    ParkingListing ||--|{ ParkingPricing : "pricing rules"
    ParkingListing ||--o{ ListingApproval : "moderation history"
    User ||--o{ ListingApproval : "actor (owner or admin)"
```

---

## 2. Listing Verification & Moderation State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Owner creates listing
    DRAFT --> PENDING_REVIEW : Owner submits complete listing
    PENDING_REVIEW --> APPROVED : Admin approves listing
    PENDING_REVIEW --> REJECTED : Admin rejects with reason
    REJECTED --> PENDING_REVIEW : Owner edits & resubmits
    APPROVED --> SUSPENDED : Admin suspends listing
    SUSPENDED --> APPROVED : Admin reinstates listing
    APPROVED --> PENDING_REVIEW : Owner edits core location or capacity
```

### Key Integrity Rules
- **Visibility Rule:** Only listings in `APPROVED` status (whose parent `OwnerProfile` is also `APPROVED` and `User` is `ACTIVE`) are returned by public customer search and detail endpoints.
- **Re-Review Guard:** Editing critical fields on an `APPROVED` listing (coordinates, address, or capacity) moves it back to `PENDING_REVIEW` so unverified changes cannot bypass moderation; minor cosmetic updates (e.g., description typo) can be configured per business policy.
- **Immutable Audit Trail:** Every state transition writes an append-only row in `listing_approvals` capturing `actor_user_id`, `action`, `from_status`, `to_status`, `reason`, and timestamp.
