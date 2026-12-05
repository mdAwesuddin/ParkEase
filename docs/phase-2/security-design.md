# ParkEase Phase 2 — Application Security Design

---

## 1. OTP Cryptographic & Lifecycle Controls

| Control | Specification | Rationale |
| :--- | :--- | :--- |
| **Generation** | `crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')` | Cryptographically secure uniform random generation; `Math.random()` prohibited. |
| **Keyed Hashing** | `HMAC-SHA256(OTP_HASH_SECRET, "${normalizedEmail}:${intendedRole}:${otp}")` | Plaintext OTPs are never persisted; binding email + role blocks cross-account or cross-role hash substitution. |
| **Comparison** | `crypto.timingSafeEqual(computedBuf, storedBuf)` | Prevents timing side-channel leaks during verification. |
| **Expiry** | `OTP_EXPIRY_MINUTES=10` (env-configurable) | Limits valid window to 10 minutes. |
| **Brute-Force Lockout** | `OTP_MAX_ATTEMPTS=5` (env-configurable) | Locks challenge with `429 OTP_MAX_ATTEMPTS` after 5 wrong guesses; valid OTP rejected once locked. |
| **Resend Cooldown** | `OTP_RESEND_COOLDOWN_SECONDS=60` (env-configurable) | Throttles repeated OTP requests (`429 OTP_COOLDOWN` with `retryAfterSeconds`). |
| **Prior Invalidation** | Transactional `UPDATE invalidated_at = NOW()` | Issuing a new OTP immediately invalidates any prior active challenge for that `(normalizedEmail, intendedRole)`. |
| **Atomic Single-Use** | Guarded `UPDATE consumed_at = NOW() WHERE id=? AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > NOW() AND attempts < max` | PostgreSQL row-level locking guarantees **at most one** concurrent request can consume a given OTP (`affectedRows === 1`). |
| **Zero Leakage** | API responses & logs never contain plaintext OTPs | Generic `200` messages; logger redacts `otp`, `secret`, `token`, `cookie`, `authorization`. |

---

## 2. Token, Cookie & CSRF Architecture

### Access JWT
- Signed with `HS256` using dedicated `JWT_ACCESS_SECRET` (`>= 32` chars).
- Short TTL (`JWT_ACCESS_EXPIRES_IN=15m`), validated with explicit `algorithms: ['HS256']`, `issuer: 'parkease-api'`, `audience: 'parkease-web'`, and `type === 'access'`.
- Stored strictly in **Redux memory** on the frontend — **never** persisted to `localStorage` or `sessionStorage` to reduce XSS exfiltration blast radius.

### Refresh Token & Rotation
- Opaque 48-byte cryptographically random token (`crypto.randomBytes(48).toString('base64url')`).
- Only `HMAC-SHA256(JWT_REFRESH_SECRET, rawToken)` is stored in PostgreSQL `refresh_tokens.token_hash`.
- Delivered via `parkease_refresh` cookie (`HttpOnly: true`, `SameSite: 'lax'`, `Path: '/api/v1/auth'`, `Secure: true` when `NODE_ENV === 'production'`).
- Rotated atomically on every `/api/v1/auth/refresh` call (`replaced_by_token_id` linked inside `token_family`).
- **Reuse Detection:** Presenting any already-revoked or already-rotated refresh token revokes the entire `token_family`, invalidating both attacker and victim sessions and forcing re-authentication.

### CSRF Protection on Cookie-Authenticated Endpoints
- `POST /api/v1/auth/refresh` and `POST /api/v1/auth/logout` enforce:
  1. Strict `Origin` header check against `CORS_ORIGIN` allowlist (when present).
  2. Double-submit CSRF verification: readable `parkease_csrf` cookie must match the `X-CSRF-Token` request header using `crypto.timingSafeEqual`.

---

## 3. Centralized RBAC & Privilege Escalation Defenses

1. **`authenticate` Middleware:** Extracts and validates `Authorization: Bearer <accessToken>` on every protected route.
2. **`authorize(...allowedRoles)` Middleware:** Verifies token role intersection **and** queries PostgreSQL live to verify `user.accountStatus === ACTIVE` and current `UserRole` rows — ensuring suspended accounts or revoked `ADMIN`/`OWNER` privileges lose access immediately without waiting for access JWT expiration.
3. **Admin Boundary:**
   - `/admin/login` is unlinked from all public UI (navigation clarity, **not** a security boundary).
   - Security is enforced exclusively by backend pre-provisioned `ADMIN` checks on `/api/v1/auth/admin/email/*` and live `authorize(Role.ADMIN)` on `/api/v1/admin/*`.
4. **Owner Verification Boundary:**
   - `PATCH /api/v1/owners/profile` uses a `.strict()` Zod schema rejecting `ownerVerificationStatus` in request payloads.
   - Owners may only submit `INCOMPLETE` (or `REJECTED`) → `PENDING_REVIEW`; only `ADMIN` via `PATCH /api/v1/admin/owners/:userId/verification` may set `APPROVED` or `REJECTED`.

---

## 4. HTTP Security & Rate Limiting

- **Helmet:** Enabled globally with `app.disable('x-powered-by')`.
- **Body Size Limit:** `express.json({ limit: '16kb' })` prevents oversized payload abuse.
- **CORS:** Explicit allowlist parsed from `CORS_ORIGIN` with `credentials: true`.
- **Dual-Layer Rate Limiting (`express-rate-limit`):**
  - Per-IP limiter (`RATE_LIMIT_OTP_IP_MAX`, default 20 / 15m).
  - Per-normalized-email limiter (`RATE_LIMIT_OTP_EMAIL_MAX`, default 10 / 15m), applied after email validation/normalization so rotating IP addresses cannot brute-force a single email.

---

## 5. Threat Matrix, Residual Risks & Production Hardening Caveats

| Risk / Limitation | Phase 2 Status | Future Production Action |
| :--- | :--- | :--- |
| **In-memory rate limiter store** | Single-node `express-rate-limit` store isolated in `rateLimiters.ts` | Swap to Redis-backed store (`rate-limit-redis`) before multi-replica deployment. |
| **Local HTTP cookies in dev** | `Secure: false` in `NODE_ENV=development` for `http://localhost` | Production enforces `NODE_ENV=production` (`Secure: true`) behind HTTPS/TLS. |
| **Expired OTP/Session row growth** | Indexed on `expires_at` with service cleanup helpers | Schedule periodic cron/worker purge in production infrastructure. |
| **Reverse proxy IP detection** | Direct localhost in dev | Configure `app.set('trust proxy', 1)` explicitly when deployed behind Nginx/ALB/Cloudflare. |
| **Email deliverability** | Local Mailpit SMTP (free, zero credentials) | Integrate production SMTP/transactional provider with SPF, DKIM, and DMARC via `EmailProvider`. |
| **Production readiness** | Not claimed production-ready in Phase 2 | Requires independent security review, penetration testing, and load testing prior to launch. |
