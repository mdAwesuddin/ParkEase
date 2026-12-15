# AI Configuration

## Server-Side Environment Variables (`backend/src/config/env.ts`)

All provider credentials and default limits are validated on startup via Zod with `superRefine` checks:

| Variable | Default | Purpose |
| --- | --- | --- |
| `AI_ENABLED` | `false` | Master switch for external AI provider calls |
| `AI_PROVIDER` | `disabled` | `gemini`, `openai`, `openai_compatible`, or `disabled` |
| `AI_MODEL` | `""` | Primary model identifier (required when `AI_ENABLED=true`) |
| `AI_LIGHTWEIGHT_MODEL` | `""` | Lower-cost model for simple structured tasks |
| `AI_API_KEY` | `""` | Server-only provider API key (min 8 chars when enabled; never stored in DB or returned to frontend) |
| `AI_BASE_URL` | `""` | Required valid URL when `AI_PROVIDER=openai_compatible` |
| `AI_MAX_REQUESTS_PER_USER_PER_DAY` | `30` | Default per-user daily provider call quota |
| `AI_MAX_GLOBAL_REQUESTS_PER_DAY` | `1000` | Default platform-wide daily provider call quota |
| `AI_REQUEST_TIMEOUT_MS` | `15000` | Per-call provider timeout (1,000–60,000 ms) |
| `AI_MAX_INPUT_CHARS` | `2000` | Maximum user input text length |
| `AI_MAX_OUTPUT_TOKENS` | `1500` | Maximum output token ceiling |
| `AI_MAX_RETRIES` | `1` | Retry attempts on transient provider failures (0–3) |
| `AI_CACHE_ENABLED` | `true` | Enables user-isolated in-memory response caching |
| `AI_CACHE_TTL_SECONDS` | `300` | Cache TTL in seconds |
| `AI_PERSONALIZATION_ENABLED` | `true` | Global personalization toggle |
| `AI_CONVERSATION_RETENTION_DAYS` | `30` | TTL for stored `AIConversation` threads |
| `RATE_LIMIT_AI_MAX` | `40` | Express rate limit per window per user/IP |

## Runtime Admin Configuration (`ai_settings_config`)

Administrators can update non-secret operational controls (master toggle, per-feature toggles, daily quotas, input/output ceilings, timeout, cache, personalization, conversation retention) via `POST /api/v1/admin/ai-settings` with a mandatory audit reason logged in `AdminAuditLog`. API keys are strictly environment-only and never persisted in PostgreSQL.
