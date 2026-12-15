# Owner Demand & Business Insights

## Route & Backend API

- **Frontend Route:** `/owner/insights` (`OwnerInsightsPage` -> `OwnerInsightsDashboard`).
- **Backend Endpoint:** `GET /api/v1/owners/insights?listingId=&days=30` (`Role.OWNER`).
- **Service:** `AIOwnerAnalyticsService.getOwnerInsights` (`backend/src/modules/ai/ai.owner-analytics.service.ts`).

## Authoritative Metrics

- **Bookings:** Total bookings, completed bookings, active/confirmed bookings, cancellations, cancellation rate %, no-shows, no-show rate %, average duration (preferring completed `ParkingSession.actualDurationMinutes` where available).
- **Verified Revenue (Phase 5 Source of Truth):** Computed strictly from `OwnerEarningsLedger` (`grossCapturedPaise`, `commissionPaise`, `refundDeductionsPaise`, `netEarningsPaise`). Uncollected `PaymentObligation` balances (`PENDING`, `PAYMENT_DUE`, `PARTIALLY_PAID`) are displayed separately as `pendingUncollectedObligationsPaise` and are **never** counted as completed revenue.
- **Real Booked Occupancy:** Computed as `bookedBayHours / (totalConfiguredBays * averageDailyOperatingHours * windowDays) * 100`, strictly distinct from static configured bay capacity.
- **Demand Patterns:** Popular vehicle types, day-of-week distribution (weekday vs. weekend), peak UTC arrival hours, and payment policy split.

## Insufficient Data Handling

When fewer than 3 bookings exist in the selected window, Parqorbit sets `insufficientData: true`, skips LLM summarization, and clearly explains that more booking history is needed before behavioral trends can be inferred.
