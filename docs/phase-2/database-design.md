# ParkEase Phase 2 — Database Design & Migration Strategy

> **Database Engine:** PostgreSQL 16 + PostGIS 3.7 (`postgis/postgis:16-3.7`)
> **ORM & Migrations:** Prisma ORM (`prisma/schema.prisma`, `prisma/migrations/`)

---

## 1. Design Objectives

1. Enforce **zero duplicate user accounts** for differently cased or padded email addresses (`normalizedEmail` unique constraint).
2. Support **multiple roles per user** (`CUSTOMER`, `OWNER`, `ADMIN`) via a normalized join table (`user_roles`).
3. Maintain **separate 1:1 profiles** (`customer_profiles`, `owner_profiles`) so customer attributes and owner verification lifecycles evolve independently.
4. Track **single-use, concurrency-safe OTP challenges** (`otp_challenges`) storing only HMAC-SHA256 hashes.
5. Support **rotating refresh-token sessions with reuse detection** (`refresh_tokens`) storing only HMAC-SHA256 hashes.
6. Enable the **PostGIS extension** in the initial migration so Phase 3 geospatial parking space queries (`geography(Point, 4326)`) require zero engine migration.

---

## 2. Enums

| Enum | Values | Usage |
| :--- | :--- | :--- |
| `Role` | `CUSTOMER`, `OWNER`, `ADMIN` | Role assignments (`user_roles.role`) and OTP scoping (`otp_challenges.intended_role`) |
| `AccountStatus` | `ACTIVE`, `SUSPENDED`, `DISABLED` | Global account standing (`users.account_status`) |
| `OtpPurpose` | `AUTH_LOGIN` | Extensible purpose discriminator for `otp_challenges` |
| `OwnerVerificationStatus` | `INCOMPLETE`, `PENDING_REVIEW`, `APPROVED`, `REJECTED` | Owner onboarding lifecycle tracked independently of `users.account_status` |

---

## 3. Table Specifications

### 3.1 `users` (`User`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK`, default `uuid()` | Surrogate primary key |
| `email` | `VARCHAR(320)` | `NOT NULL`, indexed | Preserves user's trimmed display casing |
| `normalized_email` | `VARCHAR(320)` | `NOT NULL`, `UNIQUE` | Canonical `email.trim().toLowerCase()` |
| `email_verified` | `BOOLEAN` | `NOT NULL`, default `false` | Set `true` upon first successful OTP verification |
| `account_status` | `AccountStatus` | `NOT NULL`, default `ACTIVE`, indexed | Non-`ACTIVE` users cannot log in or refresh |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Record creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `@updatedAt` | Last modification timestamp |

### 3.2 `user_roles` (`UserRole`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Surrogate primary key |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users.id` (`ON DELETE CASCADE`) | Owning user |
| `role` | `Role` | `NOT NULL`, indexed | Assigned role |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Assignment timestamp |
| **Composite Unique** | `(user_id, role)` | `UNIQUE` | Prevents duplicate role grants per user |

### 3.3 `customer_profiles` (`CustomerProfile`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Surrogate primary key |
| `user_id` | `UUID` | `NOT NULL`, `UNIQUE`, `FK -> users.id` (`ON DELETE CASCADE`) | Strict 1:1 with `users` |
| `display_name` | `VARCHAR(120)` | Nullable | Lightweight initial customer profile field |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Created transactionally on first `CUSTOMER` role grant |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `@updatedAt` | Last modification timestamp |

### 3.4 `owner_profiles` (`OwnerProfile`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Surrogate primary key |
| `user_id` | `UUID` | `NOT NULL`, `UNIQUE`, `FK -> users.id` (`ON DELETE CASCADE`) | Strict 1:1 with `users` |
| `display_name` | `VARCHAR(120)` | Nullable | Owner/contact display name |
| `business_name` | `VARCHAR(180)` | Nullable | Garage/property/business name |
| `owner_verification_status` | `OwnerVerificationStatus` | `NOT NULL`, default `INCOMPLETE`, indexed | Transitions: `INCOMPLETE` → `PENDING_REVIEW` (owner); `APPROVED`/`REJECTED` (admin only) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Created transactionally on first `OWNER` role grant |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `@updatedAt` | Last modification timestamp |

### 3.5 `otp_challenges` (`OtpChallenge`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Challenge identifier |
| `email` | `VARCHAR(320)` | `NOT NULL` | Trimmed display email |
| `normalized_email` | `VARCHAR(320)` | `NOT NULL` | Lookup key |
| `otp_hash` | `VARCHAR(128)` | `NOT NULL` | Hex HMAC-SHA256 of `${normalizedEmail}:${intendedRole}:${otp}` |
| `purpose` | `OtpPurpose` | `NOT NULL`, default `AUTH_LOGIN` | Challenge purpose |
| `intended_role` | `Role` | `NOT NULL` | Binds challenge strictly to `CUSTOMER`, `OWNER`, or `ADMIN` flow |
| `attempts` | `INTEGER` | `NOT NULL`, default `0` | Atomically incremented on invalid verification; locks at `OTP_MAX_ATTEMPTS` (5) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, indexed | Challenge expiration (`created_at + OTP_EXPIRY_MINUTES`) |
| `resend_available_at` | `TIMESTAMPTZ` | `NOT NULL` | Cooldown boundary (`created_at + OTP_RESEND_COOLDOWN_SECONDS`) |
| `consumed_at` | `TIMESTAMPTZ` | Nullable | Set atomically on single-use verification |
| `invalidated_at` | `TIMESTAMPTZ` | Nullable | Set when superseded by a newer OTP or failed SMTP delivery |
| `request_ip` | `VARCHAR(64)` | Nullable | Audit metadata |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Issuance timestamp |
| **Indexes** | `(normalized_email, purpose, intended_role, created_at DESC)`, `(expires_at)`, `(normalized_email, consumed_at, invalidated_at)` | B-tree | Fast latest-challenge lookup, cooldown checks, and expiry cleanup |

### 3.6 `refresh_tokens` (`RefreshToken`)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PK` | Token session identifier |
| `user_id` | `UUID` | `NOT NULL`, `FK -> users.id` (`ON DELETE CASCADE`) | Owning user |
| `token_hash` | `VARCHAR(128)` | `NOT NULL`, `UNIQUE` | Hex HMAC-SHA256 of opaque refresh cookie token |
| `token_family` | `UUID` | `NOT NULL`, indexed | Shared across a rotation chain; revoked en masse on reuse detection |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL`, indexed | Session expiration (`JWT_REFRESH_EXPIRES_IN`) |
| `revoked_at` | `TIMESTAMPTZ` | Nullable | Populated on rotation, logout, or reuse detection |
| `replaced_by_token_id` | `UUID` | Nullable, `UNIQUE`, `FK -> refresh_tokens.id` (`ON DELETE SET NULL`) | Points to successor token in rotation chain |
| `user_agent` | `VARCHAR(512)` | Nullable | Client metadata |
| `ip_address` | `VARCHAR(64)` | Nullable | Client IP metadata |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, default `now()` | Session issuance timestamp |
| **Indexes** | `(user_id, revoked_at)`, `(token_family)`, `(expires_at)` | B-tree | Fast active session lookups, family revocation, and purge |

---

## 4. Reference Prisma Schema

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}

datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [postgis]
}
```

Full schema resides in `backend/prisma/schema.prisma` with `@map` snake_case column mappings and `@@map` snake_case PostgreSQL table names.

---

## 5. Migrations, PostGIS & Seeding Policy

1. **Migration-First Workflow:** Schema changes are versioned exclusively through Prisma SQL migrations (`backend/prisma/migrations/`). Production databases must never be edited manually; deploy via `npx prisma migrate deploy`.
2. **PostGIS Extension:** The initial migration executes `CREATE EXTENSION IF NOT EXISTS "postgis";` (idempotent on both `postgis/postgis:16-3.7` Docker containers and native PostgreSQL installations).
3. **Development Seed (`backend/prisma/seed.ts`):**
   - Idempotently upserts the pre-provisioned development `ADMIN` user (`SEED_ADMIN_EMAIL`, default `admin@parkease.local`) with `emailVerified = true`, `accountStatus = ACTIVE`, and `UserRole(ADMIN)`.
   - Safe to re-run repeatedly (`npx prisma db seed`) without duplicating users or roles.
4. **Cleanup Maintenance:** Expired `otp_challenges` and `refresh_tokens` are indexed by `expires_at` so periodic batch purge methods (`purgeExpiredChallenges`, `purgeExpiredTokens`) run without full table scans.
