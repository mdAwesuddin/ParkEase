# Phase 5 – Razorpay Standard Checkout Frontend Integration

## 1. Script Loading (`frontend/src/features/payments/razorpayLoader.ts`)
- Lazily loads `https://checkout.razorpay.com/v1/checkout.js` only when a user initiates payment.
- Uses a singleton in-flight promise so concurrent renders never inject duplicate `<script>` tags.
- Strictly typed `window.Razorpay` constructor and callback contracts.

## 2. Reusable Payment Control (`RazorpayPayButton.tsx`)
Used on `/bookings/:id` (both UPFRONT pending holds and AFTER_PARKING / overtime obligations) and `/payments` (Payment Obligations tab).

### Visual State Machine
| State | UI Representation | Duplicate-Click Protection |
| --- | --- | --- |
| `idle` | Primary CTA `Pay ₹X with Razorpay` | Enabled |
| `creating_order` | Spinner + `Creating Secure Order…` | Disabled |
| `checkout_open` | Spinner + `Complete Payment in Razorpay…` | Disabled |
| `verifying` | Spinner + `Verifying Payment Capture…` | Disabled |
| `captured` | Green badge + `Payment Captured` | Disabled |
| `pending_verification` | Sky alert: `Payment authorized and awaiting capture` | Enabled only if needed |
| `failed` | Red alert + `Retry Payment (₹X)` | Enabled for safe retry |

## 3. Security Rules Enforced in the Browser
- The frontend **never** sends an amount to order creation endpoints; the backend derives the exact INR integer-paise amount from `Booking` or `PaymentObligation`.
- The frontend **never** marks a booking or obligation `PAID` inside Razorpay's `handler()` callback; it posts `{ razorpayOrderId, razorpayPaymentId, razorpaySignature }` to `POST /api/v1/payments/razorpay/verify` and relies solely on the backend's verified response.
- No card numbers, CVV, UPI PINs, or bank credentials are collected or stored by Parqorbit.
