# Phase 7 Known Limitations & Deferred Scope

## Data-Dependent Features

- **Parking Demand Forecasting:** Requires at least 14 days of historical span and 7 non-cancelled bookings per scope (`owner` or `listing`). Facilities with less history receive a clear cold-start insufficient-data notice and descriptive historical stats rather than fabricated predictions.
- **Smart Pricing Comparables:** Market median comparisons require at least 2 other public `APPROVED` Parqorbit listings in the same city. When fewer comparables exist, the UI explicitly discloses limited comparable data and bases advisory ranges on listing configuration and own occupancy.
- **Personalized Recommendations:** New customers without saved preferences or past bookings receive transparent deterministic ranking until they save preferences or complete bookings.

## Operational & Environment Limitations

- **In-Memory Response Cache & Rate Limiter:** Both `AIUsageService` response cache and `createAIRateLimiter` currently use bounded single-node in-memory stores. Multi-node Redis backing is deferred to Phase 10 (Production Readiness).
- **External AI Provider Live Verification:** Local `.env` ships with `AI_ENABLED=false` and no live Gemini/OpenAI API key. Automated tests verify provider HTTP contracts via mocked `fetch` and `FakeAIProvider`; live external provider verification must be performed once a real server-side `AI_API_KEY` is configured.
- **Node 22.12 / jsdom 31 Compatibility:** Running frontend Vitest under Node 22.12 requires `NODE_OPTIONS="--require ./src/test/node22-compat.cjs"` until the host upgrades to Node ≥ 22.15.
- **Pre-existing Concurrency Test Pool Contention:** In the existing Phase 4 `backend/tests/integration/booking.concurrency.test.ts`, running 6 simultaneous OTP requests against a local Docker PostgreSQL container can hit Prisma's 2,000 ms interactive transaction wait timeout under load (`Transaction API error: Unable to start a transaction in the given time`). All 23 other backend test files (76 tests, including all 20 Phase 7 tests) pass consistently.

## Explicitly Out of Scope (Deferred)

- Production cloud deployment, CI/CD, Redis infrastructure, and monitoring/backups (Phase 10).
- React Native iOS/Android mobile apps and store releases (Phase 11).
- Automatic dynamic price modification, autonomous refunds/payments, autonomous owner approvals, autonomous account suspensions, and third-party data scraping.
