# ParkEase Phase 2 — REST API Specification

Base URL (development): `http://localhost:4000/api/v1`

## Response Envelope

**Success:**
```json
{
  "success": true,
  "data": {}
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message",
    "details": {}
  }
}
```

---

## 1. Customer & Owner Email OTP Authentication

### `POST /api/v1/auth/email/request-otp`
Requests a 6-digit single-use OTP for `CUSTOMER` or `OWNER` authentication.

- **Rate Limit:** IP + normalized email + 60-second resend cooldown
- **Request Body:**
  ```json
  {
    "email": "driver@example.com",
    "intendedRole": "CUSTOMER"
  }
  ```
  `intendedRole` accepts `"CUSTOMER"` or `"OWNER"` only. (`"ADMIN"` is rejected with `400 VALIDATION_ERROR` on this public endpoint.)
- **200 OK (Generic anti-enumeration response):**
  ```json
  {
    "success": true,
    "data": {
      "message": "If this email is eligible for sign-in, a 6-digit verification code has been sent.",
      "expiresInSeconds": 600,
      "resendCooldownSeconds": 60
    }
  }
  ```
- **429 Too Many Requests:** `OTP_COOLDOWN` (`Please wait before requesting another OTP.`) or `RATE_LIMITED`
- **503 Service Unavailable:** `EMAIL_DELIVERY_FAILED` (challenge invalidated; OTP never exposed)

### `POST /api/v1/auth/email/verify-otp`
Verifies a 6-digit OTP for `CUSTOMER` or `OWNER`, auto-creates user/role/profile transactionally when appropriate, and issues an access JWT + HttpOnly refresh cookie + CSRF cookie.

- **Request Body:**
  ```json
  {
    "email": "driver@example.com",
    "otp": "482910",
    "intendedRole": "CUSTOMER"
  }
  ```
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "expiresInSeconds": 900,
      "activeRole": "CUSTOMER",
      "isNewUser": true,
      "user": {
        "id": "uuid",
        "email": "driver@example.com",
        "emailVerified": true,
        "accountStatus": "ACTIVE",
        "roles": ["CUSTOMER"],
        "customerProfile": { "displayName": null },
        "ownerProfile": null
      }
    }
  }
  ```
- **Error Codes:**
  - `400 INVALID_OTP` (`"Invalid OTP."`)
  - `400 OTP_EXPIRED` (`"OTP expired."`)
  - `429 OTP_MAX_ATTEMPTS` (`"Too many incorrect attempts."`)
  - `403 ACCOUNT_INACTIVE`

---

## 2. Admin Email OTP Authentication (Separate Endpoints)

Admin endpoints share the internal OTP and session business logic while strictly enforcing pre-provisioned `ADMIN` accounts.

### `POST /api/v1/auth/admin/email/request-otp`
- **Request Body:**
  ```json
  {
    "email": "admin@parkease.local"
  }
  ```
- **Behavior:** Only generates and emails an OTP if a pre-provisioned `ACTIVE` user already holds the `ADMIN` role. For non-admin or unknown emails, returns the exact same generic `200` response without sending an email to prevent admin email enumeration.

### `POST /api/v1/auth/admin/email/verify-otp`
- **Request Body:**
  ```json
  {
    "email": "admin@parkease.local",
    "otp": "913204"
  }
  ```
- **Behavior:** Verifies OTP strictly for an existing `ACTIVE` user with the `ADMIN` role. Never auto-creates users or assigns `ADMIN`. Returns `200` with `activeRole: "ADMIN"` on success, or `400 INVALID_OTP` / `403 FORBIDDEN` on failure.

---

## 3. Session Lifecycle

### `POST /api/v1/auth/refresh`
- **Auth:** `parkease_refresh` HttpOnly cookie + `X-CSRF-Token` header matching `parkease_csrf` cookie + CORS `Origin` check.
- **Behavior:** Validates refresh token hash, detects token reuse (revoking entire `tokenFamily` on replay), rotates refresh cookie, and returns a fresh short-lived access JWT + current user & roles.

### `POST /api/v1/auth/logout`
- **Auth:** `parkease_refresh` cookie + `X-CSRF-Token` header.
- **Behavior:** Revokes the active refresh token record in PostgreSQL and clears both `parkease_refresh` and `parkease_csrf` cookies.

### `GET /api/v1/auth/me`
- **Auth:** `Authorization: Bearer <accessToken>`
- **200 OK:** Returns authenticated user profile, available `roles`, `accountStatus`, `customerProfile`, and `ownerProfile` (including `ownerVerificationStatus` when applicable).

---

## 4. Role-Protected Phase 2 Endpoints

| Method & Path | Required Role | Description |
| :--- | :--- | :--- |
| `GET /api/v1/health` | Public | API & database connectivity check |
| `GET /api/v1/users/profile` | `CUSTOMER` (or `OWNER`/`ADMIN`) | Retrieve authenticated user & `CustomerProfile` |
| `PATCH /api/v1/users/profile` | `CUSTOMER` | Update `CustomerProfile.displayName` |
| `GET /api/v1/owners/profile` | `OWNER` | Retrieve authenticated owner's `OwnerProfile` & verification status |
| `PATCH /api/v1/owners/profile` | `OWNER` | Update `displayName`, `businessName`, and optionally submit `INCOMPLETE` → `PENDING_REVIEW` (cannot self-approve) |
| `GET /api/v1/admin/overview` | `ADMIN` (live DB verified) | Minimal RBAC verification endpoint confirming backend `ADMIN` authorization |
