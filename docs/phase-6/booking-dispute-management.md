# Parqorbit Phase 6 – Booking Dispute Management

## Overview

Booking Dispute Management handles structured post-booking or operational disagreements between Customers and Owners at `/support/disputes` (Customers/Owners) and `/admin/disputes` + `/admin/disputes/:disputeId` (Administrators).

## Supported Dispute Reasons (`DisputeReason`)

- `PARKING_UNAVAILABLE`
- `OWNER_NO_ACCESS`
- `CUSTOMER_NO_SHOW`
- `INCORRECT_DURATION`
- `OVERTIME_DISAGREEMENT`
- `INCORRECT_CHARGES`
- `UNRESOLVED_PAYMENT_OBLIGATION`
- `REFUND_ISSUE`
- `CANCELLATION_DISAGREEMENT`
- `INCORRECT_LISTING_REPRESENTATION`
- `OTHER`

## Lifecycle & Participant Access

- **Statuses (`DisputeStatus`):** `OPEN`, `UNDER_REVIEW`, `WAITING_FOR_INFO`, `RESOLVED`, `DISMISSED`.
- **Creation (`POST /api/v1/bookings/:bookingId/disputes`):**
  - Verifies the caller is either the booking's customer or the listing's owner.
  - Prevents duplicate open disputes on the same booking (`409 DISPUTE_ALREADY_OPEN`).
  - Generates a unique reference (`DSP-YYYYMMDD-XXXXXX`), records initial `DisputeStatusHistory`, logs notifications, and evaluates advisory risk rules (`REPEATED_BOOKING_DISPUTES`).
- **Evidence Uploads (`POST /api/v1/disputes/:disputeId/evidence`):**
  - Stored in `PrivateDocumentStorageProvider` (`dispute-evidence/<disputeId>/`) with magic-byte validation.
  - Access (`GET /api/v1/disputes/evidence/:evidenceId`) restricted exclusively to booking customer, listing owner, or `ADMIN`.
- **Threaded Messages & Internal Notes:**
  - Participants exchange messages; Admins can add `isInternalNote: true` entries strictly hidden from non-Admin views.

## Full Financial & Session Context in `/admin/disputes/:disputeId`

`GET /api/v1/admin/disputes/:disputeId` loads all linked Phase 4 & Phase 5 operational context:
- Booking details, vehicle, timestamps, status, and cancellation details
- Linked Phase 4 `ParkingSession` (check-in/check-out times, overtime)
- All Phase 5 `PaymentRecord` rows (including captured amounts & Razorpay payment IDs)
- Linked Phase 5 `PaymentObligation` rows and existing `PaymentRefund` rows
- Dispute evidence files, conversation thread (including internal notes), and chronological `DisputeStatusHistory`

## Financial Safety & Phase 5 `RefundService` Integration

> **Strict Rule:** Admin dispute resolution **NEVER** directly mutates `PaymentRecord.status`, `PaymentRecord.attemptStatus`, or `PaymentObligation.status`, and **NEVER** creates a duplicate refund implementation.

When an Admin resolves a dispute with an authorized full or partial refund (`POST /api/v1/admin/disputes/:disputeId/resolve` with `triggerRefundPaymentId` and optional `refundAmountPaise`):
1. The service verifies the selected `PaymentRecord` belongs to the disputed booking.
2. It delegates directly to Phase 5 `RefundService.initiateRefund({ paymentRecordId, actorUserId: adminUserId, actorRole: 'ADMIN', input: { amountPaise, reason, reasonCategory: 'ADMIN_REFUND', speed: 'normal', idempotencyKey } })`.
3. `RefundService` performs row locking, captured-balance verification, transfer reversal pre-checks (when Route is enabled), Razorpay API refund initiation with `X-Refund-Idempotency`, and keeps the refund `PENDING` until provider webhook/reconciliation confirmation.
4. `BookingDispute.linkedRefundId` stores the resulting Phase 5 `PaymentRefund.id`, and the resolution is recorded in `DisputeStatusHistory` and `AdminAuditLog`.
