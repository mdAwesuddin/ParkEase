# Parqorbit Phase 6 – Customer Reviews & Ratings

## Overview

Parqorbit implements a verified, completed-booking review and rating system backed by `CustomerReview`, `OwnerReviewResponse`, and `ReviewModerationAction`, plus cached aggregate fields (`reviewCount`, `averageRating`) on `ParkingListing`.

## Strict Eligibility Rules

When a customer submits a review (`POST /api/v1/bookings/:bookingId/review`), `ReviewsAndReportsService` enforces every rule strictly on the backend:
1. **Completed Booking Only:** `booking.status === 'COMPLETED'`. Draft, pending, confirmed, active, cancelled, expired, and no-show bookings are rejected with `409 REVIEW_NOT_ELIGIBLE`.
2. **Verified Booking Ownership:** `booking.customerId === req.auth.userId`. Customers cannot review another driver's booking (`403 FORBIDDEN`).
3. **No Self-Reviews:** `booking.listing.ownerId !== req.auth.userId`. Multi-role owners cannot rate their own listings.
4. **No Duplicate Reviews:** Unique constraint on `CustomerReview.bookingId` ensures at most one review per completed booking (`409 REVIEW_ALREADY_EXISTS`).
5. **Rating Scale Validation:** Integer `1` to `5` enforced by both Zod (`z.number().int().min(1).max(5)`) and PostgreSQL `CHECK (rating >= 1 AND rating <= 5)`.
6. **Configurable Edit Window:** Customers may edit their review (`PATCH /api/v1/reviews/:reviewId`) within `REVIEW_EDIT_WINDOW_HOURS` (default `168` hours / 7 days). After expiration, edits return `409 REVIEW_EDIT_WINDOW_EXPIRED`.

## Publication & Rating Summary Calculation

- Configurable pre-publication moderation: `REVIEW_REQUIRE_MODERATION` (`false` by default -> `PUBLISHED` immediately; if `true` -> `PENDING_MODERATION` until admin approves).
- Whenever a review is created, edited, hidden, rejected, or reinstated, `recalculateListingRatingSummary(listingId)` runs transactionally to compute exact `COUNT(*)` and `AVG(rating)` over **`PUBLISHED` reviews only** and updates `ParkingListing.reviewCount` and `ParkingListing.averageRating`.
- `GET /api/v1/reviews?listingId=...` returns the live `ratingSummary` (average rating, review count, and 1★–5★ distribution) alongside published reviews and published owner responses.
- **Zero Fake Ratings:** Listings with zero published reviews display `"No verified reviews yet"` rather than fabricated ratings or counts.

## Owner Responses

- Listing owners can view reviews across all their listings via `GET /api/v1/owners/reviews` (`/owner/reviews`) and submit a single response via `POST /api/v1/owners/reviews/:reviewId/response`.
- Strictly verified that `review.listing.ownerId === req.auth.userId` (other owners receive `403 FORBIDDEN`).
- Unique constraint on `OwnerReviewResponse.reviewId` prevents duplicate responses (`409 RESPONSE_ALREADY_EXISTS`).
- Owner responses are independently moderatable by Admins without deleting the underlying customer review.
