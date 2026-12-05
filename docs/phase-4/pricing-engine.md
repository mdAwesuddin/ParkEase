# Parqorbit – Server-Side Pricing Engine

Implemented in `backend/src/modules/bookings/pricing.service.ts`.

## 1. Financial Precision

- Default currency is **INR**.
- Every monetary calculation uses **integer minor units (paise)** parsed directly from exact decimal strings (`decimalToPaise`) rather than JavaScript floating-point arithmetic.
- Client-submitted price fields are rejected by strict Zod schemas (`createBookingSchema.strict()`, `checkOutSchema.strict()`).

## 2. Pricing Rules & Snapshot

1. **Rule Selection:** Uses vehicle-specific `ParkingPricing` row if configured for `vehicleType`, otherwise falls back to the listing default (`vehicleType = null`).
2. **Minimum Duration:** `billableDurationMinutes = MAX(requestedDurationMinutes, rule.minDurationMinutes)`.
3. **Rate Strategy Selection:**
   - **Hourly:** Billed in ceiling 30-minute increments (`Math.round((hourlyRatePaise * Math.ceil(mins / 30)) / 2)`).
   - **Daily:** Applied for stays `>= 6h` when `dailyRate` is configured and cheaper than hourly (`fullDays * dailyRatePaise + min(remHourly, dailyRatePaise)`).
   - **Overnight:** Applied when `overnightRate` is configured, the window spans midnight (`6h–16h`), and overnight flat rate is cheaper.
4. **Additional Charges & Split:** Adds configured `additionalChargesPaise`, computes `totalAmountPaise`, and splits `amountPayableNowPaise` / `amountPayableLaterPaise` per the selected payment mode.
5. **Immutable Snapshot:** The full quote and policy rules (`hourlyRatePaise`, `gracePeriodMinutes`, `overtimeMultiplier`) are saved in `bookings.pricing_snapshot_json` so future listing edits never mutate historical bookings.

## 3. Check-Out Grace Period & Overtime

At check-out, `calculateCheckoutCharges`:
- Computes `actualDurationMinutes = ceil((checkedOutAt - checkedInAt) / 60s)`.
- Computes excess minutes past scheduled end / booked duration, subtracts `gracePeriodMinutes`, and bills `overtimeMinutes > 0` in ceiling 30-minute increments using integer basis-point arithmetic (`hourlyRatePaise * overtimeHalfHours * Math.round(overtimeMultiplier * 100) / 200`).
- Persists `overtimeMinutes`, `overtimeAmountPaise`, and `finalAmountPaise` on both `ParkingSession` and `Booking` and updates `PaymentObligation`.
