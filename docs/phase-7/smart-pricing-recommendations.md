# Smart Pricing Recommendations

## Endpoints & UI

- `GET /api/v1/owners/insights/pricing-recommendations?listingId=` (`Role.OWNER`)
- `POST /api/v1/owners/insights/pricing-recommendations/:id/accept` (`Role.OWNER`)
- `POST /api/v1/owners/insights/pricing-recommendations/:id/dismiss` (`Role.OWNER`)
- Frontend Component: `PricingRecommendationCard` inside `/owner/insights`.

## Advisory Methodology

Implemented in `AIOwnerAnalyticsService.getPricingRecommendations`:
- Inspects the owner's current `ParkingPricing` rule, 30-day booked occupancy, configured amenities, and comparable **public `APPROVED` Parqorbit listings** in the same city (excluding the owner's own listing).
- If fewer than 2 comparable public listings exist in the same city, Parqorbit explicitly discloses that comparable market data is unavailable and never fabricates competitor pricing.
- Computes conservative, transparent suggestions clamped within ±25% of the owner's current hourly rate, rounded to ₹5 increments, with `suggestedMinHourlyPaise`, `suggestedMaxHourlyPaise`, `suggestedTargetHourlyPaise`, supporting factors, and considerations.
- Persists each suggestion in `PricingRecommendation` (`SUGGESTED`, 7-day expiry).

## Strict Owner Authority & Pricing History

- **No Automatic Dynamic Pricing:** Owner-set prices remain the sole source of truth. Rates never change unless the owner explicitly calls `/accept`.
- **Validation & Audit Trail:** Accepting a suggestion validates integer-paise bounds, updates `ParkingPricing` atomically, marks the recommendation `ACCEPTED` with `actedByUserId` and `actedAt`, and inserts an immutable `ListingPricingHistory` row (`source: "OWNER_ACCEPTED_AI_RECOMMENDATION"`). Manual price edits in `OwnerListingsService.updateListing` also record `ListingPricingHistory` (`source: "OWNER_MANUAL"`).
- **Non-Discrimination:** Pricing suggestions use listing and aggregate demand features only—never personal customer attributes.
