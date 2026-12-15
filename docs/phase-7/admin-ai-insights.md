# AI-Assisted Admin Operational Insights

## Route & Endpoints

- **Frontend Route:** `/admin/ai-insights` (`AdminAIInsightsPage` -> `AdminAIInsightsDashboard`, linked inside `AdminLayout` under Dashboard).
- **Backend Endpoints:**
  - `GET /api/v1/admin/ai-insights` (`Role.ADMIN`)
  - `GET /api/v1/admin/operational-insights` (`Role.ADMIN`, supports `?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD&category=ALL|BOOKINGS|PAYMENTS|TRUST_OPS|SUPPORT|LISTINGS&export=csv`)

## Aggregated Data & Zero Unnecessary PII

Implemented in `AIAdminAnalyticsService.getAdminOperationalInsights`:
- Aggregates counts and rates across bookings (completed, cancelled, no-show, cancellation rate), Razorpay payments (captured, failed, failure rate, refunds, reconciliation exceptions), moderation queues (pending owner verifications, info-requested owners, pending listings, suspended listings), support ticket categories, open booking disputes, abuse report categories, and operational risk signals.
- Strictly avoids individual emails, phone numbers, or private documents in AI prompts, summaries, and exported CSV reports.
- Persists each report in `AIInsightRecord` (`scope: ADMIN`) and links directly to each operational Admin queue (`/admin/owners/verification`, `/admin/listings`, `/admin/support`, `/admin/disputes`, `/admin/risk-flags`, `/admin/reconciliation`).

## Human Decision Boundary

AI operational summaries are strictly advisory. AI can never approve/reject owners, suspend accounts, resolve disputes, or trigger refunds autonomously.
