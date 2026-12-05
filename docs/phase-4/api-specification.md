# Parqorbit – Phase 4 REST API Specification

All responses use the standard envelope:
- Success: `{ "success": true, "data": { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details"?: { ... } } }`

---

## 1. Public Availability & Pricing Quote APIs (Rate-Limited)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/v1/parking/:listingId/availability/check` | Body `{ vehicleType, startTime, endTime }`. Returns live capacity (`totalCapacity`, `occupiedCapacity`, `remainingCapacity`, `operatingHoursOk`). |
| `POST` | `/api/v1/parking/:listingId/quote` | Body `{ vehicleType, startTime, endTime, paymentMode? }`. Returns availability + authoritative integer-paise INR pricing breakdown. |

---

## 2. Customer Booking APIs (`CUSTOMER` Role Required)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/v1/bookings` | Strict body `{ listingId, vehicleType, vehiclePlateNumber, vehicleMakeModel?, startTime, endTime, paymentMode?, idempotencyKey? }` (+ optional `Idempotency-Key` header). Returns `201` (or `200` on idempotent replay). |
| `GET` | `/api/v1/bookings` | Paginated customer reservations (`?status=&bucket=upcoming|active|completed|cancelled|expired|all&page=&limit=`) + status summary. |
| `GET` | `/api/v1/bookings/:id` | Customer-scoped booking detail (`404` if not customer's booking). |
| `GET` | `/api/v1/bookings/:id/qr` | Decrypts and returns active single-use QR credential strictly for `CONFIRMED` bookings owned by the caller. |
| `POST` | `/api/v1/bookings/:id/cancel` | Body `{ reason? }`. Releases hold/capacity and revokes QR credential. |
| `POST` | `/api/v1/bookings/:id/reschedule` | Body `{ startTime, endTime, reason? }`. Re-locks capacity, re-validates hours/availability, and recalculates pricing. |

---

## 3. Owner Booking, Verification & Session APIs (`OWNER` Role Required)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/owners/bookings` | Owner-scoped reservations (`?status=&bucket=today|upcoming|active|completed|cancelled|expired|all&listingId=&search=&date=&page=&limit=`) + KPI summary. |
| `GET` | `/api/v1/owners/bookings/:id` | Owner-scoped booking detail (`404` for other owners' listings). |
| `GET` | `/api/v1/owners/parking-sessions` | Active and completed `ParkingSession` audit log (`?status=ACTIVE|COMPLETED&listingId=&page=&limit=`). |
| `POST` | `/api/v1/owners/bookings/verify-entry` | Rate-limited. Body `{ qrToken?, bookingReference? }`. Validates ownership, status, window, and single-use credential without mutating state. |
| `POST` | `/api/v1/owners/bookings/:id/check-in` | Rate-limited. Body `{ qrToken?, bookingReference?, notes? }`. Marks QR `USED`, creates `ParkingSession(ACTIVE)`, transitions booking to `ACTIVE`. |
| `POST` | `/api/v1/owners/bookings/:id/check-out` | Strict body `{ notes? }`. Server-calculates duration, grace period, overtime, and final amount; completes session and updates `PaymentObligation`. |

---

## 4. Admin Booking Oversight APIs (`ADMIN` Role Required)

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/admin/bookings` | Platform-wide read-only booking list (`?status=&paymentStatus=&listingId=&search=&customerEmail=&ownerEmail=&date=&page=&limit=`). |
| `GET` | `/api/v1/admin/bookings/:id` | Full booking audit record including customer, owner, session, payment ledger, and status history. |
