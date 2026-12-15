# Intelligent Anomaly Detection

## Two-Layer Architecture Extending Phase 6 Risk Monitoring

Implemented in `AIAdminAnalyticsService.runAnomalyScan` (`POST /api/v1/admin/anomalies/scan`, `Role.ADMIN`) extending Phase 6 `OperationalRiskService` without replacing it:

### Layer 1: Deterministic Rules-Based Detection
1. Re-evaluates Phase 6 `OperationalRiskService.evaluateUserOperationalSignals` over the configured rolling window (excessive cancellations, repeated no-shows, repeated failed payments, multiple reports).
2. **Unusual Listing Price Swings (`RiskSignalType.UNUSUAL_PRICE_CHANGE`):** Inspects `ListingPricingHistory` for sudden hourly rate jumps ≥ 2.5× or drops ≤ 0.3×.
3. **High-Volume Duplicate Reports (`RiskSignalType.HIGH_VOLUME_DUPLICATE_REPORTS`):** Detects ≥ 3 reports filed against the same listing or account within the scan window.

### Layer 2: Statistical & Optional AI-Assisted Prioritization
1. **Booking Burst Statistical Z-Score:** Groups bookings created in the last 24 hours per customer, computes cohort mean and standard deviation, and flags accounts with ≥ 6 bookings and z-score ≥ 2.0 (`SUSPICIOUS_RESERVATION_PATTERN`).
2. **Advisory AI Ranking:** Optionally sends strictly anonymized signal metadata (flagKey, entityType, signalType, severity, score, layer—zero user emails or names) to `AIService` to prioritize investigation order, falling back cleanly to score-descending order when AI is disabled.

## Governance & Non-Punitive Safeguards

- All detected signals are written to `OperationalRiskFlag` with explicit `summary`, `detailsJson`, `score`, and timestamps, reviewed/escalated/dismissed by human Admins in `/admin/risk-flags`.
- Every scan execution is logged in `AdminAuditLog` (`AI_ANOMALY_SCAN_EXECUTED`).
- Anomaly detection **never** automatically suspends accounts and explicitly marks all scores as advisory signals rather than proof of fraud.
