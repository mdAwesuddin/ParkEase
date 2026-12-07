# Phase 5 – Payment Status Lifecycle

Parqorbit separates lifecycle state across six distinct domains so partial failures, retries, refunds, and settlements never corrupt booking state.

## 1. Domain State Separation
| Domain | Field / Model | Values |
| --- | --- | --- |
| Booking | `Booking.status` | `PENDING_PAYMENT`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `NO_SHOW` |
| Booking / Obligation Payment | `Booking.paymentStatus`, `PaymentObligation.status` | `NOT_REQUIRED`, `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `PAID`, `FAILED`, `CANCELLED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `PAYMENT_DUE`, `PARTIALLY_PAID`, `REQUIRES_REVIEW` |
| Payment Attempt | `PaymentRecord.attemptStatus` | `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `CANCELLED`, `REFUND_PENDING`, `PARTIALLY_REFUNDED`, `REFUNDED`, `REQUIRES_REVIEW` |
| Provider Status | `PaymentRecord.providerStatus` | Raw Razorpay string (`created`, `authorized`, `captured`, `failed`, `refunded`) |
| Refund | `PaymentRefund.status` | `PENDING`, `PROCESSED`, `FAILED` |
| Owner Transfer / Settlement | `OwnerSettlement.transferStatus`, `settlementStatus` | Transfer: `NOT_INITIATED`, `PENDING_HOLD`, `CREATED`, `PROCESSED`, `FAILED`, `REVERSED`, `REVERSAL_PENDING`, `REVERSAL_FAILED`; Settlement: `NOT_CONFIGURED`, `PENDING`, `ON_HOLD`, `SETTLED`, `FAILED`, `REVERSED` |

## 2. Payment Attempt State Diagram
```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> PENDING
  CREATED --> AUTHORIZED
  CREATED --> CAPTURED
  CREATED --> FAILED
  PENDING --> AUTHORIZED
  PENDING --> CAPTURED
  PENDING --> FAILED
  AUTHORIZED --> CAPTURED
  AUTHORIZED --> FAILED
  FAILED --> CAPTURED : Out-of-order late capture recovery
  CAPTURED --> REFUND_PENDING
  CAPTURED --> REQUIRES_REVIEW : Unfulfillable expired hold
  REFUND_PENDING --> PARTIALLY_REFUNDED
  REFUND_PENDING --> REFUNDED
  REFUND_PENDING --> CAPTURED : Refund failed & restored
  PARTIALLY_REFUNDED --> REFUND_PENDING
  PARTIALLY_REFUNDED --> REFUNDED
```

## 3. Non-Negotiable State Invariants
- `AUTHORIZED` ≠ `CAPTURED`: bookings never confirm until capture is verified.
- `CAPTURED` never regresses to `FAILED`.
- `PaymentRefund` is created in `PENDING` and only becomes `PROCESSED` after webhook or Razorpay API confirmation.
- `OwnerSettlement` is never marked `SETTLED` on transfer creation; only `transfer.settled` / `settlement.processed` webhooks or API reconciliation mark it `SETTLED`.
