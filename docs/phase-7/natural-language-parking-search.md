# Natural-Language Parking Search

## Flow

Implemented in `backend/src/modules/ai/ai.search.service.ts` (`AIParkingSearchService`) and integrated into `frontend/src/pages/parking/ParkingSearchPage.tsx` via `SmartParkingSearch` and `NaturalLanguageSearchInput`:

1. Customer submits an ordinary-language query (e.g., *"Find covered car parking with CCTV near Gachibowli for 3 hours under ₹200"*).
2. `AIRequestValidator` enforces input length and `AIGuardrailService` screens for prompt injection.
3. When AI is enabled, `AIService` invokes the lightweight model to extract structured intent JSON validated strictly against `llmSearchIntentOutputSchema` (using Parqorbit's actual `VehicleType`, `ParkingCategory`, and `PARKING_AMENITY_CATALOG` codes).
4. When AI is disabled, times out, fails, or returns malformed JSON, `parseNaturalLanguageQueryDeterministic` parses location, vehicle type, category, amenities, security preferences, relative dates (`tomorrow morning`, `tonight`), duration, and INR budget locally.
5. Validated filters are executed against **real PostgreSQL + PostGIS** via `ParkingDiscoveryService.searchPublicListings` (enforcing `APPROVED` listings and `ACTIVE` owners).
6. If a valid time window is parsed, `AvailabilityService.checkPublicAvailability` validates real bay availability and `BookingPricingService.calculateQuote` computes authoritative integer-paise INR quotes.
7. Standard search filters on `/search` remain completely usable regardless of AI status.

## Authoritative Boundaries

AI never invents parking listings, distances, live availability, prices, owner details, or booking confirmations.
