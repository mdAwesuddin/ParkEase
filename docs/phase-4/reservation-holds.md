# Parqorbit – Temporary Reservation Holds

Implemented in `backend/src/modules/bookings/availability.service.ts`, `booking.service.ts`, and `server.ts`.

## 1. Hold Lifecycle

1. Created atomically inside `createBooking` when `selectedPaymentMode === 'UPFRONT'`.
2. Default TTL is `BOOKING_HOLD_TTL_MINUTES` (15 minutes), persisted on both `bookings.hold_expires_at` and `reservation_holds.expires_at`.
3. **Capacity Consumption:** While `status = 'PENDING_PAYMENT' AND hold_expires_at > NOW()`, the hold consumes 1 unit of capacity for `(listingId, vehicleType)` over its buffered window.
4. **Immediate Expiry Safety:** Even before any cleanup job executes, `countOverlappingOccupied` strictly requires `hold_expires_at > NOW()`, so expired holds immediately stop consuming capacity.
5. **Cancellation / Release:** Cancelling a `PENDING_PAYMENT` booking transitions `ReservationHold.status` to `RELEASED` and sets `releasedAt`.
6. **Periodic Sweeper:** `server.ts` runs `bookingService.expireStaleHolds()` on an unref'd interval (`BOOKING_HOLD_SWEEP_INTERVAL_MS`, default 60s), atomically transitioning expired holds to `BookingStatus.EXPIRED`, `HoldStatus.EXPIRED`, `PaymentStatus.FAILED`, logging system `BookingStatusHistory`, emitting `booking.expired`, and emailing the customer.
