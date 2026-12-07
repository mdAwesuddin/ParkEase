# Phase 5 – Razorpay Integration Guide

## 1. Official API Contracts Used
`RazorpayPaymentGatewayProvider` (`backend/src/modules/bookings/payment.provider.ts`) integrates directly against official Razorpay REST APIs over HTTPS with HTTP Basic Auth (`RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET`):

| Operation | Razorpay Endpoint | Notes |
| --- | --- | --- |
| Create Order | `POST /v1/orders` | Integer paise INR, `receipt` (≤40 chars), non-PII `notes`, `payment_capture` flag |
| Fetch Order | `GET /v1/orders/:id` | Authoritative order lookup |
| Fetch Order Payments | `GET /v1/orders/:id/payments` | Used by `order.paid` webhook and reconciliation |
| Fetch Payment | `GET /v1/payments/:id` | Authoritative status/amount/currency/method/fee/tax lookup |
| Capture Payment | `POST /v1/payments/:id/capture` | Used when auto-capture is enabled on an `authorized` payment |
| Create Refund | `POST /v1/payments/:id/refund` | Passes `X-Refund-Idempotency` header |
| Fetch Refund | `GET /v1/payments/:id/refunds/:refundId` | Used by reconciliation |
| Route Linked Account | `POST /v2/accounts`, `GET /v2/accounts/:id` | Guarded by `RAZORPAY_ROUTE_ENABLED=true` |
| Route Transfers | `POST /v1/payments/:id/transfers`, `GET /v1/transfers/:id` | Guarded by `RAZORPAY_ROUTE_ENABLED=true` |
| Route Transfer Reversal | `POST /v1/transfers/:id/reversals` | Executed before/alongside refunds when a transfer exists |

## 2. Payments-Disabled Safe Development Mode
When `PAYMENTS_ENABLED=false` (default in `.env.example`), the application starts safely without Razorpay credentials:
- `GET /api/v1/payments/config` reports `paymentsEnabled: false` and `keyId: null`.
- Order creation, verification, and reconciliation APIs fail cleanly with `503 PAYMENTS_DISABLED`.
- Frontend payment controls display a clear configuration banner rather than broken checkout popups.
- All Phase 1–4 workflows remain fully operational.

## 3. Zero Secret Exposure
- `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are strictly backend-only environment variables.
- No Razorpay secrets are stored in frontend environment variables, browser storage, API responses, or logs.
- Only the public `RAZORPAY_KEY_ID` is returned to the frontend when `PAYMENTS_ENABLED=true` to initialize Standard Checkout.
