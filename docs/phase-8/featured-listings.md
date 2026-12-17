# Featured Parking Listings & Sponsored Visibility

## Overview

Owners can sponsor approved parking listings at `/owner/promotions` using Admin-configured `FeaturedListingPackage` offerings (`SEARCH_TOP`, `AREA_FEATURED`, `SPONSORED_SLOT`, `CATEGORY_FEATURED`).

## Eligibility & Ranking Integrity Rules

Paid or subscription-entitled placements **never** bypass marketplace quality or driver search criteria:
1. **Listing Approval**: Only `APPROVED` listings may be sponsored; `DRAFT`, `PENDING_REVIEW`, `REJECTED`, and `SUSPENDED` listings are rejected with `400 FEATURED_LISTING_INELIGIBLE`.
2. **Owner Status**: Owner account must be `ACTIVE`.
3. **Suspension Exclusion**: If an already-featured listing is later suspended by an administrator, `ParkingDiscoveryService.searchPublicListings` immediately excludes it from public search results.
4. **Search Filter Preservation**: Sponsored boost applies **only** after PostgreSQL/PostGIS spatial radius, city, vehicle type, category, amenity, and price filters have executed—and only on default relevance/nearest sort (explicit `price_asc` / `price_desc` sorting is never distorted).
5. **Transparent Disclosure**: Every promoted listing returns `sponsorship: { isSponsored: true, badgeLabel: "Sponsored" | "Featured", placementType, featuredListingId }` and displays a clear disclosure badge on `ParkingSearchPage`, `CityParkingPage`, and `ParkingDetailPage`.

## Payment & Entitlement Paths

- **Subscription entitlement**: Consumes an available `featuredListingSlots` slot from the owner's active subscription (`fundedBySubscriptionEntitlement = true`, `amountPaise = 0`).
- **Paid Razorpay Order**: Creates a `PENDING_PAYMENT` placement and activates it strictly after backend HMAC signature and gateway capture verification (`POST /api/v1/owners/featured-listings/verify`).
- **Duplicate Prevention**: Blocks overlapping active/pending placements for the same `(listingId, placementType)`.
- **Engagement Metrics**: Tracks impressions (`impressionsCount`) and clicks (`POST /api/v1/featured-listings/:id/click`) with CTR calculation.
