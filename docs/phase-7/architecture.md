# Phase 7 – AI & Smart Parking Architecture

## Overview

Phase 7 extends **Parqorbit** (Phases 1–6) with an extensible, vendor-neutral AI and Smart Parking layer built directly inside the existing Node.js + Express + TypeScript backend and React + RTK Query frontend. Core marketplace services (PostGIS spatial discovery, PostgreSQL row-locked booking availability, integer-paise INR pricing, Razorpay payments, and Phase 6 Trust & Operations workflows) remain the sole authoritative sources of truth.

## Architectural Decision: Node.js Orchestration (No Separate Python Service)

All Phase 7 capabilities—LLM provider orchestration, natural-language search intent parsing, deterministic multi-factor recommendation scoring, grounded customer/support assistance, listing copy generation, chronological time-series demand forecasting, advisory pricing analysis, and two-layer statistical anomaly detection—run natively inside the existing Node.js/TypeScript backend against PostgreSQL/PostGIS via Prisma. Introducing a separate Python/FastAPI service was evaluated and deliberately avoided because current operational scale and deterministic statistical models do not justify cross-service network hops, duplicated auth/schema logic, or extra deployment complexity.

## Backend Module Structure (`backend/src/modules/ai/`)

- `ai.types.ts` — Shared provider, intent, recommendation, assistant, and analytics interfaces.
- `ai.validators.ts` — Zod schemas for HTTP inputs AND strict zero-trust Zod schemas for LLM JSON outputs.
- `ai.provider.ts` — `AIProvider` interface, `GeminiAIProvider`, `OpenAIAIProvider` (OpenAI + OpenAI-compatible), `DisabledAIProvider`, and `AIProviderRegistry`.
- `ai.guardrails.ts` — `AIGuardrailService` and `AIRequestValidator` (prompt-injection checks, untrusted data boundaries, outbound PII redaction, secret scrubbing, JSON validation, listing claim verification).
- `ai.prompts.ts` — `AIPromptService` and approved `PARQORBIT_KNOWLEDGE_BASE`.
- `ai.usage.service.ts` — `AIUsageService` (admin-configurable settings, daily global/per-user quotas, token & micro-USD cost tracking, strictly user-isolated response cache).
- `ai.service.ts` — `AIService` orchestrator with automatic deterministic fallbacks.
- `ai.search.service.ts` — `AIParkingSearchService` (NL intent parsing + PostGIS + Availability + Pricing verification).
- `ai.recommendation.service.ts` — `AIRecommendationService` (deterministic explainable ranking + opt-in personalization).
- `ai.assistant.service.ts` — `AIAssistantService` (Parking Assistant + Support Assistant + Phase 6 Support Ticket escalation).
- `ai.listing-writer.service.ts` — `AIListingWriterService` (grounded owner copywriter).
- `ai.owner-analytics.service.ts` — `AIOwnerAnalyticsService` (owner KPIs, cold-start-safe forecasting, advisory pricing recommendations).
- `ai.admin-analytics.service.ts` — `AIAdminAnalyticsService` (aggregated non-PII operational insights, CSV export, Layer-2 anomaly scanning).
- `ai.controller.ts` & `ai.routes.ts` — Express controllers and routers mounted at `/api/v1/ai`, `/api/v1/owners`, and `/api/v1/admin`.

## Non-Dependency Invariant

When `AI_ENABLED=false` or an external AI provider fails/times out:
- Standard search, booking, pricing, Razorpay payments, owner listing management, and admin workflows continue with zero interruption.
- Smart search, recommendations, assistant policy Q&A, listing writing, owner insights, and admin operational summaries automatically fall back to deterministic, verified Parqorbit engines.
