# Parqorbit Phase 10 – Security Hardening

## Authentication, Sessions & Cookies
- **Passwordless Email OTP (`backend/src/modules/auth/auth.service.ts`):** HMAC-SHA256 hashed 6-digit OTPs, atomic single-use consumption guard, attempt lockout (`OTP_MAX_ATTEMPTS=5`), resend cooldown (`60s`), anti-enumeration admin login responses, and dual IP+email Redis-backed rate limiting.
- **JWT & Refresh Rotation:** Distinct `JWT_ACCESS_SECRET` (15m) and `JWT_REFRESH_SECRET` (7d) enforced in production; single-use refresh token rotation with reuse detection and family revocation.
- **Production Cookies (`backend/src/modules/sessions/cookie.utils.ts`):** Configurable `COOKIE_DOMAIN` and `COOKIE_SAME_SITE` (`lax|strict|none`), forcing `Secure=true` whenever `NODE_ENV=production` or `sameSite=none`; `HttpOnly=true` on refresh token cookie (`path: /api/v1/auth`); double-submit CSRF cookie + `X-CSRF-Token` header + Origin verification on `/refresh` and `/logout`.
- **Distinct QR Token Secret:** Production startup rejects missing or reused `QR_TOKEN_SECRET` (AES-256-GCM + HMAC-SHA256 cryptographic QR credentials).

## HTTP, Proxy & Upload Security
- **Reverse Proxy Trust:** `app.set('trust proxy', config.TRUST_PROXY)` ensures accurate client IP resolution behind ALB/CloudFront/Nginx.
- **Helmet & HSTS:** `x-powered-by` disabled; Helmet enabled with `HSTS (max-age=31536000; includeSubDomains)` in production.
- **Strict CORS (`backend/src/config/cors.ts`):** Explicit origin allowlist only (wildcards rejected in production); unauthorized origins receive typed `403 FORBIDDEN`.
- **Sandboxed Document Previews:** Inline PDF/image downloads (`owners.routes.ts`, `trustOps.routes.ts`) send `Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store, max-age=0`.
- **Input & Export Sanitization:** Zod validation across JSON, query, and multipart text fields (`altText`, `caption`), JSON body limit `256kb`, CSV spreadsheet formula neutralization (`=`, `+`, `-`, `@`) in AI exports, and XML entity escaping in dynamic sitemaps.
- **Rate Limiting:** 11 dedicated Redis-backed limiters with fail-back to in-memory windows on Redis outage (covering OTP, search, booking creation, QR verification, payments, reports, support, AI, growth, uploads, and admin overview).

## Secret Hygiene & Dependency Audit
- **Log Redaction (`backend/src/utils/logger.ts`):** Recursive key redaction across nested objects/arrays for OTPs, tokens, secrets, cookies, passwords, signatures, and API keys.
- **Dependency Audit Results (2026-12-19):**
  - **Frontend (`npm audit --omit=dev`):** **0 vulnerabilities** (fixed `ws` high advisory via `npm audit fix`).
  - **Backend (`npm audit --omit=dev`):** 6 high advisories remain in transitive/major-version packages (`nodemailer@6 -> 10` breaking upgrade, `zod@3 -> 4` breaking upgrade, and `@prisma/config` dev/CLI chain). Tracked in `known-limitations.md` for planned major-version upgrade windows — never suppressed by disabling CI checks.
