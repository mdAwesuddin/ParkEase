# Parqorbit Phase 6 – Operational Risk & Fraud Monitoring

## Overview

Parqorbit implements a deterministic, configurable **rules-based operational risk flagging system** (`backend/src/modules/trust-ops/risk.service.ts`) surfaced to administrators at `/admin/risk-flags`.

> **Important Scope Boundary:** No machine-learning fraud model is used in Phase 6, and **risk flags NEVER automatically suspend, ban, or penalize any user or listing**. Every flag is strictly advisory and requires human administrative review.

## Supported Rules & Configurable Thresholds

Thresholds are configurable via environment variables (`backend/src/config/env.ts`):

| Signal Type (`RiskSignalType`) | Default Threshold | Window | Triggering Condition |
| --- | --- | --- | --- |
| `EXCESSIVE_CANCELLATIONS` | `RISK_CANCELLATION_THRESHOLD` (`5`) | 30 days | Customer reaches or exceeds configured cancelled booking count. |
| `REPEATED_FAILED_PAYMENTS` | `RISK_FAILED_PAYMENT_THRESHOLD` (`5`) | 7 days | Customer accumulates repeated failed Razorpay payment attempts. |
| `REPEATED_ABUSE_REPORTS` | `RISK_REPORT_THRESHOLD` (`3`) | 30 days | Entity (listing, owner, customer, or review) receives repeated distinct abuse reports. |
| `REPEATED_BOOKING_DISPUTES` | `RISK_DISPUTE_THRESHOLD` (`3`) | 60 days | Customer or owner reaches configured booking dispute count. |
| `SUSPICIOUS_HOLD_PATTERN` | `RISK_EXPIRED_HOLD_THRESHOLD` (`5`) | 7 days | Repeated expired upfront reservation holds without payment completion. |

## Flag Lifecycle & Deduplication

- **Severities (`RiskSeverity`):** `LOW`, `MEDIUM`, `HIGH` (with integer `score` constrained to `0..100` in PostgreSQL).
- **Statuses (`RiskFlagStatus`):** `OPEN`, `REVIEWED`, `DISMISSED`, `ACTION_TAKEN`.
- **Deduplication:** Before creating a new flag, `OperationalRiskService.upsertAdvisoryFlag` checks for an existing `OPEN` flag for the same `(entityType, entityId, signalType)`. If present, it updates the signal metadata/count/severity rather than flooding the queue with duplicate flags.
- **On-Demand Evaluation:** Admins can run a fresh rules sweep on demand via `POST /api/v1/admin/operational-risk-flags/evaluate`, and event hooks also evaluate relevant signals after report submission and dispute creation.

## Admin Review Workflow (`/admin/risk-flags`)

- Filter by status, severity, and signal type.
- Inspect supporting JSON evidence (`evidenceJson`: counts, lookback window, entity summary).
- Transition flag to `REVIEWED`, `DISMISSED`, or `ACTION_TAKEN` with mandatory `reviewNotes` (`PATCH /api/v1/admin/operational-risk-flags/:flagId`), logged automatically in `AdminAuditLog`.
