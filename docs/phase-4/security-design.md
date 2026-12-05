# Parqorbit – Phase 4 Security Design

## 1. Access Control & Ownership Enforcement

- **Customer Isolation:** Every `/api/v1/bookings/:id*` query filters `where: { id, customerId: req.auth.userId }`, returning `404` on mismatch.
- **Owner Isolation:** Every `/api/v1/owners/bookings*` and session operation verifies `booking.listing.ownerId === req.auth.userId` inside the service and transaction.
- **Self-Booking Prevention:** `POST /api/v1/bookings` explicitly blocks `listing.ownerId === customerId` with `403 SELF_BOOKING_FORBIDDEN`.
- **Admin Live-DB Authorization:** `/api/v1/admin/bookings*` enforces `authenticate` + live DB `authorize(Role.ADMIN)` and remains unlinked in all public navigation.

## 2. Financial & State-Transition Integrity

- Strict Zod schemas (`.strict()`) on `createBookingSchema` and `checkOutSchema` reject client-submitted prices, `totalAmountPaise`, `finalAmountPaise`, `status`, or `paymentStatus`.
- No API endpoint allows customers or owners to manually mark a booking `PAID` or `REFUNDED`.
- All booking state transitions validate source status inside PostgreSQL transactions and append immutable `BookingStatusHistory` rows.

## 3. Cryptographic & Real-Time Security

- QR tokens use 32 bytes of `crypto.randomBytes`, stored hashed (`HMAC-SHA256`), verified in constant time (`crypto.timingSafeEqual`), single-use, and never sent in emails or logged.
- `verify-entry` and `check-in` endpoints are protected by `createBookingVerifyRateLimiter`.
- Socket.IO handshakes require a verified Bearer access JWT (`JwtService.verifyAccessToken`), and room subscriptions (`subscribe:booking`, `subscribe:listing`) verify database ownership before joining.
