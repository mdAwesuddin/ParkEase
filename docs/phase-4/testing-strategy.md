# Parqorbit – Phase 4 Testing Strategy & Verification Results

## 1. Automated Backend Tests (Vitest + Supertest + Real PostgreSQL)

- **`tests/unit/pricing-and-qr.test.ts`**: Integer-paise conversion, hourly/daily/overnight/vehicle-specific pricing, minimum duration, additional fees, grace period & overtime math, operating hours validation, and QR CSPRNG/HMAC/AES-GCM roundtrip.
- **`tests/integration/booking.lifecycle.test.ts`**: Approved vs draft/suspended listings, self-booking `403`, price/status tampering `400`, idempotent replay (`200`) & payload conflict (`409`), `UPFRONT` holds without fake `PAID`, expired hold immediate capacity release & sweeper `EXPIRED` transition, cancellation, rescheduling, and Customer/Owner/Admin RBAC isolation.
- **`tests/integration/booking.concurrency.test.ts`**: Real PostgreSQL concurrency proof—6 simultaneous overlapping `TWO_WHEELER` bookings against `totalCapacity = 2` yield exactly 2 `201 Created` + 4 `409 CAPACITY_EXHAUSTED`, while a simultaneous `SEDAN` booking succeeds independently.
- **`tests/integration/sessions-qr-realtime.test.ts`**: QR verification, email non-leakage check, invalid/unauthorized/replayed QR rejection, check-in, duplicate check-in/out protection, server-side overtime finalization, and real Socket.IO authentication & forbidden room-subscription tests.
- **Full Regression:** All Phase 2 (22) and Phase 3 (9) tests continue passing alongside Phase 4 (9) → **14/14 files, 40/40 tests passing**.

## 2. Automated Frontend Tests (Vitest + React Testing Library)

- **`src/features/bookings/__tests__/BookingWorkflow.test.tsx`**: `CustomerBookingDetailPage` QR pass & cancellation dialog, `QrScannerPanel` manual reference verify + Check-In + Check-Out flow, and `AdminBookingsPage` oversight view.
- **Full Regression:** All Phase 2 auth (13) and Phase 3 listing/discovery/moderation (5) tests continue passing alongside Phase 4 (3) → **8/8 files, 21/21 tests passing**.

## 3. Live End-to-End Browser Verification

Verified live against PostgreSQL 16 + PostGIS 3.7 + Mailpit + Express/Socket.IO backend + Vite frontend across desktop (`1280x800`) and mobile (`390x844`) viewports.
