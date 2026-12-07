# Phase 5 – End-to-End Payment Workflows

## 1. UPFRONT Policy Workflow
1. Customer selects an approved listing, vehicle type, and time window.
2. Backend calculates authoritative INR price in integer paise and creates a `Booking` (`PENDING_PAYMENT`) + `ReservationHold` (`ACTIVE`, TTL `BOOKING_HOLD_TTL_MINUTES`).
3. Customer clicks Pay → frontend calls `POST /api/v1/bookings/:bookingId/payment/razorpay/order`.
4. Backend locks the booking row (`FOR UPDATE`), validates ownership and unexpired hold, reuses an existing active order if present, or creates a new Razorpay Order (`POST /v1/orders`) and stores a `PaymentRecord` (`CREATED`).
5. Frontend opens Razorpay Standard Checkout with `{ key, order_id, amount, currency }`.
6. Upon Checkout callback, frontend sends `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }` to `POST /api/v1/payments/razorpay/verify`.
7. Backend verifies the HMAC-SHA256 signature AND independently calls `GET /v1/payments/:id`.
8. **Only after authoritative `captured` status is verified:**
   - `PaymentRecord` becomes `CAPTURED` / `PAID`.
   - `ReservationHold` becomes `CONVERTED`.
   - `Booking` becomes `CONFIRMED` / `PAID`.
   - Single-use QR access credential (`BookingAccessCredential`) is generated.
   - `OwnerEarningsLedger` entry is recorded.
   - Post-commit Socket.IO events (`payment.captured`, `booking.confirmed`, `owner.earnings.updated`) and Parqorbit emails are dispatched.

### Expired Hold Capture Protection
If Razorpay captures a payment *after* `holdExpiresAt` has elapsed:
1. Inside the capture transaction, `AvailabilityService.lockAndVerifyCapacityInTx` revalidates real capacity without overbooking.
2. If capacity is still available, the booking is confirmed and QR issued.
3. If capacity was already taken by another driver, the booking is **never** overbooked: `PaymentRecord` is flagged `REQUIRES_REVIEW`, a `PaymentReconciliationRecord` (`UNFULFILLABLE_EXPIRED_HOLD`) is created, an automatic full refund is initiated via `RefundService`, and both customer and admin are alerted.

## 2. AFTER_PARKING Policy Workflow
1. Customer creates a confirmed booking (`CONFIRMED`, `PAYMENT_DUE`), checks in, and checks out.
2. Backend calculates final charges (including grace period & overtime) and updates `PaymentObligation`.
3. Customer clicks **Pay Now** on `/bookings/:id` or `/payments` → `POST /api/v1/payment-obligations/:id/razorpay/order`.
4. Backend row-locks `payment_obligations` (`FOR UPDATE`), validates non-cancelled booking and remaining `dueAmountPaise > 0`, and creates a Razorpay Order for the exact remaining balance.
5. After Checkout and verified capture, `PaymentObligation.paidAmountPaise` is incremented, `dueAmountPaise` becomes `0` (`PAID`), `OwnerEarningsLedger` is recorded, and receipts are sent.
6. Duplicate collection attempts are blocked with `409 OBLIGATION_ALREADY_PAID`.

## 3. BOTH Policy Workflow (Including Overtime & Overpayment)
- Customer's chosen `selectedPaymentMode` (`UPFRONT` or `AFTER_PARKING`) is persisted at booking creation.
- **Upfront + Overtime:** If a customer paid ₹160 upfront and incurs ₹60 overtime at check-out (final ₹220), `PaymentObligation` tracks `paidAmountPaise = 16000`, `finalAmountPaise = 22000`, `dueAmountPaise = 6000`, `status = PARTIALLY_PAID`. The customer settles the ₹60 balance via `POST /api/v1/payment-obligations/:id/razorpay/order` (`purpose = OVERTIME_BALANCE`).
- **Overpayment Adjustment:** If final charges at checkout are lower than the collected upfront amount, `BookingService.checkOutBooking` initiates a partial refund (`OVERPAYMENT_ADJUSTMENT`) for the exact difference without silently mutating the captured record.
