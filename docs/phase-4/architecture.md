# Parqorbit – Phase 4 System Architecture

**Brand:** Parqorbit (rebranded from ParkEase in Phase 4; internal DB/migration/cookie/repo identifiers preserved)
**Scope:** Booking Engine, Real-Time Availability & Concurrency Control, Server-Side Pricing, Owner Payment Policies, Reservation Holds, Secure QR Access, Parking Sessions, Email Notifications & Authenticated Socket.IO Realtime Updates.

---

## 1. End-to-End Architecture

```mermaid
flowchart LR
  subgraph FE["React + TypeScript + Vite Frontend (Parqorbit)"]
    Detail["ParkingDetailPage\n+ BookingWidget"]
    CustPortal["Customer Portal\n/bookings, /bookings/:id\nQR Display, Cancel, Reschedule"]
    OwnerPortal["Owner Operations\n/owner/bookings, /:id\nQR Scanner + Manual Verify\nCheck-In / Check-Out / Sessions"]
    AdminPortal["Admin Oversight\n/admin/bookings, /:id\n(Not publicly linked)"]
    RTKQ["RTK Query (bookingApi)\n+ BookingRealtimeBridge"]
  end

  subgraph BE["Node.js + Express + Socket.IO Backend"]
    BookingAPI["/api/v1/bookings\n/api/v1/parking/:id/{availability,quote}\n/api/v1/owners/{bookings,parking-sessions}\n/api/v1/admin/bookings"]
    Avail["AvailabilityService\nPostgreSQL FOR UPDATE Lock"]
    Pricing["BookingPricingService\nInteger Paise Engine"]
    Pay["PaymentGatewayProvider\n(DeferredPhase5PaymentProvider)"]
    QR["QrCredentialService\nCSPRNG + HMAC-SHA256 + AES-256-GCM"]
    Sweeper["Hold Expiration Sweeper\n(expireStaleHolds)"]
    Mail["EmailService\nParqorbit Templates (Nodemailer/Mailpit)"]
    Socket["RealtimeService\nAuthenticated Socket.IO"]
  end

  subgraph DB["PostgreSQL 16 + PostGIS 3.7"]
    PG["bookings, reservation_holds,\nbooking_access_credentials,\nparking_sessions, payment_records,\npayment_obligations,\nbooking_status_history,\nbooking_idempotency_records"]
  end

  Detail --> RTKQ
  CustPortal --> RTKQ
  OwnerPortal --> RTKQ
  AdminPortal --> RTKQ
  RTKQ --> BookingAPI
  Socket -.authenticated events.-> RTKQ

  BookingAPI --> Avail
  BookingAPI --> Pricing
  BookingAPI --> Pay
  BookingAPI --> QR
  BookingAPI --> Mail
  BookingAPI --> Socket
  Sweeper --> PG
  Sweeper --> Mail
  Sweeper --> Socket
  Avail --> PG
```

---

## 2. Core Architectural Principles

1. **Server-Authoritative Availability & Pricing:** Frontend quotes are advisory only; `POST /api/v1/bookings` re-locks capacity inside PostgreSQL and recalculates every paise value from the database before committing.
2. **Strict Separation of Booking & Payment State:** `BookingStatus` (`PENDING_PAYMENT`, `CONFIRMED`, `ACTIVE`, `COMPLETED`, `CANCELLED`, `EXPIRED`, `NO_SHOW`) and `PaymentStatus` (`NOT_REQUIRED`, `PENDING`, `PAID`, `FAILED`, `REFUND_PENDING`, `REFUNDED`, `PAYMENT_DUE`, `PARTIALLY_PAID`) evolve independently.
3. **Zero Fake Payment Simulation:** Upfront bookings create `PENDING_PAYMENT` reservations + `ReservationHold` records via `DeferredPhase5PaymentProvider` and never fabricate `PAID` states.
4. **Defense-in-Depth Concurrency & Idempotency:** Row-level `SELECT ... FOR UPDATE` on `parking_capacities(listing_id, vehicle_type)` serializes overlapping bookings for the same vehicle category while keeping other listings and vehicle categories concurrent.
5. **Non-Fatal Notifications & Graceful Realtime Degradation:** Email failures never roll back committed booking transactions, and the entire application works seamlessly even if WebSockets are unavailable.
