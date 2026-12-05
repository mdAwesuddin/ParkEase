# ParkEase Phase 2 — Security Architecture & Threat Model

## 1. Authentication & OTP Sequence

```mermaid
sequenceDiagram
    actor User
    participant FE as React Frontend
    participant API as Express Auth API
    participant DB as PostgreSQL (Prisma)
    participant SMTP as Nodemailer -> Mailpit

    User->>FE: Enter email on /user/login, /owner/login, or /admin/login
    FE->>API: POST /auth/email/request-otp (or /auth/admin/email/request-otp)
    API->>API: Zod validate + normalize email + IP/email rate limit
    API->>DB: Verify 60s resend cooldown
    API->>API: crypto.randomInt(0, 1_000_000) + HMAC-SHA256 hash
    API->>DB: Tx: invalidate prior active challenges + insert OtpChallenge
    API->>SMTP: Deliver branded HTML/text OTP email
    API-->>FE: 200 Generic anti-enumeration response

    User->>FE: Submit 6-digit OTP from Mailpit inbox
    FE->>API: POST /auth/email/verify-otp (or /auth/admin/email/verify-otp)
    API->>DB: Lookup latest active challenge + verify expiry & attempts < 5
    API->>API: crypto.timingSafeEqual(computedHash, storedHash)
    API->>DB: Atomic UPDATE consumed_at = NOW() WHERE id=? AND consumed_at IS NULL AND attempts < 5
    API->>DB: Provision User / Role / Profile (never auto-assign ADMIN) + create RefreshToken
    API-->>FE: 200 HttpOnly Refresh Cookie + CSRF Cookie + In-Memory Access JWT
```

## 2. Threat Matrix & Implemented Controls

| Threat | Control Implemented |
| :--- | :--- |
| **Weak OTP Randomness** | Uses `crypto.randomInt(0, 1_000_000)` (CSPRNG); `Math.random()` is prohibited. |
| **Plaintext OTP / Token Exposure** | Both OTPs and refresh tokens are hashed with HMAC-SHA256 using dedicated environment secrets (`OTP_HASH_SECRET`, `JWT_REFRESH_SECRET`) before storage. |
| **Timing Side-Channel** | Hash comparisons use `crypto.timingSafeEqual` on equal-length byte buffers. |
| **Concurrent OTP Race Replay** | Final consumption executes an atomic guarded SQL/Prisma update (`WHERE consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > NOW() AND attempts < maxAttempts`). Exactly one concurrent request can match `count === 1`. |
| **OTP Brute Force** | 5-attempt challenge lockout, 10-minute expiry, 60-second resend cooldown, prior challenge invalidation on new request, and dual IP + normalized-email rate limiting. |
| **Account Enumeration** | Generic `200` responses for OTP requests across Customer, Owner, and Admin flows. Non-admin emails requesting admin OTP receive the same generic `200` without sending email. |
| **XSS Token Theft** | Refresh tokens are strictly `HttpOnly` cookies (`Path=/api/v1/auth`). Access tokens are stored in Redux memory only (never `localStorage` or `sessionStorage`). |
| **Refresh Token Theft / Replay** | Refresh rotation revokes each token on use (`replacedByTokenId`). Any reuse of a previously rotated/revoked token revokes the entire `tokenFamily`. |
| **CSRF on Cookie Routes** | `SameSite=Lax` + double-submit CSRF cookie (`parkease_csrf`) verified against `X-CSRF-Token` header + strict CORS `Origin` validation on `/refresh` and `/logout`. |
| **Unauthorized Privilege Escalation** | Public endpoints reject `ADMIN`; admin login requires pre-provisioned `ADMIN` role; `ADMIN` RBAC middleware checks live DB status/role; owners cannot self-approve `ownerVerificationStatus`. |
| **Secret & OTP Leakage in Logs** | Redacted structured logger; OTP values are never returned in HTTP responses or printed in logs; `.env` files are git-ignored. |

## 3. Production Hardening Checklist (Future Phases)

Phase 2 implements secure defaults for local and staging verification, and does **not** claim production readiness until:
- HTTPS/TLS termination is enabled (`NODE_ENV=production`, `Secure` cookies enforced).
- Distributed Redis-backed rate limiting replaces the single-node in-memory store.
- Production SMTP (with SPF/DKIM/DMARC) replaces Mailpit.
- Scheduled cleanup purges expired `otp_challenges` and `refresh_tokens`.
- Independent penetration testing and security review are completed.
