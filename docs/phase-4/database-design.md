# Parqorbit – Phase 4 Database Design

**Database:** PostgreSQL 16 + PostGIS 3.7
**Prisma Schema:** `backend/prisma/schema.prisma`
**Additive Migration:** `backend/prisma/migrations/20261205180000_phase4_booking_engine/migration.sql` (historical Phase 2 & 3 migrations and PostGIS GiST indexes preserved untouched)

---

## 1. Extensions to Existing Models

### `parking_listings` (`ParkingListing`)
Added configurable booking & payment policy columns with safe defaults:
- `payment_policy` (`PaymentPolicy`, default `AFTER_PARKING`)
- `accepting_bookings` (`BOOLEAN`, default `true`)
- `buffer_minutes` (`INTEGER`, default `15`)
- `grace_period_minutes` (`INTEGER`, default `15`)
- `overtime_multiplier` (`DECIMAL(4,2)`, default `1.50`)
- `free_cancellation_minutes` (`INTEGER`, default `60`)
- Default `currency` updated to `'INR'` (existing rows preserved)

---

## 2. New Phase 4 Tables

1. **`bookings` (`Booking`)**: Core reservation record with unique `booking_reference` (`PQ-YYYYMMDD-XXXXXX`), FK to `parking_listings(id)` (`ON DELETE RESTRICT`) and `users(id)` (`ON DELETE RESTRICT`), `vehicle_type`, `vehicle_plate_number`, `vehicle_make_model`, `start_time`, `end_time`, `duration_minutes`, `status`, `payment_policy`, `selected_payment_mode`, `payment_status`, integer-paise financial columns (`base_amount_paise`, `additional_charges_paise`, `discount_paise`, `total_amount_paise`, `amount_payable_now_paise`, `amount_payable_later_paise`, `overtime_minutes`, `overtime_amount_paise`, `final_amount_paise`), immutable `pricing_snapshot_json`, cancellation metadata, `reschedule_count`, and `hold_expires_at`.
   - **CHECK constraints:** `end_time > start_time`, `duration_minutes > 0`, all amounts `>= 0`.
   - **Indexes:** `(listing_id, vehicle_type, status, start_time, end_time)` (overlap lookup), `(customer_id, status, start_time DESC)`, `(status, hold_expires_at)` (hold expiry sweep), `(created_at DESC)`.
2. **`reservation_holds` (`ReservationHold`)**: 1:1 with upfront `Booking`, tracks `expires_at`, `status` (`ACTIVE | CONVERTED | RELEASED | EXPIRED`), `released_at`.
3. **`booking_idempotency_records` (`BookingIdempotencyRecord`)**: Unique `(user_id, idempotency_key)` storing SHA-256 `request_hash`, `booking_id`, and `expires_at`.
4. **`booking_access_credentials` (`BookingAccessCredential`)**: 1:1 with `Booking`, unique HMAC-SHA256 `token_hash`, nullable AES-256-GCM `token_encrypted` (wiped immediately upon use/revocation), `status` (`ACTIVE | USED | REVOKED | EXPIRED`), `valid_from`, `valid_until`, `used_at`, `revoked_at`.
5. **`parking_sessions` (`ParkingSession`)**: 1:1 with `Booking`, tracks `status` (`ACTIVE | COMPLETED`), `checked_in_at`, `checked_in_by_owner_id`, `checked_out_at`, `checked_out_by_owner_id`, `actual_duration_minutes`, `grace_period_applied_minutes`, `overtime_minutes`, `overtime_amount_paise`, `final_amount_paise`, `verification_method` (`QR | MANUAL_REFERENCE`), `notes`.
6. **`payment_records` (`PaymentRecord`)**: Provider ledger (`NONE | DEFERRED_PHASE_5_GATEWAY | PAY_AT_LOCATION`), `amount_paise`, `currency`, `status`, `failure_reason`, `metadata_json`.
7. **`payment_obligations` (`PaymentObligation`)**: 1:1 customer→owner financial obligation (`estimated_amount_paise`, `final_amount_paise`, `paid_amount_paise`, `due_amount_paise`, `status`, `due_at`).
8. **`booking_status_history` (`BookingStatusHistory`)**: Immutable transition audit trail (`actor_user_id` nullable for automated system expiry, `previous_status`, `new_status`, `reason`, `metadata_json`, `created_at`).
