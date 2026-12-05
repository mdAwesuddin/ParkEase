# ParkEase Phase 2 — Authentication & Session Workflows

---

## 1. Customer & Owner Email OTP Flow

```mermaid
sequenceDiagram
    actor User
    participant FE as React Frontend (RTK Query)
    participant API as Express Auth API
    participant DB as PostgreSQL (Prisma)
    participant Mail as EmailService -> Mailpit

    User->>FE: Enter email on /user/login or /owner/login
    FE->>API: POST /api/v1/auth/email/request-otp { email, intendedRole }
    API->>API: Zod validate + normalizeEmail(trim/lower) + IP/email rate limit
    API->>DB: Check latest active challenge resend_available_at
    alt Within 60s cooldown
        API-->>FE: 429 OTP_COOLDOWN { retryAfterSeconds }
    else Eligible
        API->>API: crypto.randomInt(0, 1_000_000) -> 6-digit OTP
        API->>API: HMAC-SHA256(normalizedEmail:intendedRole:otp, OTP_HASH_SECRET)
        API->>DB: Tx: invalidate prior active challenges + insert new OtpChallenge
        API->>Mail: Send branded HTML + text OTP email via Nodemailer
        alt SMTP fails
            API->>DB: Mark new OtpChallenge invalidated_at = NOW()
            API-->>FE: 503 EMAIL_DELIVERY_FAILED (OTP never logged/returned)
        else Delivered
            API-->>FE: 200 Generic success { message, expiresInSeconds: 600, resendCooldownSeconds: 60 }
        end
    end

    User->>Mail: Open Mailpit Web Inbox (http://localhost:8025) & read 6-digit OTP
    User->>FE: Enter 6-digit OTP
    FE->>API: POST /api/v1/auth/email/verify-otp { email, otp, intendedRole }
    API->>DB: Find latest active OtpChallenge for (normalizedEmail, AUTH_LOGIN, intendedRole)
    API->>API: Check expiry, attempts < 5, timingSafeEqual(hash)
    alt Invalid OTP
        API->>DB: Atomic UPDATE attempts = attempts + 1
        API-->>FE: 400 INVALID_OTP { remainingAttempts } or 429 OTP_MAX_ATTEMPTS
    else Valid OTP
        API->>DB: Atomic UPDATE consumed_at = NOW() WHERE id=? AND consumed_at IS NULL AND attempts < 5
        API->>DB: Tx: Upsert User + UserRole(intendedRole) + CustomerProfile or OwnerProfile(INCOMPLETE)
        API->>DB: Create RefreshToken (HMAC hash + token_family)
        API-->>FE: 200 Set-Cookie (HttpOnly refresh + CSRF) + { accessToken, user, activeRole }
        FE->>FE: Store accessToken in Redux memory -> navigate to /account or /owner/onboarding
    end
```

---

## 2. Multi-Role Assignment Flow (Existing Customer Becoming an Owner)

1. A driver signs in on `/user/login` with `alex@example.com` (`intendedRole: "CUSTOMER"`).
   - Creates `User(normalized_email = "alex@example.com")`, `UserRole(CUSTOMER)`, and `CustomerProfile`.
2. Later, the same user visits `/owner/login` (either directly or via **"Become a Parking Owner"** on `/account`) using `Alex@Example.com` (`intendedRole: "OWNER"`).
3. After successful OTP verification:
   - Backend looks up `User` by `normalized_email = "alex@example.com"` and finds the existing row (`isNewUser: false`).
   - Backend upserts `UserRole(OWNER)` alongside the existing `UserRole(CUSTOMER)`.
   - Backend upserts `OwnerProfile(owner_verification_status = INCOMPLETE)` without modifying `CustomerProfile`.
   - Response returns `user.roles = ["CUSTOMER", "OWNER"]`, both profiles, and redirects to `/owner/onboarding`.
4. The Navbar exposes a **Driver Account / Owner Portal** role switcher so the user moves seamlessly between `/account` and `/owner/onboarding`.

---

## 3. Separate Admin Email OTP Flow

```mermaid
sequenceDiagram
    actor Admin
    participant FE as /admin/login (Unlinked Publicly)
    participant API as Express Admin Auth Routes
    participant DB as PostgreSQL
    participant Mail as Mailpit SMTP

    Admin->>FE: Enter email on /admin/login
    FE->>API: POST /api/v1/auth/admin/email/request-otp { email }
    API->>DB: Check User(normalizedEmail) with ACTIVE status + ADMIN role
    alt Not a pre-provisioned ACTIVE ADMIN
        API-->>FE: 200 Generic response (no OTP generated, no email sent)
    else Pre-provisioned ACTIVE ADMIN
        API->>DB: Invalidate prior ADMIN challenges + insert new OtpChallenge(intendedRole: ADMIN)
        API->>Mail: Deliver Admin OTP email
        API-->>FE: 200 Generic response
    end

    Admin->>FE: Submit 6-digit OTP
    FE->>API: POST /api/v1/auth/admin/email/verify-otp { email, otp }
    API->>DB: Atomic OTP verify + re-verify ACTIVE User with ADMIN role
    API-->>FE: 200 HttpOnly Refresh Cookie + Access JWT -> redirect to /admin/portal
```

- Public `POST /api/v1/auth/email/request-otp` and `verify-otp` strictly reject `intendedRole: "ADMIN"` at Zod validation (`400 VALIDATION_ERROR`).
- No API endpoint ever creates an `ADMIN` user or assigns the `ADMIN` role.

---

## 4. Refresh Token Rotation, Reuse Detection & Session Restoration

```mermaid
sequenceDiagram
    participant FE as React SPA (In-Memory JWT)
    participant API as Express API
    participant DB as PostgreSQL (refresh_tokens)

    Note over FE: On page reload (SessionBootstrap) or 401 TOKEN_EXPIRED
    FE->>API: POST /api/v1/auth/refresh (Cookie: parkease_refresh + X-CSRF-Token)
    API->>API: Validate Origin + timingSafeEqual(csrfCookie, csrfHeader)
    API->>DB: Find RefreshToken by HMAC-SHA256(rawRefreshToken)

    alt Unknown or expired token
        API-->>FE: 401 INVALID_REFRESH_TOKEN (clear cookies)
    else revoked_at != null OR replaced_by_token_id != null (REUSE!)
        API->>DB: UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_family = $family
        API-->>FE: 401 REFRESH_TOKEN_REUSE_DETECTED (clear cookies)
    else Valid active token
        API->>DB: Tx: Guarded revoke old token + create successor in same token_family + link replaced_by_token_id
        API-->>FE: 200 Set-Cookie (rotated refresh + new CSRF) + { accessToken, user }
        FE->>FE: Store new accessToken in Redux memory & retry failed request
    end
```

### Frontend Concurrency Mutex
RTK Query's `baseQueryWithReauth` holds a single in-flight `refreshPromise` so if multiple components receive `401 TOKEN_EXPIRED` simultaneously, **only one** `POST /api/v1/auth/refresh` request fires — preventing accidental false-positive refresh reuse revocations.

---

## 5. Logout Workflow

1. Frontend triggers `POST /api/v1/auth/logout` with `credentials: 'include'` and `X-CSRF-Token`.
2. Backend hashes the `parkease_refresh` cookie, marks that `RefreshToken` row `revoked_at = NOW()`, and clears both `parkease_refresh` and `parkease_csrf` cookies.
3. Frontend clears in-memory Redux auth state (`clearAuth()`) and navigates to `/`.
