# Phase 5 – Payment Signature Verification

## 1. Checkout Callback Signature Verification
Implemented in `computeRazorpayCheckoutSignature` and `RazorpayPaymentGatewayProvider.verifyCheckoutSignature` (`backend/src/modules/bookings/payment.provider.ts`):

1. Construct canonical payload:
   ```text
   razorpay_order_id + "|" + razorpay_payment_id
   ```
2. Compute HMAC-SHA256 hex digest using `RAZORPAY_KEY_SECRET`.
3. Compare against `razorpaySignature` using `crypto.timingSafeEqual` (`timingSafeHexCompare`).

## 2. Defense-in-Depth Checks in `PaymentService.verifyCheckoutPayment`
Signature validity alone is never treated as proof of capture. The backend additionally enforces:
1. **Order Binding:** `razorpayOrderId` must match an existing `PaymentRecord`.
2. **Customer Ownership:** `paymentRecord.booking.customerId === req.auth.userId`.
3. **Booking / Record Match:** Optional `bookingId` and `paymentRecordId` must match the stored record.
4. **Cross-Booking Replay Prevention:** `razorpayPaymentId` must not already be attached to a different `PaymentRecord` (`@unique` DB constraint + explicit pre-check).
5. **Independent Provider Lookup:** Backend calls `GET /v1/payments/:razorpayPaymentId` directly against Razorpay.
6. **Amount & Currency Verification:** Authoritative `remote.amount === paymentRecord.amountPaise` and `remote.currency === 'INR'`.
7. **Capture Gate:** Bookings confirm **only** when `remote.status === 'captured'` (`remote.captured === true`). An `authorized` payment never confirms a booking.
8. **Secret Hygiene:** Signatures and secrets are never logged or returned in API errors.
