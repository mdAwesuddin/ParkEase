# ParkEase – Phase 3 Entity-Relationship Diagram

The diagram below reflects the implemented PostgreSQL + PostGIS schema across Phases 2 and 3.

```mermaid
erDiagram
  USER ||--o{ USER_ROLE : has
  USER ||--o| CUSTOMER_PROFILE : has
  USER ||--o| OWNER_PROFILE : has
  USER ||--o{ REFRESH_TOKEN : owns
  USER ||--o{ PARKING_LISTING : owns
  USER ||--o{ LISTING_APPROVAL_HISTORY : acts_as

  PARKING_LISTING ||--o{ PARKING_CAPACITY : defines
  PARKING_LISTING ||--o{ PARKING_IMAGE : displays
  PARKING_LISTING ||--o{ LISTING_AMENITY : offers
  PARKING_AMENITY ||--o{ LISTING_AMENITY : linked_to
  PARKING_LISTING ||--o{ PARKING_OPERATING_HOURS : operates
  PARKING_LISTING ||--o{ PARKING_PRICING : charges
  PARKING_LISTING ||--o{ LISTING_APPROVAL_HISTORY : audited_by

  USER {
    uuid id PK
    varchar normalized_email UK
    enum account_status
  }

  PARKING_LISTING {
    uuid id PK
    uuid owner_id FK
    varchar title
    varchar slug UK
    enum category
    varchar address_line1
    varchar city
    varchar state
    varchar postal_code
    decimal latitude
    decimal longitude
    decimal entrance_latitude
    decimal entrance_longitude
    geography location "GiST indexed"
    geography entrance_location "GiST indexed"
    varchar contact_phone "Private"
    varchar contact_email "Private"
    enum status
    text rejection_reason
    timestamp submitted_at
    timestamp published_at
  }

  PARKING_CAPACITY {
    uuid id PK
    uuid listing_id FK
    enum vehicle_type
    int total_capacity
    int max_height_cm
  }

  PARKING_IMAGE {
    uuid id PK
    uuid listing_id FK
    varchar storage_key UK
    varchar public_url
    varchar mime_type
    int file_size_bytes
    boolean is_primary
    int sort_order
  }

  PARKING_AMENITY {
    uuid id PK
    varchar code UK
    varchar name
    varchar category
    varchar icon_key
  }

  LISTING_AMENITY {
    uuid id PK
    uuid listing_id FK
    uuid amenity_id FK
  }

  PARKING_OPERATING_HOURS {
    uuid id PK
    uuid listing_id FK
    int day_of_week
    boolean is_closed
    boolean is_24_hours
    varchar open_time
    varchar close_time
    boolean is_overnight
  }

  PARKING_PRICING {
    uuid id PK
    uuid listing_id FK
    enum vehicle_type "Nullable default"
    decimal hourly_rate
    decimal daily_rate
    decimal overnight_rate
    int min_duration_minutes
    decimal additional_charges
    varchar currency
  }

  LISTING_APPROVAL_HISTORY {
    uuid id PK
    uuid listing_id FK
    uuid actor_user_id FK
    enum previous_status
    enum new_status
    text reason
    timestamp created_at
  }
```
