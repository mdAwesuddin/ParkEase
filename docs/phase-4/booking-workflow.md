# Parqorbit – Phase 4 Booking Lifecycle & State Machine

## 1. Booking Status Transitions

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT : UPFRONT policy (creates hold)
  [*] --> CONFIRMED : AFTER_PARKING policy (issues QR)
  PENDING_PAYMENT --> EXPIRED : Hold TTL elapsed
  PENDING_PAYMENT --> CANCELLED : Customer cancels hold
  PENDING_PAYMENT --> CONFIRMED : Verified payment confirmation (Phase 5)
  CONFIRMED --> CANCELLED : Customer cancels before start
  CONFIRMED --> ACTIVE : Owner verifies QR / ref & checks in
  ACTIVE --> COMPLETED : Owner checks out & server finalizes charges
```

## 2. Lifecycle Invariants Enforced on the Backend

1. **Creation:** Requires `APPROVED` listing, `acceptingBookings = true`, `ACTIVE` owner account, `customerId !== listing.ownerId` (no self-booking), supported `vehicleType`, valid operating hours, and remaining capacity verified under PostgreSQL row lock.
2. **Idempotency:** Supplying `Idempotency-Key` returns the exact original booking (`200`, `idempotentReplay: true`) for matching payloads and rejects mismatched payloads with `409 IDEMPOTENCY_CONFLICT`.
3. **Cancellation:** Allowed for `CONFIRMED` and `PENDING_PAYMENT` prior to scheduled `startTime`. Atomically releases capacity/hold, revokes active QR credentials (wipes `tokenEncrypted`), updates `PaymentObligation`, appends `BookingStatusHistory`, emits `booking.cancelled`, and dispatches Customer & Owner emails.
4. **Rescheduling:** Allowed for `CONFIRMED` and active `PENDING_PAYMENT`. Re-acquires the PostgreSQL capacity row lock excluding the current booking ID, validates operating hours and capacity, recalculates the authoritative price snapshot, updates QR validity window, increments `rescheduleCount`, and logs history.
5. **Check-In & Check-Out:** Strictly single-use transitions (`CONFIRMED -> ACTIVE -> COMPLETED`) audited with owner user IDs and timestamps.
