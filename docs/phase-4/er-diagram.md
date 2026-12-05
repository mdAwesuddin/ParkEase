# Parqorbit – Phase 4 Entity-Relationship Diagram

```mermaid
erDiagram
  USER ||--o{ PARKING_LISTING : owns
  USER ||--o{ BOOKING : reserves
  USER ||--o{ PARKING_SESSION : operates
  USER ||--o{ BOOKING_STATUS_HISTORY : triggers

  PARKING_LISTING ||--o{ PARKING_CAPACITY : defines
  PARKING_LISTING ||--o{ PARKING_PRICING : configures
  PARKING_LISTING ||--o{ PARKING_OPERATING_HOURS : schedules
  PARKING_LISTING ||--o{ BOOKING : hosts
  PARKING_LISTING ||--o{ RESERVATION_HOLD : holds

  BOOKING ||--o| RESERVATION_HOLD : protected_by
  BOOKING ||--o| BOOKING_ACCESS_CREDENTIAL : unlocks_with
  BOOKING ||--o| PARKING_SESSION : tracked_by
  BOOKING ||--o{ PAYMENT_RECORD : logs
  BOOKING ||--o| PAYMENT_OBLIGATION : creates
  BOOKING ||--o{ BOOKING_STATUS_HISTORY : audits

  BOOKING {
    uuid id PK
    varchar booking_reference UK
    uuid listing_id FK
    uuid customer_id FK
    enum vehicle_type
    varchar vehicle_plate_number
    timestamp start_time
    timestamp end_time
    int duration_minutes
    enum status
    enum payment_policy
    enum selected_payment_mode
    enum payment_status
    int total_amount_paise
    int final_amount_paise
    jsonb pricing_snapshot_json
    timestamp hold_expires_at
  }

  RESERVATION_HOLD {
    uuid id PK
    uuid booking_id FK, UK
    uuid listing_id FK
    enum vehicle_type
    timestamp start_time
    timestamp end_time
    timestamp expires_at
    enum status
  }

  BOOKING_ACCESS_CREDENTIAL {
    uuid id PK
    uuid booking_id FK, UK
    varchar token_hash UK
    text token_encrypted
    enum status
    timestamp valid_from
    timestamp valid_until
    timestamp used_at
    timestamp revoked_at
  }

  PARKING_SESSION {
    uuid id PK
    uuid booking_id FK, UK
    enum status
    timestamp checked_in_at
    uuid checked_in_by_owner_id FK
    timestamp checked_out_at
    uuid checked_out_by_owner_id FK
    int actual_duration_minutes
    int overtime_minutes
    int overtime_amount_paise
    int final_amount_paise
    varchar verification_method
  }

  PAYMENT_RECORD {
    uuid id PK
    uuid booking_id FK
    enum provider
    int amount_paise
    enum status
  }

  PAYMENT_OBLIGATION {
    uuid id PK
    uuid booking_id FK, UK
    uuid customer_id
    uuid owner_id
    int estimated_amount_paise
    int final_amount_paise
    int due_amount_paise
    enum status
  }

  BOOKING_STATUS_HISTORY {
    uuid id PK
    uuid booking_id FK
    uuid actor_user_id FK
    enum previous_status
    enum new_status
    text reason
    timestamp created_at
  }

  BOOKING_IDEMPOTENCY_RECORD {
    uuid id PK
    uuid user_id
    varchar idempotency_key
    varchar request_hash
    uuid booking_id
    timestamp expires_at
  }
```
