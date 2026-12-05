# Parqorbit – Availability Calculation & Concurrency Control

## 1. Authoritative Availability Formula

Implemented in `backend/src/modules/bookings/availability.service.ts`:

For a given `(listingId, vehicleType, startTime, endTime)`:
1. Verify `listing.status === 'APPROVED'`, `listing.acceptingBookings === true`, and `listing.owner.accountStatus === 'ACTIVE'`.
2. Verify `parking_capacities` contains `totalCapacity > 0` for `vehicleType`. Capacities for distinct vehicle categories (`TWO_WHEELER`, `SEDAN`, `EV`, etc.) are completely independent.
3. Validate `startTime` / `endTime` against `parking_operating_hours` (24/7, closed days, standard windows, and overnight spillover shifts).
4. Apply the listing's configurable turnaround `bufferMinutes`:
   - `bufferedStart = startTime - bufferMinutes`
   - `bufferedEnd = endTime + bufferMinutes`
5. Count overlapping capacity-consuming bookings where:
   - `status IN ('CONFIRMED', 'ACTIVE')` **OR** `(status = 'PENDING_PAYMENT' AND hold_expires_at > NOW())`
   - AND `b.start_time < bufferedEnd AND b.end_time > bufferedStart`
   - Expired holds (`hold_expires_at <= NOW()`), `CANCELLED`, `EXPIRED`, `COMPLETED`, and `NO_SHOW` bookings are always excluded—even if the periodic cleanup sweeper has not run yet.
6. `remainingCapacity = MAX(0, totalCapacity - occupiedCapacity)`.

---

## 2. PostgreSQL Row-Level Concurrency Protection

Inside `prisma.$transaction`, `lockAndVerifyCapacityInTx` executes:

```sql
SELECT id, total_capacity
FROM "parking_capacities"
WHERE listing_id = $1::uuid AND vehicle_type = $2::"VehicleType"
FOR UPDATE
```

- All concurrent booking or reschedule requests targeting the same `(listingId, vehicleType)` serialize cleanly on that single row lock until commit/rollback.
- Requests for different listings or different vehicle types at the same listing proceed concurrently without contention.
- Verified with a real PostgreSQL concurrency test (`backend/tests/integration/booking.concurrency.test.ts`): 6 simultaneous overlapping `TWO_WHEELER` bookings against `totalCapacity = 2` produce **exactly 2 `201 Created` and 4 `409 CAPACITY_EXHAUSTED`**, while a simultaneous `SEDAN` booking succeeds independently.
