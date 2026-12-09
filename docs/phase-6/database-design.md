# Parqorbit Phase 6 – Database Design & Migrations

## Overview

Phase 6 extends PostgreSQL + Prisma additively without modifying historical migration files, dropping PostGIS GiST spatial indexes, or breaking Phases 1–5 tables.

## Additive Migrations Applied

1. `backend/prisma/migrations/20261209100000_phase6_trust_ops_enums/migration.sql`
   - Adds `INFORMATION_REQUESTED` to existing `OwnerVerificationStatus` enum (`ALTER TYPE ... ADD VALUE IF NOT EXISTS`).
2. `backend/prisma/migrations/20261209100100_phase6_marketplace_trust_ops/migration.sql`
   - Extends `users` (`suspended_at`, `suspension_reason`, `last_active_at`), `customer_profiles` (`phone`), `owner_profiles` (business email, phone, full address, registration number, tax ID, requested info message, reviewer metadata), and `parking_listings` (`review_count`, `average_rating`).
   - Creates 15 Phase 6 enums and 17 Phase 6 tables with foreign keys, composite indexes, unique constraints, and PostgreSQL `CHECK` constraints (`customer_reviews.rating BETWEEN 1 AND 5`, `file_size_bytes > 0`, `operational_risk_flags.score BETWEEN 0 AND 100`).
   - Preserves PostGIS GiST indexes (`parking_listings_location_gist_idx`, `parking_listings_entrance_location_gist_idx`).

## Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o| OwnerProfile : owns
  User ||--o| CustomerProfile : has
  User ||--o{ UserAccountAction : subject
  User ||--o{ AdminAuditLog : actor
  OwnerProfile ||--o{ OwnerVerificationSubmission : submits
  OwnerProfile ||--o{ OwnerVerificationDocument : uploads
  OwnerProfile ||--o{ OwnerVerificationReview : reviewed_in
  ParkingListing ||--o{ CustomerReview : receives
  Booking ||--o| CustomerReview : verified_by
  CustomerReview ||--o| OwnerReviewResponse : answered_by
  CustomerReview ||--o{ ReviewModerationAction : moderated_in
  User ||--o{ MarketplaceReport : files
  User ||--o{ SupportTicket : creates
  SupportTicket ||--o{ SupportTicketMessage : contains
  SupportTicket ||--o{ SupportTicketAttachment : attaches
  Booking ||--o{ BookingDispute : disputed_in
  BookingDispute ||--o{ DisputeMessage : discusses
  BookingDispute ||--o{ DisputeEvidence : evidences
  BookingDispute ||--o{ DisputeStatusHistory : tracks
  User ||--o{ OperationalRiskFlag : flagged_on
```

## Phase 6 Tables Summary

| Table | Prisma Model | Key Constraints & Indexes |
| --- | --- | --- |
| `owner_verification_submissions` | `OwnerVerificationSubmission` | `UNIQUE(owner_profile_id, version)`, index on `(owner_profile_id, created_at)` |
| `owner_verification_documents` | `OwnerVerificationDocument` | `CHECK (file_size_bytes > 0)`, index on `(owner_profile_id, status)`, self-relation `replaced_by_document_id` |
| `owner_verification_reviews` | `OwnerVerificationReview` | Index on `(owner_profile_id, created_at)` |
| `user_account_actions` | `UserAccountAction` | Index on `(target_user_id, created_at)` |
| `customer_reviews` | `CustomerReview` | `UNIQUE(booking_id)`, `CHECK (rating >= 1 AND rating <= 5)`, index on `(listing_id, status, created_at)` |
| `owner_review_responses` | `OwnerReviewResponse` | `UNIQUE(review_id)` |
| `review_moderation_actions` | `ReviewModerationAction` | Index on `(review_id, created_at)` |
| `marketplace_reports` | `MarketplaceReport` | Index on `(target_type, target_id)`, `(status, created_at)` |
| `support_tickets` | `SupportTicket` | `UNIQUE(ticket_reference)`, indexes on `creator_user_id`, `status`, `priority` |
| `support_ticket_messages` | `SupportTicketMessage` | Index on `(ticket_id, created_at)`, `is_internal_note` boolean |
| `support_ticket_attachments` | `SupportTicketAttachment` | `CHECK (file_size_bytes > 0)`, index on `ticket_id` |
| `booking_disputes` | `BookingDispute` | `UNIQUE(dispute_reference)`, indexes on `booking_id`, `status`, `linked_refund_id` |
| `dispute_messages` | `DisputeMessage` | Index on `(dispute_id, created_at)`, `is_internal_note` boolean |
| `dispute_evidence` | `DisputeEvidence` | `CHECK (file_size_bytes > 0)`, index on `dispute_id` |
| `dispute_status_history` | `DisputeStatusHistory` | Index on `(dispute_id, created_at)` |
| `operational_risk_flags` | `OperationalRiskFlag` | `CHECK (score >= 0 AND score <= 100)`, indexes on `(entity_type, entity_id, signal_type)`, `(status, severity)` |
| `admin_audit_logs` | `AdminAuditLog` | Append-only indexes on `(entity_type, entity_id)`, `(action, created_at)`, `actor_user_id` |
