# Phase 7 Environment Setup

## Default Local Development (AI Disabled / Fallback Mode)

Parqorbit runs completely out of the box with `AI_ENABLED=false` (no external AI API key required). All Phase 7 endpoints and UI screens remain functional using deterministic parsers, real PostGIS/Availability/Pricing engines, grounded policy templates, and statistical forecasting/anomaly models.

## Enabling Google Gemini (Optional)

Add to `backend/.env` (never commit secrets or add to `frontend/.env`):

```env
AI_ENABLED=true
AI_PROVIDER="gemini"
AI_MODEL="gemini-2.5-flash"
AI_LIGHTWEIGHT_MODEL="gemini-2.5-flash-lite"
AI_API_KEY="your-server-side-gemini-api-key"
AI_MAX_REQUESTS_PER_USER_PER_DAY=30
AI_MAX_GLOBAL_REQUESTS_PER_DAY=1000
AI_REQUEST_TIMEOUT_MS=15000
AI_MAX_INPUT_CHARS=2000
AI_MAX_OUTPUT_TOKENS=1500
AI_CACHE_ENABLED=true
AI_PERSONALIZATION_ENABLED=true
```

## Enabling OpenAI or OpenAI-Compatible Endpoints (Optional)

```env
AI_ENABLED=true
AI_PROVIDER="openai" # or "openai_compatible"
AI_MODEL="gpt-4o-mini"
AI_LIGHTWEIGHT_MODEL="gpt-4o-mini"
AI_API_KEY="sk-your-server-side-key"
# Required only when AI_PROVIDER="openai_compatible":
AI_BASE_URL="https://your-compatible-endpoint/v1"
```

## Database Migrations

```bash
cd backend
npx prisma generate
npx prisma migrate deploy
```

## Frontend Vitest on Node 22.12

`jsdom@31.0.1` transitively loads `undici@8`, which references `zlib.createZstdDecompress` (introduced in Node 22.15+). On Node 22.12, run frontend Vitest with the included compatibility preload:

```powershell
cd frontend
$env:NODE_OPTIONS = "--require ./src/test/node22-compat.cjs"
npx vitest run --testTimeout=15000
```
