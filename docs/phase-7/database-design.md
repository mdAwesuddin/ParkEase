# Phase 7 Database Design

## Additive Migrations

Historical migrations were untouched. Two additive migrations were added in `backend/prisma/migrations/`:
1. `20261214100000_phase7_ai_enums/migration.sql` — Extends `RiskSignalType` with `UNUSUAL_PRICE_CHANGE` and `HIGH_VOLUME_DUPLICATE_REPORTS`; creates `AIFeatureType`, `AIProviderType`, `AIMessageRole`, `AIFeedbackKind`, `AIInsightScope`, and `PricingRecommendationStatus`.
2. `20261214100100_phase7_ai_smart_parking/migration.sql` — Creates 10 additive tables with indexes and foreign keys.

## New Models (`backend/prisma/schema.prisma`)

- `AISettingsConfig` (`ai_settings_config`): Singleton admin operational settings (non-secret; API keys remain strictly env-only).
- `AIUsageRecord` (`ai_usage_records`): Per-request telemetry, token usage, micro-USD estimated cost, latency, cache/fallback flags; indexed by `[createdAt DESC]`, `[userId, createdAt DESC]`, `[feature, createdAt DESC]`, `[provider, model, createdAt DESC]`.
- `CustomerAIPreference` (`customer_ai_preferences`): 1:1 with `User`; opt-in personalization toggle, preferred vehicle/category/amenities/city/budget, capped sanitized recent searches, `clearedAt` reset marker.
- `AIConversation` (`ai_conversations`) & `AIConversationMessage` (`ai_conversation_messages`): User-owned assistant conversations with retention `expiresAt` index, grounding source refs JSON, fallback metadata, and user inaccuracy flagging (`flaggedIncorrect`, `flagReason`).
- `AIRecommendationFeedback` (`ai_recommendation_feedback`): Customer feedback on ranked recommendations linked to `ParkingListing`.
- `OwnerDemandForecast` (`owner_demand_forecasts`): Recorded forecast windows, cold-start flag, methodology, confidence, chronological holdout `backtestMae`, and forecast JSON.
- `PricingRecommendation` (`pricing_recommendations`): Advisory pricing ranges, supporting factors, `SUGGESTED | ACCEPTED | DISMISSED | EXPIRED` lifecycle, `actedByUserId`, `actedAt`, `appliedHourlyRatePaise`, `expiresAt`.
- `ListingPricingHistory` (`listing_pricing_history`): Immutable audit trail of every owner manual or AI-accepted price change (`previousHourlyRatePaise`, `newHourlyRatePaise`, `changedByUserId`, `source`, `pricingRecommendationId`).
- `AIInsightRecord` (`ai_insight_records`): Persisted owner/admin insight summaries and non-PII metric snapshots.

All booking, session, payment, earnings, support ticket, and risk flag records reuse existing Phase 2–6 tables without duplication.
