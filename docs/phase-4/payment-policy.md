# Parqorbit – Owner Payment Policies & Phase 5 Gateway Readiness

Implemented in `backend/src/modules/bookings/payment.provider.ts` and `booking.service.ts`.

## 1. Supported Policies

| Policy | Customer Choice | Initial Booking Status | Initial Payment Status | Hold Created? | QR Issued Immediately? |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **`UPFRONT`** | Must use `UPFRONT` | `PENDING_PAYMENT` | `PENDING` | Yes (`ReservationHold`) | No (waits for verified payment in Phase 5) |
| **`AFTER_PARKING`** | Must use `AFTER_PARKING` | `CONFIRMED` | `PAYMENT_DUE` | No | Yes (single-use cryptographic QR) |
| **`BOTH`** | Customer selects `UPFRONT` or `AFTER_PARKING` | Depends on selection | Depends on selection | If `UPFRONT` | If `AFTER_PARKING` |

## 2. Guardrails & Phase 5 Extension Seam

- **No Simulated Payments:** `DeferredPhase5PaymentProvider` never marks `PaymentRecord` or `Booking` as `PAID` without verified gateway confirmation.
- **No Unauthorized Overrides:** Customers and owners have zero API endpoints to manually set `paymentStatus = PAID` or `REFUNDED`.
- **Phase 5 Readiness:** Swapping `DeferredPhase5PaymentProvider` with a Razorpay implementation (`RazorpayPaymentProvider`) + webhook verification handler will convert `PENDING_PAYMENT` holds into `CONFIRMED` reservations and issue `BookingAccessCredential` records without refactoring the booking engine or schema.
