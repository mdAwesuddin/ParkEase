# AI Usage & Cost Controls

## Telemetry (`ai_usage_records`)

Every AI request (live provider call, cache hit, deterministic fallback, or failure) records an `AIUsageRecord` via `AIUsageService.recordUsage`:
- `userId` & `userRole` (where authenticated)
- `feature` (`AIFeatureType`)
- `provider` (`AIProviderType`) and `model`
- `promptTokens`, `completionTokens`, `totalTokens`
- `estimatedCostUsdMicros` (integer micro-USD computed per model pricing table; `0` for cache hits and deterministic fallbacks)
- `durationMs`, `success`, `cached`, `fallbackUsed`, `errorCode`, `createdAt`

## Quota, Rate Limiting & Cost Control Layers

1. **Express Rate Limiter (`createAIRateLimiter`):** Limits AI endpoints to `RATE_LIMIT_AI_MAX` per window keyed by authenticated `userId` or IP (`429 RATE_LIMITED`).
2. **Daily Platform & Per-User Quotas:** `AIUsageService.assertWithinDailyQuota` enforces `dailyGlobalRequestLimit` and `dailyPerUserRequestLimit` strictly on non-cached provider calls (`429 AI_USAGE_LIMIT_EXCEEDED`).
3. **User-Isolated Response Cache:** `AIUsageService.buildScopedCacheKey` scopes cache keys by `user:${userId}` (or `public` for unauthenticated calls) + `feature` + SHA-256 payload digest with bounded capacity (500 entries) and configurable TTL (`cacheTtlSeconds`). Cache entries never leak across users.
4. **Input & Output Ceilings:** Enforces `maxInputChars` (default 2,000) and `maxOutputTokens` (default 1,500).
5. **Lightweight Model Tiering:** Routes structured classification/parsing/summarization tasks to `AI_LIGHTWEIGHT_MODEL`.
6. **Admin Controls (`/admin/ai-insights` -> `AIUsageDashboard`):** Admins view usage/cost summaries (`GET /api/v1/admin/ai-usage`) and update master/per-feature toggles and limits (`POST /api/v1/admin/ai-settings`) with mandatory audit logging.
