# Parqorbit Phase 6 – Review & Content Moderation

## Overview

Administrators moderate customer reviews and owner responses through `/admin/reviews`, backed by `GET /api/v1/admin/reviews` and `POST /api/v1/admin/reviews/:reviewId/moderate`.

## Visibility Statuses (`ReviewStatus`)

- `PENDING_MODERATION` — Awaiting admin approval when `REVIEW_REQUIRE_MODERATION=true`.
- `PUBLISHED` — Visible on public listing pages (`ParkingDetailPage`), customer booking history, and owner dashboards, and included in `ParkingListing.averageRating` / `reviewCount`.
- `HIDDEN` — Temporarily or permanently hidden from public view (automatically excluded from listing rating aggregates).
- `REJECTED` — Rejected for violating content policy (excluded from listing rating aggregates).

## Moderation Capabilities

1. **Filtered Queues:** Filter by status (`PENDING_MODERATION`, `PUBLISHED`, `HIDDEN`, `REJECTED`), `reportedOnly=true` (surfaces reviews with open abuse reports), listing, or keyword search.
2. **Independent Target Moderation (`targetPart`):**
   - `REVIEW` — Approve/Publish, Hide, Reject, or Reinstate the customer's review.
   - `OWNER_RESPONSE` — Hide, Reject, or Reinstate an abusive or policy-violating owner response without affecting the customer's review.
3. **Mandatory Moderation Reason:** Every moderation action requires a written `reason` (min 5 characters).
4. **Rating Integrity Protection:** Administrators cannot arbitrarily edit a customer's numeric star rating (`rating` is immutable to admins); moderation only governs visibility (`PUBLISHED` / `HIDDEN` / `REJECTED`) with full transparency.
5. **Automatic Recalculation:** Every visibility change to a `REVIEW` atomically recalculates `ParkingListing.reviewCount` and `ParkingListing.averageRating` inside the same database transaction.
6. **Audit & History:** Every decision creates both a `ReviewModerationAction` record (visible chronologically in the review moderation history) and an append-only `AdminAuditLog` entry.
