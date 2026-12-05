# ParkEase Phase 2 — Backend & Authentication Architecture

## 1. Overview

Phase 2 introduces the modular ParkEase backend (`backend/`) and integrates passwordless 6-digit Email OTP authentication, multi-role RBAC (`CUSTOMER`, `OWNER`, `ADMIN`), rotating refresh-token sessions, and local SMTP email delivery (Nodemailer + Mailpit) with the existing Phase 1 React frontend (`frontend/`).

## 2. Technology Stack

- **Backend Runtime & API:** Node.js 22, Express.js, TypeScript
- **Database & Geospatial:** PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.7`), Prisma ORM
- **Validation & Security:** Zod, Helmet, CORS allowlist, Express Rate Limit, Node `crypto` (`randomInt`, HMAC-SHA256, `timingSafeEqual`), JWT (`jsonwebtoken`)
- **Email Delivery (Dev):** Nodemailer + Mailpit (`axllent/mailpit:v1.34.1`) behind a swappable `EmailProvider` abstraction
- **Frontend Integration:** React, TypeScript, Redux Toolkit + RTK Query (`@reduxjs/toolkit/query/react`), React Router
- **Testing:** Vitest + Supertest against an isolated PostgreSQL test database

## 3. Backend Module Layout

```text
backend/
├── prisma/
│   ├── schema.prisma               # PostgreSQL + PostGIS schema & auth models
│   ├── migrations/                 # Versioned Prisma SQL migrations
│   └── seed.ts                     # Idempotent development seed (admin + sample accounts)
├── src/
│   ├── config/                     # Zod env validation, Prisma singleton, CORS config
│   ├── modules/
│   │   ├── auth/                   # OTP crypto, validation, service, controller, routes
│   │   ├── sessions/               # JWT signing/verifying, refresh rotation, cookies
│   │   ├── email/                  # EmailProvider interface, Nodemailer SMTP, HTML/text templates
│   │   ├── users/                  # Customer profile & authenticated user endpoints
│   │   ├── owners/                 # OwnerProfile onboarding & status endpoints
│   │   └── admin/                  # Strict ADMIN-only RBAC verification endpoints
│   ├── middlewares/                # authenticate, authorize, csrfProtection, rateLimiters, errorHandler
│   ├── utils/                      # AppError, emailNormalize, redacted logger
│   ├── app.ts                      # Express app factory with injectable EmailService
│   └── server.ts                   # HTTP entrypoint + graceful shutdown
└── tests/
    ├── unit/                       # Crypto, JWT, template unit tests
    └── integration/                # End-to-end HTTP + PostgreSQL tests
```

## 4. Separation of Concerns

- **Routes (`*.routes.ts`)** wire rate limiters, CSRF checks, auth/RBAC middleware, Zod validation, and controllers.
- **Controllers (`*.controller.ts`)** translate HTTP requests/cookies to service calls and format consistent JSON envelopes.
- **Services (`*.service.ts`)** own domain logic, PostgreSQL transactions, atomic OTP verification, and multi-role provisioning.
- **Email Abstraction (`modules/email/`)** decouples authentication business logic from transport (`NodemailerSmtpProvider` in dev; any SMTP or API provider later without touching `auth.service.ts`).

## 5. Multi-Role Account Model

A single `User` record (uniquely keyed by `normalizedEmail = email.trim().toLowerCase()`) may hold multiple roles (`CUSTOMER`, `OWNER`, `ADMIN`) via the `UserRole` join table:

- Signing in via **User Login** (`/user/login` → `intendedRole: CUSTOMER`) ensures the `User`, `UserRole(CUSTOMER)`, and 1:1 `CustomerProfile` exist transactionally.
- Signing in via **Owner Login** (`/owner/login` → `intendedRole: OWNER`) using the same email attaches `UserRole(OWNER)` and initializes 1:1 `OwnerProfile(ownerVerificationStatus = INCOMPLETE)` without duplicating `User` or removing `CUSTOMER`.
- Signing in via **Admin Login** (`/admin/login` → dedicated `/api/v1/auth/admin/email/*` endpoints) succeeds **only** for pre-provisioned `ADMIN` accounts and never creates accounts or assigns `ADMIN`.

## 6. Known Phase 2 Limitations

- Rate limiting uses an in-memory store (isolated in `rateLimiters.ts` for easy Redis swap in multi-instance production).
- Expired `OtpChallenge` and revoked `RefreshToken` cleanup helpers are provided in code; production scheduling (cron/worker) will be configured in deployment phases.
- Parking listings, booking checkout, payment gateways (Razorpay), full owner/admin dashboards, mobile OTP, and AI integration are intentionally deferred to later phases.
