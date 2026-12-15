# Phase 7 API Specification

All endpoints return the standard Parqorbit envelope `{ success: true, data: ... }` or `{ success: false, error: { code, message, details? } }`.

## Public & Customer AI Routes (`/api/v1/ai`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/ai/status` | Public | Safe AI availability & feature flags (no secrets) |
| `POST` | `/api/v1/ai/search/interpret` | Optional | Parse natural-language parking query into validated structured filters |
| `POST` | `/api/v1/ai/search` | Optional | Interpret NL query + run authoritative PostGIS discovery, availability & quote check |
| `GET` | `/api/v1/ai/recommendations` | Optional | Deterministic ranked recommendations with explainable score breakdown & optional personalization |
| `POST` | `/api/v1/ai/recommendations/feedback` | Optional | Record customer feedback (`HELPFUL`, `NOT_HELPFUL`, `INACCURATE`, etc.) |
| `GET` | `/api/v1/ai/preferences` | `CUSTOMER` | Read customer AI personalization preferences |
| `PATCH` | `/api/v1/ai/preferences` | `CUSTOMER` | Update/toggle customer personalization preferences |
| `DELETE` | `/api/v1/ai/preferences` | `CUSTOMER` | Clear stored preferences and reset personalization history |
| `POST` | `/api/v1/ai/assistant/message` | Optional | Grounded Parking or Support Assistant turn |
| `GET` | `/api/v1/ai/assistant/conversations` | `CUSTOMER`, `OWNER` | List caller's active non-expired conversations |
| `GET` | `/api/v1/ai/assistant/conversations/:id` | `CUSTOMER`, `OWNER` | Get owned conversation message history |
| `DELETE` | `/api/v1/ai/assistant/conversations/:id` | `CUSTOMER`, `OWNER` | Delete owned conversation |
| `POST` | `/api/v1/ai/assistant/conversations/:id/escalate` | `CUSTOMER`, `OWNER` | Create Phase 6 `SupportTicket` preserving user's original message |
| `POST` | `/api/v1/ai/assistant/messages/:messageId/flag` | `CUSTOMER`, `OWNER` | Flag an assistant reply as inaccurate |
| `POST` | `/api/v1/ai/listings/generate-description` | `OWNER` | Generate grounded listing title/description/highlights draft |
| `POST` | `/api/v1/ai/listings/improve-description` | `OWNER` | Improve existing owner draft description without inventing features |

## Owner Analytics & Pricing Routes (`/api/v1/owners`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/owners/insights` | `OWNER` | Owner bookings, occupancy, Phase 5 verified revenue & insights (`?listingId=&days=30`) |
| `GET` | `/api/v1/owners/insights/demand` | `OWNER` | Cold-start-safe chronological demand forecast (`?listingId=&horizonDays=7`) |
| `GET` | `/api/v1/owners/insights/pricing-recommendations` | `OWNER` | Advisory pricing ranges & pricing history (`?listingId=`) |
| `POST` | `/api/v1/owners/insights/pricing-recommendations/:id/accept` | `OWNER` | Explicitly accept & apply pricing update + log `ListingPricingHistory` |
| `POST` | `/api/v1/owners/insights/pricing-recommendations/:id/dismiss` | `OWNER` | Dismiss advisory recommendation without changing price |

## Admin AI Insights, Usage & Anomaly Routes (`/api/v1/admin`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/admin/ai-insights` | `ADMIN` | Aggregated non-PII operational insights (`?dateFrom=&dateTo=&category=`) |
| `GET` | `/api/v1/admin/operational-insights` | `ADMIN` | Aggregated operational insights with optional `?export=csv` |
| `GET` | `/api/v1/admin/ai-usage` | `ADMIN` | AI usage, token, cost, cache & fallback telemetry (`?days=14&feature=`) |
| `GET` | `/api/v1/admin/ai-settings` | `ADMIN` | Read effective non-secret AI settings |
| `POST` | `/api/v1/admin/ai-settings` | `ADMIN` | Update AI feature toggles/quotas (mandatory `reason` audited in `AdminAuditLog`) |
| `POST` | `/api/v1/admin/anomalies/scan` | `ADMIN` | Execute Layer-1 rules + Layer-2 statistical/AI anomaly scan (advisory only) |
