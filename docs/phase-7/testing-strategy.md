# Phase 7 Testing Strategy

## Mocked vs. Live External Provider Distinction

All automated unit and integration tests use `FakeAIProvider` (`backend/tests/fakeAIProvider.ts`) or mocked `globalThis.fetch` so tests run deterministically with zero external network flakiness or credential leakage. **No live external Gemini/OpenAI API calls were executed during automated test runs** because external AI API credentials are not configured in the local `.env` (`AI_ENABLED=false`). Live provider verification requires supplying a valid `AI_API_KEY` server-side in `backend/.env`.

## Test Coverage Breakdown

1. **Backend Unit Tests (`backend/tests/unit/ai-core-guardrails-search.unit.test.ts` — 14 tests):**
   - Environment validation (`AI_ENABLED`, `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL`).
   - Input length validation, prompt injection detection, PII/secret redaction, Zod JSON validation, listing hallucination claim checks.
   - Deterministic NL parser (location, vehicle types, amenities, duration, tomorrow morning, budget, ambiguities).
   - `AIProviderRegistry`, `GeminiAIProvider` & `OpenAIAIProvider` REST payloads, and micro-USD cost estimation.

2. **Backend Integration Tests (Live PostgreSQL + PostGIS — 6 end-to-end scenarios):**
   - `backend/tests/integration/ai.search-recommendations-assistant.test.ts`: NL search with mocked AI + invalid JSON + timeout + AI disabled; deterministic recommendations, suspended listing exclusion, personalization opt-in/opt-out/clear, feedback; grounded assistant FAQ, booking ownership enforcement, cross-customer access refusal, prompt injection block, Phase 6 Support Ticket escalation.
   - `backend/tests/integration/ai.owner-admin-security.test.ts`: Listing writer grounding & hallucination rejection, no auto-publish; Owner insights Phase 5 revenue separation, cold-start forecast vs. chronological backtest forecast, advisory pricing accept + `ListingPricingHistory`; Admin RBAC, non-PII aggregation & CSV export, Layer-2 anomaly scan without auto-suspension, cross-user cache isolation, daily quota `429`, audited settings update, secret protection.

3. **Frontend Component & Portal Tests (`frontend/src/features/ai/__tests__/Phase7AIPortals.test.tsx` — 6 tests + 25 regression tests = 31/31 passing):**
   - `SmartParkingSearch`, `ParkingRecommendationCard`, `ParkingAssistant`, `ListingAIWriter`, `OwnerInsightsDashboard`, `AdminAIInsightsDashboard`, and `AIUsageDashboard`.

4. **Live Browser Verification:**
   - Verified in live Chromium against `http://localhost:5173` + `http://localhost:4000`: Landing navbar link, `/search` NL smart search parsing & fallback, `/parking-assistant` policy-grounded response + `POLICY:` source chips, and live prompt-injection guardrail refusal with zero browser console/page errors.
   - Reusable Playwright E2E script provided at `frontend/e2e/phase7-ai.spec.mjs`.
