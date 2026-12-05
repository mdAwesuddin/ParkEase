# ParkEase Phase 2 — Database ER Diagram & Schema Design

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    User {
        uuid id PK
        string email
        string normalizedEmail UK
        boolean emailVerified
        AccountStatus accountStatus
        datetime createdAt
        datetime updatedAt
    }

    UserRole {
        uuid id PK
        uuid userId FK
        Role role
        datetime createdAt
    }

    CustomerProfile {
        uuid id PK
        uuid userId FK, UK
        string displayName
        datetime createdAt
        datetime updatedAt
    }

    OwnerProfile {
        uuid id PK
        uuid userId FK, UK
        string displayName
        string businessName
        OwnerVerificationStatus ownerVerificationStatus
        datetime createdAt
        datetime updatedAt
    }

    OtpChallenge {
        uuid id PK
        string email
        string normalizedEmail
        string otpHash
        OtpPurpose purpose
        Role intendedRole
        int attempts
        datetime expiresAt
        datetime resendAvailableAt
        datetime consumedAt
        datetime invalidatedAt
        string requestIp
        datetime createdAt
    }

    RefreshToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        uuid tokenFamily
        datetime expiresAt
        datetime revokedAt
        uuid replacedByTokenId FK
        string userAgent
        string ipAddress
        datetime createdAt
    }

    User ||--o{ UserRole : "has roles (unique userId+role)"
    User ||--o| CustomerProfile : "has at most one customer profile"
    User ||--o| OwnerProfile : "has at most one owner profile"
    User ||--o{ RefreshToken : "owns rotating sessions"
    RefreshToken ||--o| RefreshToken : "replaced by rotated token"
```

## 2. Key Schema Guarantees

- **Zero Duplicate Users:** `users.normalized_email` has a `UNIQUE` index (`trim().toLowerCase()`). Original casing is preserved in `users.email`.
- **Multi-Role Integrity:** `user_roles` enforces `UNIQUE (user_id, role)` so one user can hold `CUSTOMER` and `OWNER` (or `ADMIN`) simultaneously without duplicate assignments.
- **Profile Symmetry:** `customer_profiles.user_id` and `owner_profiles.user_id` each carry a `UNIQUE` foreign key with `ON DELETE CASCADE`, guaranteeing at most one profile of each type per user.
- **Independent Verification Status:** `owner_profiles.owner_verification_status` (`INCOMPLETE`, `PENDING_REVIEW`, `APPROVED`, `REJECTED`) is tracked independently from `users.account_status` (`ACTIVE`, `SUSPENDED`, `DISABLED`).
- **Atomic OTP Consumption:** `otp_challenges` indexes `(normalized_email, purpose, intended_role, created_at)` and `(expires_at)`. Verification atomically updates `consumed_at` only when `consumed_at IS NULL AND invalidated_at IS NULL AND expires_at > NOW() AND attempts < maxAttempts`.
- **Refresh Token Family Rotation:** `refresh_tokens` stores only HMAC-SHA256 `token_hash` (never raw tokens) and links rotated tokens via `replaced_by_token_id` within a shared `token_family` UUID for instant reuse revocation.
- **PostGIS Readiness:** The initial Prisma migration enables `CREATE EXTENSION IF NOT EXISTS "postgis";` on PostgreSQL 16 for Phase 3 geospatial parking space indexing.
