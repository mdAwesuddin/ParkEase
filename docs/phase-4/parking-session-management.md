# Parqorbit – Parking Session Management (Check-In & Check-Out)

## 1. Check-In (`POST /api/v1/owners/bookings/:id/check-in`)

Executed atomically inside a PostgreSQL transaction:
1. Confirms listing belongs to the authenticated `OWNER`.
2. Rejects duplicate check-in (`409 DUPLICATE_CHECKIN`) or non-`CONFIRMED` booking (`409 INVALID_BOOKING_TRANSITION`).
3. Enforces permitted check-in window (`startTime - BOOKING_CHECKIN_EARLY_MINUTES` to `endTime`).
4. Verifies QR token hash (if provided) or manual booking reference, marks `BookingAccessCredential.status = 'USED'`, and wipes `tokenEncrypted`.
5. Creates `ParkingSession(status: ACTIVE, checkedInAt, checkedInByOwnerId, verificationMethod)` and transitions `Booking.status` to `ACTIVE`.
6. Logs `BookingStatusHistory`, emits `booking.checked_in`, and sends Customer & Owner check-in emails.

## 2. Check-Out (`POST /api/v1/owners/bookings/:id/check-out`)

Executed atomically inside a PostgreSQL transaction:
1. Confirms listing belongs to the authenticated `OWNER`.
2. Rejects duplicate check-out (`409 DUPLICATE_CHECKOUT`) or missing active session (`409 NO_ACTIVE_SESSION`).
3. Rejects any client-supplied amount (`checkOutSchema.strict()`).
4. Computes server-authoritative `actualDurationMinutes`, `gracePeriodAppliedMinutes`, `overtimeMinutes`, `overtimeAmountPaise`, and `finalAmountPaise` from the booking's immutable `pricingSnapshotJson`.
5. Marks `ParkingSession.status = 'COMPLETED'`, updates `Booking(status: COMPLETED)` and `PaymentObligation(finalAmountPaise, dueAmountPaise, status)`, logs `BookingStatusHistory`, emits `booking.checked_out`, and sends check-out receipt + payment obligation emails.
