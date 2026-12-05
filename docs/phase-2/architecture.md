# ParkEase Phase 2 — System & Backend Architecture

> **Branch:** `feat/phase-2-auth-email-otp`
> **Scope:** Backend foundation, PostgreSQL + PostGIS + Prisma schema, passwordless 6-digit Email OTP authentication, multi-role RBAC (`CUSTOMER`, `OWNER`, `ADMIN`), rotating refresh-token sessions, local Mailpit email testing, and minimal frontend auth integration.

---

## 1. Document Map

All Phase 2 technical specifications are cross-referenced and kept mutually consistent:

1. [architecture.md](./architecture.md) — System boundaries, module layout, and frontend/backend integration points
2. [database-design.md](./database-design.md) — Relational schema, constraints, indexes, PostGIS readiness, and migrations
3. [er-diagram.md](./er-diagram.md) — Complete Mermaid ER diagram, cardinalities, and identity invariants
4. [api-specification.md](./api-specification.md) — REST endpoint contracts, headers, cookies, payloads, and error codes
5. [authentication-workflow.md](./authentication-workflow.md) — End-to-end OTP, multi-role, admin, refresh, and logout flows
6. [security-design.md](./security-design.md) — Cryptography, concurrency safety, CSRF/XSS controls, RBAC, and risk analysis
7. [environment-setup.md](./environment-setup.md) — Environment variables, Docker Compose (`PostGIS` + `Mailpit`), and native setup
8. [implementation-roadmap.md](./implementation-roadmap.md) — Incremental milestones, test matrix, acceptance gates, and open decisions

---

## 2. Phase 1 Foundation Preserved

Inspection of the existing Phase 1 codebase (`frontend/` and `docs/architecture.md`) confirms:

- **Frontend Stack:** React 19, TypeScript, Vite 8, Tailwind CSS, Shadcn UI + Radix UI primitives, Framer Motion, React Router v7, Redux Toolkit (`@reduxjs/toolkit`, which includes RTK Query at `@reduxjs/toolkit/query/react`), and Lucide React.
- **Design System:** Primary `#0F172A`, Accent `#0D9488`, Secondary `#F59E0B`, Surface `#FFFFFF`, Soft Canvas `#F8FAFC`; `Plus Jakarta Sans` headings and `Inter` UI typography.
- **Public Marketplace Landing Page (`/`):** Preserved untouched — including Hero, Interactive Parking Search, Featured Districts, Synchronized Stylized City Map (`StylizedCityMap`), Listings Explorer, How It Works, Customer Benefits, Owner Revenue Estimator, Platform Features, Illustrative Perspectives, FAQ, and Footer.
- **Public Navigation Policy:** Only `User Login` (`/user/login`) and `Owner Login` (`/owner/login`) appear in public navigation and footer. `/admin/login` remains a direct-access route unlinked from all public UI.

---

## 3. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Client["React + TypeScript SPA (frontend/)"]
        LP["Landing Page (/)"]
        AUTHUI["OTP Login Views\n/user/login | /owner/login | /admin/login"]
        PORTALS["Minimal Post-Login Views\n/account | /owner/onboarding | /admin/portal"]
        RTKQ["Redux authSlice (in-memory JWT)\n+ RTK Query authApi (CSRF + 401 refresh)"]
    end

    subgraph API["Express + TypeScript REST API (backend/)"]
        MW["Helmet + CORS + Rate Limiter\n+ Zod Validation + CSRF + RBAC"]
        AUTHS["AuthService & SessionService"]
        EMAILS["EmailService\n(EmailProvider Interface)"]
        MODS["Users | Owners | Admin Modules"]
    end

    subgraph Infra["Local Development Infrastructure (Docker Compose)"]
        PG[("PostgreSQL 16\n+ PostGIS 3.7\n127.0.0.1:5432")]
        MP["Mailpit SMTP (:1025)\nWeb Inbox (:8025)"]
    end

    AUTHUI --> RTKQ
    PORTALS --> RTKQ
    RTKQ -->|"HTTPS/JSON + Bearer JWT\n+ HttpOnly Cookie + X-CSRF-Token"| MW
    MW --> AUTHS
    MW --> MODS
    AUTHS --> PG
    MODS --> PG
    AUTHS --> EMAILS
    EMAILS -->|"Nodemailer SMTP"| MP
```

---

## 4. Backend Modular Structure (`backend/`)

```text
backend/
├── prisma/
│   ├── schema.prisma                   # PostgreSQL + PostGIS models & enums
│   ├── migrations/                     # Versioned Prisma SQL migrations
│   └── seed.ts                         # Idempotent dev seed (pre-provisioned ADMIN)
├── src/
│   ├── config/
│   │   ├── env.ts                      # Zod-validated environment configuration
│   │   ├── prisma.ts                   # Singleton PrismaClient
│   │   └── cors.ts                     # Explicit origin allowlist + credentials
│   ├── modules/
│   │   ├── auth/                       # OTP crypto, validation, service, controller, routes
│   │   ├── sessions/                   # Access JWT, refresh rotation/reuse detection, cookies
│   │   ├── email/                      # EmailProvider abstraction, Nodemailer SMTP, templates
│   │   ├── users/                      # CUSTOMER profile endpoints
│   │   ├── owners/                     # OWNER onboarding & verification status endpoints
│   │   └── admin/                      # ADMIN-only RBAC verification & owner review endpoints
│   ├── middlewares/
│   │   ├── authenticate.ts             # Bearer JWT verification
│   │   ├── authorize.ts                # Live DB-backed RBAC & account status check
│   │   ├── csrfProtection.ts           # Origin + double-submit CSRF verification
│   │   ├── rateLimiters.ts             # Dual IP + normalized-email rate limiters
│   │   ├── validate.ts                 # Zod request body validation
│   │   └── errorHandler.ts             # Centralized typed error formatting
│   ├── utils/
│   │   ├── AppError.ts                 # Canonical error codes & HTTP statuses
│   │   ├── emailNormalize.ts           # trim().toLowerCase()
│   │   └── logger.ts                   # Structured logger with strict secret/OTP redaction
│   ├── types/
│   │   └── express.d.ts                # Request.auth typing
│   ├── app.ts                          # Express app factory (injectable EmailService for tests)
│   └── server.ts                       # HTTP server boot & graceful shutdown
├── tests/
│   ├── unit/                           # Crypto, JWT, template unit tests
│   └── integration/                    # Supertest + PostgreSQL + Mailpit integration tests
├── .env.example
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 5. Architectural Principles & Scope Boundaries

### Layered Separation
1. **Routes** declare middleware pipelines (rate limiting, CSRF, authentication, role authorization, Zod validation).
2. **Controllers** handle HTTP transport, cookies, and standardized response envelopes (`{ success, data }` / `{ success: false, error }`).
3. **Services** own business rules, PostgreSQL transactions, and concurrency-safe queries.
4. **Providers** isolate external infrastructure (`EmailProvider` wraps Nodemailer SMTP so switching to a production SMTP provider requires zero changes to `AuthService`).

### Multi-Role Identity Design
- Every individual is represented by **at most one `User` row**, uniquely keyed by `normalizedEmail`.
- Role grants are stored in `UserRole` (`CUSTOMER`, `OWNER`, `ADMIN`) with `UNIQUE (userId, role)`.
- `CustomerProfile` and `OwnerProfile` are separate 1:1 tables linked to `User`, preventing column sprawl and allowing a single account to operate as both a Driver and a Parking Owner.
- `ADMIN` authentication uses **dedicated endpoints** (`/api/v1/auth/admin/email/*`) backed by shared internal OTP/session services, and strictly requires pre-provisioned `ADMIN` accounts.

### Frontend Integration Points
- **State:** `authSlice` holds the short-lived access JWT, hydrated `user`, and `activeRole` **strictly in memory** (never in `localStorage` or `sessionStorage`).
- **Networking:** RTK Query `authApi` attaches `Authorization: Bearer <accessToken>` and `X-CSRF-Token`, uses `credentials: 'include'`, and serializes `401` refreshes through a single-flight mutex to avoid false refresh-token reuse triggers.
- **Minimal Post-Login Routes:**
  - `/account` (`CUSTOMER`) — driver profile summary, display name edit, multi-role link/switcher, logout
  - `/owner/onboarding` (`OWNER`) — owner profile onboarding (`INCOMPLETE` → `PENDING_REVIEW`) and status views (`PENDING_REVIEW`, `APPROVED`, `REJECTED`)
  - `/admin/portal` (`ADMIN`) — protected RBAC verification screen only (unlinked publicly)

### Explicitly Out of Scope for Phase 2
- Mobile/SMS OTP authentication
- Paid email, SMS, map, or AI APIs
- Parking listing CRUD, search backend, and booking checkout
- Payment gateways (Razorpay)
- Full Owner Dashboard and full Admin Dashboard
