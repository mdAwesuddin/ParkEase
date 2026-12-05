# ParkEase Phase 2 — Implementation Roadmap & Verification Plan

---

## 1. Milestone Breakdown

| Milestone | Scope & Deliverables | Verification Gate |
| :--- | :--- | :--- |
| **Milestone 1 — Technical Documentation** | Complete and cross-verify all 8 specification documents under `docs/phase-2/` preserving existing Phase 1 docs. | Consistency review across schema, ER diagram, API spec, workflows, and security design. |
| **Milestone 2 — Backend & Local Infrastructure** | Root `docker-compose.yml` (`postgis/postgis:16-3.7`, `axllent/mailpit:v1.34.1`), `backend/` scaffold (`package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`), Zod `env.ts`, Prisma singleton, CORS, `AppError`, redacted logger. | `docker compose up -d` healthy; `PostGIS_Version()` verified; `tsc --noEmit` passes. |
| **Milestone 3 — Database Schema & Migrations** | `backend/prisma/schema.prisma` (`User`, `UserRole`, `CustomerProfile`, `OwnerProfile`, `OtpChallenge`, `RefreshToken`, PostGIS extension), versioned SQL migration, idempotent `prisma/seed.ts` for pre-provisioned `ADMIN`. | `prisma generate`, `prisma migrate deploy` on dev & test DBs, `prisma db seed` idempotent. |
| **Milestone 4 — Email Service & Email OTP Auth** | `EmailProvider`, `NodemailerSmtpProvider`, HTML/text templates, `EmailService`, CSPRNG OTP, HMAC-SHA256 hashing, atomic verification, cooldown, 5-attempt lockout, dual IP+email rate limiting, unified Customer/Owner routes & separate Admin routes. | Mailpit SMTP delivery verified; `otp.auth.test.ts` (including 5-way concurrency race test) passes. |
| **Milestone 5 — JWT, Refresh Rotation & RBAC** | `JwtService`, `SessionService` (rotation + family reuse detection), HttpOnly refresh cookie + double-submit CSRF cookie, `authenticate`, live DB `authorize`, `/refresh`, `/logout`, `/me`, plus `users`, `owners`, and `admin` routers. | `refresh.session.test.ts`, `multi-role.auth.test.ts`, and `rbac-and-owner.test.ts` pass. |
| **Milestone 6 — Frontend Login Integration** | RTK Query `authApi` (with single-flight `401` refresh mutex + CSRF header), in-memory `authSlice`, `SessionBootstrap`, 6-digit `OtpCodeInput`, upgraded `/user/login`, `/owner/login`, and unlinked `/admin/login`. | Zero `localStorage`/`sessionStorage` token storage; zero public Admin links; `tsc` + `lint` + `build` pass. |
| **Milestone 7 — Minimal Post-Login Screens** | `/account` (`CUSTOMER`), `/owner/onboarding` (`OWNER`, `INCOMPLETE -> PENDING_REVIEW`, status cards for `PENDING_REVIEW`/`APPROVED`/`REJECTED`), `/admin/portal` (`ADMIN` RBAC verification screen), Navbar authenticated role switcher + logout. | `ProtectedRoute` guards verified; Phase 1 landing page 100% preserved. |
| **Milestone 8 — Full Verification & Review** | Complete Vitest unit & integration suite, TypeScript strict checks, linter (`0` warnings), production builds (`backend` & `frontend`), security & `.gitignore` audit. | `21/21` automated tests passing; zero errors/warnings across both workspaces. |

---

## 2. Automated Test Coverage Matrix (Vitest + Supertest)

### Unit Tests
- 6-digit CSPRNG OTP generation format & entropy
- HMAC-SHA256 email+role binding & `timingSafeEqual` verification
- Access JWT sign, verify, invalid signature rejection, and expiry rejection
- HTML & plain-text email templates (OTP, notification, owner verification update)

### Integration Tests (Isolated PostgreSQL `parkease_test` + Mailpit)
- **Email OTP:** live Mailpit SMTP delivery, zero OTP leakage in responses, invalid email (`400`), invalid OTP + remaining attempts, OTP expiry (`400`), 5-attempt lockout (`429`), 60s resend cooldown (`429`), prior OTP invalidation, single-use replay rejection, **5-way concurrent `Promise.all` verification (strictly 1 succeeds)**, dual IP+email rate limiting (`429`), safe `503` on SMTP outage.
- **Auth & Multi-Role:** new customer auto-signup + `CustomerProfile`, case-insensitive relogin without duplicate `User`, new owner auto-signup + `OwnerProfile(INCOMPLETE)`, existing customer adding `OWNER` role on the same email (preserving both roles & separate profiles), pre-provisioned `ADMIN` login via `/api/v1/auth/admin/email/*`, unauthorized admin login blocked without creating users/roles, public OTP endpoints rejecting `ADMIN`.
- **Sessions & CSRF:** invalid/expired JWT (`401`), refresh token rotation, **refresh token reuse revoking entire `tokenFamily`**, missing/mismatched CSRF rejected (`403`), logout session revocation & cookie clearing.
- **RBAC & Owner Profile:** `CUSTOMER` / `OWNER` / `ADMIN` route isolation (`200` vs `403` vs `401`), owner profile retrieval/update, `INCOMPLETE -> PENDING_REVIEW` submission, self-approval rejection (`400`), admin-only verification status update (`200`).

---

## 3. Unresolved Business & Technical Decisions (For Future Phases)

These items do not block Phase 2 implementation, but should be decided ahead of Phase 3 / production launch:

1. **Admin Provisioning Workflow in Production:** Phase 2 seeds a development admin via `SEED_ADMIN_EMAIL`. For production, decide whether new admins will be provisioned via a secure CLI script or an audited super-admin invitation flow.
2. **Owner Rejection Resubmission Details:** In Phase 2, `REJECTED` owners can edit `displayName`/`businessName` and resubmit to `PENDING_REVIEW`. Decide in Phase 3 whether admins must supply a structured rejection reason (`rejectionReason` column) and whether identity/property documents will be uploaded during onboarding.
3. **Production SMTP Provider:** Decide which production transactional email provider (e.g., AWS SES, Postmark, Brevo, or Mailgun) will plug into `EmailProvider` once leaving local Mailpit.
4. **Distributed Rate Limiting & Session Cleanup:** Confirm Redis adoption for multi-instance rate limiting and a scheduled job mechanism (e.g., cron / BullMQ) to purge expired `otp_challenges` and `refresh_tokens`.
5. **Account Deletion & Email Change Policy:** Decide whether users will be allowed to change their verified email address (requiring fresh OTP verification on the new email) or deactivate/delete accounts under privacy regulations.
