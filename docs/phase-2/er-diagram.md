# ParkEase Phase 2 — Entity-Relationship Diagram

## 1. Complete Database ER Diagram

```mermaid
erDiagram
    User {
        uuid id PK
        varchar email
        varchar normalized_email UK
        boolean email_verified
        AccountStatus account_status
        timestamptz created_at
        timestamptz updated_at
    }

    UserRole {
        uuid id PK
        uuid user_id FK
        Role role
        timestamptz created_at
    }

    CustomerProfile {
        uuid id PK
        uuid user_id FK, UK
        varchar display_name
        timestamptz created_at
        timestamptz updated_at
    }

    OwnerProfile {
        uuid id PK
        uuid user_id FK, UK
        varchar display_name
        varchar business_name
        OwnerVerificationStatus owner_verification_status
        timestamptz created_at
        timestamptz updated_at
    }

    OtpChallenge {
        uuid id PK
        varchar email
        varchar normalized_email
        varchar otp_hash
        OtpPurpose purpose
        Role intended_role
        int attempts
        timestamptz expires_at
        timestamptz resend_available_at
        timestamptz consumed_at
        timestamptz invalidated_at
        varchar request_ip
        timestamptz created_at
    }

    RefreshToken {
        uuid id PK
        uuid user_id FK
        varchar token_hash UK
        uuid token_family
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_token_id FK, UK
        varchar user_agent
        varchar ip_address
        timestamptz created_at
    }

    User ||--o{ UserRole : "assigned roles (UNIQUE user_id + role)"
    User ||--o| CustomerProfile : "has 0 or 1 customer profile"
    User ||--o| OwnerProfile : "has 0 or 1 owner profile"
    User ||--o{ RefreshToken : "owns rotating refresh sessions"
    RefreshToken ||--o| RefreshToken : "rotates to successor token"
```

---

## 2. Relationship & Cardinality Matrix

| Parent | Child | Cardinality | Foreign Key & On-Delete Rule | Invariant Enforced |
| :--- | :--- | :--- | :--- | :--- |
| `User` | `UserRole` | `1 : N` | `user_roles.user_id -> users.id` (`CASCADE`) | `UNIQUE (user_id, role)` prevents duplicate role rows while permitting multi-role accounts (`CUSTOMER` + `OWNER`). |
| `User` | `CustomerProfile` | `1 : 0..1` | `customer_profiles.user_id -> users.id` (`CASCADE`) | `UNIQUE (user_id)` guarantees at most one `CustomerProfile` per user; created transactionally on first `CUSTOMER` role assignment. |
| `User` | `OwnerProfile` | `1 : 0..1` | `owner_profiles.user_id -> users.id` (`CASCADE`) | `UNIQUE (user_id)` guarantees at most one `OwnerProfile` per user; initialized with `INCOMPLETE` on first `OWNER` role assignment. |
| `User` | `RefreshToken` | `1 : N` | `refresh_tokens.user_id -> users.id` (`CASCADE`) | Multiple concurrent devices/sessions supported; deleting user removes all sessions. |
| `RefreshToken` | `RefreshToken` | `1 : 0..1` | `refresh_tokens.replaced_by_token_id -> refresh_tokens.id` (`SET NULL`) | Forms an auditable rotation chain sharing one `token_family` UUID for immediate family-wide revocation on token reuse. |
| *(Pre-auth)* | `OtpChallenge` | Standalone | Keyed logically by `normalized_email` + `intended_role` | Decoupled from `User` so OTP challenges can be issued and verified *before* a new customer or owner `User` row exists. |

---

## 3. Multi-Role Identity Scenario Diagram

```mermaid
flowchart TD
    U["Single User Row\nnormalized_email: alex@example.com\naccount_status: ACTIVE"]
    R1["UserRole: CUSTOMER"]
    R2["UserRole: OWNER"]
    CP["CustomerProfile\ndisplay_name: Alex Rivera"]
    OP["OwnerProfile\nbusiness_name: Mercer Deck LLC\nowner_verification_status: PENDING_REVIEW"]

    U --> R1
    U --> R2
    U --> CP
    U --> OP
```

When an existing `CUSTOMER` signs in via **Owner Login** using the same email (regardless of capitalization or surrounding whitespace), the backend matches the existing `User` via `normalized_email`, inserts `UserRole(OWNER)` via upsert, and creates `OwnerProfile(INCOMPLETE)` via upsert — **never** creating a second `User` row.
