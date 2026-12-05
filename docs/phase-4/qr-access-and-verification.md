# Parqorbit – Secure QR Access & Gate Verification

Implemented in `backend/src/modules/bookings/qr.service.ts`, `booking.service.ts`, and `frontend/src/features/bookings/components/{QrCodeDisplay,QrScannerPanel}.tsx`.

## 1. Cryptographic Design

- **Random Non-Sequential Tokens:** `pq1.<32-byte CSPRNG base64url>` — zero sequential booking IDs and zero customer PII embedded in the QR payload.
- **Hashed Lookup & Constant-Time Check:** Stored as unique HMAC-SHA256 `token_hash` (keyed by `QR_TOKEN_SECRET`, falling back to `OTP_HASH_SECRET`) and verified via `crypto.timingSafeEqual`.
- **Encrypted Customer Display:** While `status === ACTIVE`, an AES-256-GCM encrypted copy (`token_encrypted`) allows the authenticated booking customer to display their QR via `GET /api/v1/bookings/:id/qr`. On check-in (`USED`), cancellation (`REVOKED`), or expiration (`EXPIRED`), `token_encrypted` is wiped to `NULL`.
- **Zero Email Leakage:** Email templates never include raw QR tokens; drivers always view their QR pass inside their authenticated dashboard.

## 2. Owner Verification & Replay Defense

- `POST /api/v1/owners/bookings/verify-entry` and `POST /api/v1/owners/bookings/:id/check-in` are rate-limited (`createBookingVerifyRateLimiter`), verify listing ownership (`listing.ownerId === req.auth.userId`), validate booking status (`CONFIRMED`), check-in window (`startTime - BOOKING_CHECKIN_EARLY_MINUTES` through `endTime`), and single-use credential status (`USED` → `409 QR_CREDENTIAL_USED`, `REVOKED` → `409 QR_CREDENTIAL_REVOKED`, `EXPIRED` → `409 QR_CREDENTIAL_EXPIRED`).
- **Dual Mode UI:** `QrScannerPanel` supports browser camera QR scanning (`html5-qrcode`) with graceful permission-denial fallback AND manual booking reference (`PQ-...`) verification.
