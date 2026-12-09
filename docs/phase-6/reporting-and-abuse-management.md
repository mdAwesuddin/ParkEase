# Parqorbit Phase 6 – Reporting & Abuse Management

## Overview

Parqorbit provides a unified reporting workflow allowing authenticated Customers and Owners to report suspicious listings, abusive behavior, misleading pricing, fake reviews, spam, or booking misconduct without exposing the reporter's identity to the reported party.

## Report Targets & Categories

- **Supported Target Types (`ReportTargetType`):**
  - `LISTING`
  - `OWNER`
  - `CUSTOMER`
  - `REVIEW`
  - `BOOKING`
- **Supported Categories (`ReportCategory`):**
  - `INCORRECT_LISTING_INFO`
  - `FRAUD_OR_SUSPICIOUS`
  - `UNSAFE_LOCATION`
  - `MISLEADING_PRICING`
  - `ABUSIVE_BEHAVIOR`
  - `FAKE_REVIEW`
  - `SPAM`
  - `BOOKING_MISCONDUCT`
  - `OTHER`

## Submission Rules (`POST /api/v1/reports`)

- Requires authenticated user (`CUSTOMER`, `OWNER`, or `ADMIN`).
- Protected by a dedicated rate limiter (`createReportRateLimiter`: max 10 reports / 15 minutes per user/IP by default).
- Validates that the referenced target entity actually exists before storing the report (`404 NOT_FOUND` if invalid).
- **Duplicate Throttling:** Prevents the same user from submitting repeated open reports against the same `(targetType, targetId)` within 24 hours (`409 DUPLICATE_REPORT`).
- **Reporter Privacy:** Reporter identity is visible to Admins in `/admin/reports`, never exposed to the reported owner, customer, or public listing endpoints.
- **No Automatic Bans:** Submitting reports **never** automatically suspends an account or listing. Instead, crossing the configured report threshold (`RISK_REPORT_THRESHOLD`) creates an **advisory** `OperationalRiskFlag` (`REPEATED_ABUSE_REPORTS`) for human admin review.

## Admin Reporting Dashboard (`/admin/reports`)

Backed by `GET /api/v1/admin/reports` and `PATCH /api/v1/admin/reports/:reportId`:
- Status workflow: `NEW` → `UNDER_REVIEW` → `ESCALATED` → `RESOLVED` / `DISMISSED`.
- Admins can filter by status, target type, and category; assign themselves; request additional context; escalate; resolve or dismiss with mandatory `resolutionNotes`; and cross-navigate directly to the target owner, customer, listing, review, or booking.
- Every state transition is logged in `AdminAuditLog` and emits `report.created` / `report.updated` to `admin:operations`.
