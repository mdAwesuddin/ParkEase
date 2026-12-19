# Parqorbit Phase 10 – Privacy, Compliance & Operational Policies Checklist

> **Legal Disclaimer:** This checklist summarizes technical controls implemented in Phases 1–10 and identifies policy/legal reviews required before public launch. **Parqorbit makes no claim of legal compliance or regulatory certification until qualified legal counsel and the business owner review and approve all external policies.**

## Inventory of Personal & Operational Data Collected
| Data Category | Storage Location | Controls Implemented |
| --- | --- | --- |
| User Email & Roles | PostgreSQL (`users`, `user_roles`) | Normalized email; passwordless OTP (hashed via HMAC-SHA256) |
| Customer Profile & Vehicle Plates | PostgreSQL (`customer_profiles`, `bookings`) | Scoped to owner of booking + listing operator + authorized Admin |
| Owner Business Profile & KYC Docs | PostgreSQL + Private S3 (`S3_PRIVATE_BUCKET`) | AES-256 encrypted, Block Public Access, RBAC-checked download + audit log |
| Payment & Refund Metadata | PostgreSQL (`payment_records`, `payment_audit_logs`) | No card numbers/CVVs stored (delegated to Razorpay Checkout); webhook payloads audited |
| Location Coordinates | Browser Geolocation (opt-in click only) | Never tracked silently in background; used solely to query nearby listings |
| Support Tickets & Disputes | PostgreSQL + Private S3 | Internal Admin notes hidden from customers/owners; ownership checks enforced |
| AI Assistant Conversations & Preferences | PostgreSQL (`ai_conversations`, `customer_ai_preferences`) | Opt-out personalization toggle, clear preferences, automated 30-day retention purge, zero PII sent to AI providers unless authorized |
| Communication Preferences | PostgreSQL (`marketingEmailsEnabled`, `promotionalAlertsEnabled`) | Explicit opt-out checked before promotional campaign notifications |

## Required Legal & Policy Review Checklist (India & Applicable Jurisdictions)
Engage qualified legal counsel to draft, review, and publish:
- [ ] **Digital Personal Data Protection Act, 2023 (DPDP Act – India):** Consent notices, Data Principal rights (access, correction, erasure, grievance redressal officer contact), data fiduciary obligations, and breach notification workflow.
- [ ] **Privacy Policy:** Disclose data collected, Razorpay payment processing, OpenStreetMap/Nominatim geocoding, optional AI provider processing (Gemini/OpenAI), retention periods, and cookie usage.
- [ ] **Terms & Conditions:** Platform marketplace role vs. parking facility operators, user obligations, vehicle liability disclaimers, and governing jurisdiction.
- [ ] **Refund & Cancellation Policy:** Align legal terms with configured listing `freeCancellationMinutes`, upfront hold expiry, overtime billing, and dispute resolution windows.
- [ ] **Parking Owner Agreement:** Verification terms, listing accuracy responsibilities, commission structure, settlement schedule, GST/tax invoicing responsibilities, and suspension/termination clauses.
- [ ] **Data Retention & Account Deletion Procedure:** Define formal timelines for purging/anonymizing personal data upon account deletion while retaining statutory financial/tax ledgers required under Indian law.
- [ ] **Security Incident & Data Breach Notification SOP:** Align `docs/phase-10/incident-response.md` with CERT-In (6-hour reporting guidelines where applicable) and DPDP Board timelines.
