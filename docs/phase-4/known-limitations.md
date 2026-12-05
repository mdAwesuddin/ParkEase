# Parqorbit – Phase 4 Known Limitations & Deferred Scope

## Intentionally Out of Scope (Deferred to Phase 5+)

1. **Online Payment Gateway Collection (Razorpay):** `UPFRONT` bookings create `PENDING_PAYMENT` reservations with active `ReservationHold` records via `DeferredPhase5PaymentProvider`. No fake `PAID` confirmation or simulated Razorpay webhook is included.
2. **Automated Refunds & Owner Payouts/Settlements:** Payment obligations and final check-out balances are tracked cleanly in `payment_obligations`, ready for Phase 5 settlement and refund gateway workflows.
3. **Upcoming Booking Reminder Cron Scheduler:** The `CUSTOMER_UPCOMING_REMINDER` Parqorbit email template and dispatch method are implemented and ready to be triggered by a dedicated Phase 5 scheduler worker.
4. **No-Show Automation:** `BookingStatus.NO_SHOW` is modeled in the database and admin filters; automated no-show sweeps after `endTime` are deferred to Phase 5 operations automation.
5. **AI Features & Native Mobile App:** Out of scope for Phase 4.

## Preserved Internal Identifiers

Per rebranding guardrails, database names (`parkease_dev`, `parkease_test`), cookie names (`parkease_rt`, `parkease_csrf`), historical migration folder names, and git remote URLs were intentionally preserved to avoid breaking existing environments and deployments.
