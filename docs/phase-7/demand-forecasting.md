# Parking Demand Forecasting

## Endpoint & UI

- **Backend Endpoint:** `GET /api/v1/owners/insights/demand?listingId=&horizonDays=7` (`Role.OWNER`).
- **Frontend Component:** `DemandForecastChart` inside `/owner/insights`.
- **Persistence:** `OwnerDemandForecast` (`owner_demand_forecasts` table) recording `periodStart`, `periodEnd`, `horizonDays`, `generatedAt`, `methodology`, `confidenceLevel`, `backtestMae`, and `insufficientData`.

## Cold-Start Guard (Zero Fabricated Predictions)

Forecasting requires at least:
- **14 days** of observed booking history span (`MIN_FORECAST_HISTORY_DAYS = 14`), AND
- **7 non-cancelled bookings** (`MIN_FORECAST_HISTORY_BOOKINGS = 7`).

When historical data is below these thresholds, Parqorbit returns `insufficientData: true`, `dailyForecast: []`, and `confidenceLevel: "INSUFFICIENT"`, displaying descriptive historical statistics (observed span, booking counts, cancellation rate, average daily bookings) instead of fabricating predictions from sparse or single-day data.

## Chronological Evaluation & Methodology

When sufficient data exists:
1. Constructs a contiguous zero-filled daily time series from first observed non-cancelled booking through today.
2. Performs a strict **chronological 80/20 train/validation split** (zero random shuffling, zero future data leakage) to compute out-of-sample Mean Absolute Error (`backtestMae`).
3. Refits a weighted seasonal day-of-week + recent 7-day trend + global baseline model (`chronological-dow-weighted-moving-average-v1`).
4. Respects listing operating hours (marking closed days as `0` / `CLOSED`) and caps predictions by realistic listing capacity ceilings.
5. Emits per-day expected bookings plus uncertainty interval (`lowerBound`–`upperBound`), weekday vs. weekend comparison, vehicle-type demand shares, and an explicit disclaimer that forecasts are advisory estimates, not guarantees.
