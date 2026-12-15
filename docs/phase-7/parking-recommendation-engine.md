# Intelligent Parking Recommendation Engine

## Architecture

Implemented in `backend/src/modules/ai/ai.recommendation.service.ts` (`AIRecommendationService`). Candidates are always sourced through `ParkingDiscoveryService.searchPublicListings`, ensuring non-approved (`DRAFT`, `PENDING_REVIEW`, `REJECTED`, `SUSPENDED`) listings and inactive owners are never recommended.

## Deterministic Explainable Scoring (0–100)

An LLM never invents ranking scores. Scores are calculated deterministically from verified Parqorbit data:

- **Distance Suitability (0–22):** Normalized PostGIS `distanceMeters` within search radius.
- **Availability (0–20):** Verified via `AvailabilityService.checkPublicAvailability` when a booking window is supplied (unavailable facilities are excluded completely) or `acceptingBookings` status.
- **Price Suitability (0–18):** Derived from real integer-paise hourly/quoted rates relative to candidate pool and optional budget ceiling.
- **Amenity Match (0–12):** Exact overlap against requested or saved `PARKING_AMENITY_CATALOG` codes.
- **Listing Quality & Verified Operator (0–10):** `OwnerVerificationStatus.APPROVED` bonus plus verified `CustomerReview` average rating.
- **Vehicle Compatibility (0–8):** Strict `ParkingCapacity` check (`totalCapacity > 0`).
- **Operating Hours Compatibility (0–8):** Verified via `isWindowWithinOperatingHours` / 24/7 schedule.
- **Optional Preference Bonus (0–8):** Strictly `0` when personalization is disabled or history is insufficient.

## Grounded Explanations & Feedback

Every badge shown on `ParkingRecommendationCard` and `RecommendationExplanation` corresponds strictly to real database facts (e.g., *"Closest suitable parking (420 m)"*, *"Covered parking with CCTV"*, *"Verified operator"*). Customers can submit feedback (`HELPFUL`, `NOT_HELPFUL`, etc.) via `POST /api/v1/ai/recommendations/feedback`.
