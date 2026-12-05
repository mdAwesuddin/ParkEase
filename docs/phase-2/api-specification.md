# ParkEase Phase 2 — REST API Specification

> **Base Prefix:** `/api/v1`
> **Local Development Base URL:** `http://localhost:4000/api/v1`
> **Content-Type:** `application/json`

---

## 1. Standard Response Envelopes & Error Codes

### Success Envelope
```json
{
  "success": true,
  "data": {}
}
```

### Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable message",
    "details": {}
  }
}
```

### Canonical Error Codes
| HTTP | Code | Meaning |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Request failed Zod schema validation (invalid email, malformed 6-digit OTP, disallowed field) |
| `400` | `INVALID_OTP` | OTP did not match active challenge or challenge already consumed (includes `remainingAttempts` when applicable) |
| `400` | `OTP_EXPIRED` | Active OTP challenge passed its 10-minute `expiresAt` boundary |
| `401` | `UNAUTHORIZED` | Missing or invalid Bearer access JWT |
| `401` | `TOKEN_EXPIRED` | Access JWT signature valid, but `exp` has elapsed (frontend triggers silent `/auth/refresh`) |
| `401` | `INVALID_REFRESH_TOKEN` | Refresh cookie missing, unknown, or expired |
| `401` | `REFRESH_TOKEN_REUSE_DETECTED` | Previously rotated/revoked refresh token was replayed; entire `tokenFamily` revoked |
| `403` | `CSRF_INVALID` | Missing/mismatched `X-CSRF-Token` header or disallowed `Origin` on cookie-authenticated route |
| `403` | `FORBIDDEN` | Authenticated user lacks required role (`CUSTOMER`, `OWNER`, or `ADMIN`) |
| `403` | `ACCOUNT_INACTIVE` | User `accountStatus` is `SUSPENDED` or `DISABLED` |
| `404` | `NOT_FOUND` | Endpoint or profile resource not found |
| `429` | `OTP_COOLDOWN` | Requested new OTP within 60-second resend cooldown (`details.retryAfterSeconds`) |
| `429` | `OTP_MAX_ATTEMPTS` | Challenge locked after 5 incorrect verification attempts |
| `429` | `RATE_LIMITED` | IP address or normalized email exceeded request rate limit window |
| `503` | `EMAIL_DELIVERY_FAILED` | SMTP transport unavailable; challenge invalidated safely without exposing OTP |

---

## 2. Health Check

### `GET /api/v1/health`
- **Auth:** Public
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "status": "ok",
      "service": "parkease-backend",
      "database": "connected"
    }
  }
  ```

---

## 3. Customer & Owner Email OTP Endpoints (Unified)

### 3.1 `POST /api/v1/auth/email/request-otp`
- **Auth:** Public
- **Rate Limits:** Dual IP + normalized email limiter; 60-second per-(email, role) cooldown
- **Request Body:**
  ```json
  {
    "email": "Alex.Driver@Example.com",
    "intendedRole": "CUSTOMER"
  }
  ```
  - `intendedRole`: `"CUSTOMER"` | `"OWNER"` only. Supplying `"ADMIN"` fails with `400 VALIDATION_ERROR`.
- **200 OK (Generic anti-enumeration response — never contains OTP):**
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
- **429 Cooldown Example:**
  ```json
  {
    "success": false,
    "error": {
      "code": "OTP_COOLDOWN",
      "message": "Please wait before requesting another OTP.",
      "details": { "retryAfterSeconds": 47 }
    }
  }
  ```

### 3.2 `POST /api/v1/auth/email/verify-otp`
- **Auth:** Public (Dual IP + normalized email limiter)
- **Request Body:**
  ```json
  {
    "email": "alex.driver@example.com",
    "otp": "482910",
    "intendedRole": "CUSTOMER"
  }
  ```
- **Response Headers:**
  - `Set-Cookie: parkease_refresh=<opaque-token>; HttpOnly; Path=/api/v1/auth; SameSite=Lax` (`; Secure` in production)
  - `Set-Cookie: parkease_csrf=<csrf-token>; Path=/; SameSite=Lax` (`; Secure` in production)
- **200 OK (New Customer Example):**
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "expiresInSeconds": 900,
      "activeRole": "CUSTOMER",
      "isNewUser": true,
      "user": {
        "id": "b1c2d3e4-5678-4abc-9def-0123456789ab",
        "email": "alex.driver@example.com",
        "emailVerified": true,
        "accountStatus": "ACTIVE",
        "roles": ["CUSTOMER"],
        "customerProfile": {
          "id": "c1d2e3f4-...",
          "displayName": null,
          "createdAt": "2026-12-05T12:00:00.000Z",
          "updatedAt": "2026-12-05T12:00:00.000Z"
        },
        "ownerProfile": null,
        "createdAt": "2026-12-05T12:00:00.000Z",
        "updatedAt": "2026-12-05T12:00:00.000Z"
      }
    }
  }
  ```
- **Multi-Role Behavior:** When the same verified email later completes `verify-otp` with `intendedRole: "OWNER"`, the existing `User` is reused (`isNewUser: false`), `roles` becomes `["CUSTOMER", "OWNER"]`, and `ownerProfile` is created with `ownerVerificationStatus: "INCOMPLETE"`.

---

## 4. Admin Email OTP Endpoints (Separate)

Admin endpoints share the internal OTP/session services while enforcing that **only pre-provisioned `ACTIVE` users already holding `ADMIN`** may authenticate.

### 4.1 `POST /api/v1/auth/admin/email/request-otp`
- **Request Body:**
  ```json
  {
    "email": "admin@parkease.local"
  }
  ```
- **200 OK (Always generic — zero email sent for non-admin or unknown accounts):**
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

### 4.2 `POST /api/v1/auth/admin/email/verify-otp`
- **Request Body:**
  ```json
  {
    "email": "admin@parkease.local",
    "otp": "913204"
  }
  ```
- **200 OK:** Same token/cookie envelope as `verify-otp` with `activeRole: "ADMIN"` and `isNewUser: false`. Never creates a user or assigns `ADMIN`.

---

## 5. Session Lifecycle Endpoints

### 5.1 `POST /api/v1/auth/refresh`
- **Auth:** `Cookie: parkease_refresh=<token>; parkease_csrf=<csrf>` + `X-CSRF-Token: <csrf>` + valid `Origin`
- **Behavior:** Validates refresh token hash, rotates cookie (`replacedByTokenId`), revokes entire `tokenFamily` on reuse detection, issues fresh short-lived access JWT.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "expiresInSeconds": 900,
      "user": { "id": "...", "email": "...", "roles": ["CUSTOMER", "OWNER"] }
    }
  }
  ```

### 5.2 `POST /api/v1/auth/logout`
- **Auth:** `Cookie: parkease_refresh=<token>; parkease_csrf=<csrf>` + `X-CSRF-Token: <csrf>`
- **Behavior:** Revokes the active refresh token row in PostgreSQL and clears both `parkease_refresh` and `parkease_csrf` cookies.
- **200 OK:**
  ```json
  {
    "success": true,
    "data": { "message": "Logged out successfully." }
  }
  ```

### 5.3 `GET /api/v1/auth/me`
- **Auth:** `Authorization: Bearer <accessToken>`
- **200 OK:** Returns `{ user }` including `roles`, `accountStatus`, `customerProfile`, and `ownerProfile` (with `ownerVerificationStatus` when applicable).

---

## 6. Role-Protected Profile & Verification Endpoints

### 6.1 Customer Profile (`CUSTOMER`)
- **`GET /api/v1/users/profile`** — Requires `Authorization: Bearer` + `CUSTOMER` role. Returns `CustomerProfile` + user summary.
- **`PATCH /api/v1/users/profile`** — Body `{ "displayName": "Alex Rivera" }`. Updates `CustomerProfile.displayName`.

### 6.2 Owner Profile & Onboarding (`OWNER`)
- **`GET /api/v1/owners/profile`** — Requires `Authorization: Bearer` + `OWNER` role. Returns `OwnerProfile` and `ownerVerificationStatus`.
- **`PATCH /api/v1/owners/profile`** — Strict Zod schema (rejects unknown fields such as `ownerVerificationStatus` to block self-approval):
  ```json
  {
    "displayName": "Maya Patel",
    "businessName": "Mercer Deck Operations LLC",
    "submitForReview": true
  }
  ```
  - When `submitForReview: true` and current status is `INCOMPLETE` or `REJECTED` (with both names provided), transitions `ownerVerificationStatus` to `PENDING_REVIEW`.

### 6.3 Admin RBAC & Owner Verification (`ADMIN`)
- **`GET /api/v1/admin/overview`** — Requires `Authorization: Bearer` + live DB `ADMIN` check. Minimal Phase 2 RBAC verification endpoint returning `rbacVerified: true` and basic user/pending-owner counts.
- **`PATCH /api/v1/admin/owners/:userId/verification`** — Requires `ADMIN` role. Body `{ "ownerVerificationStatus": "APPROVED" | "REJECTED" | "PENDING_REVIEW" | "INCOMPLETE" }`. Sole authorized path for approving or rejecting owner verification.
