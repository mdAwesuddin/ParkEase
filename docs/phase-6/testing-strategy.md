# Parqorbit Phase 6 – Testing Strategy & Verification Coverage

## Test Pyramid

### 1. Backend Unit Tests (`backend/tests/unit/`)
- **`private-doc-and-audit.test.ts` (Phase 6):**
  - Magic-byte detection for PDF, PNG, JPEG, WEBP and rejection of spoofed executable/text payloads.
  - Size-limit enforcement (`MAX_PRIVATE_DOCUMENT_BYTES`), safe filename sanitization, and path traversal blocking.
  - `NoopDocumentScanner` deferred status behavior.
  - `redactAuditValue` deep redaction of secrets, tokens, passwords, and sensitive tax/ID keys.
- **Preserved Phase 2–5 Unit Suites:** `auth.unit.test.ts`, `media-and-geocoding.test.ts`, `pricing-and-qr.test.ts`, `razorpay-crypto-and-commission.test.ts`, `requestLogger.test.ts`.

### 2. Backend Integration Tests Against Real PostgreSQL (`backend/tests/integration/`)
- **`trustops.owners-customers-moderation.test.ts` (Phase 6):**
  - End-to-end owner verification lifecycle: profile onboarding -> private PDF upload -> magic-byte spoofing rejection -> cross-user download `403` -> self-approval block -> admin request info -> owner resubmission -> admin document approval -> owner approval -> listing moderation (owner verification guard, request corrections, suspend preserving bookings, reinstate) -> append-only `AdminAuditLog` verification.
  - Owner and customer account suspension & reactivation: blocks suspended owner listing actions (`403 ACCOUNT_INACTIVE`), preserves bookings/history, updates `UserAccountAction`, and restores access on reactivation.
- **`trustops.reviews-reports-support-disputes.test.ts` (Phase 6):**
  - Completed-booking review eligibility (blocks non-completed, non-owner, self-review, duplicate), live listing `ratingSummary` calculation, single owner response + cross-owner isolation, admin review moderation (`HIDDEN` recalculating rating summary to `0`), unified marketplace reporting with duplicate throttling, and advisory `OperationalRiskFlag` generation without auto-ban.
  - Support ticket ownership isolation, private attachment download protection (`403` for intruders), strict isolation of admin `isInternalNote` messages from customer views, booking dispute creation + private evidence, and admin dispute resolution invoking real Phase 5 `RefundService` (verified against `FakeRazorpayProvider`) + consolidated `GET /api/v1/admin/overview`.
- **Preserved Phase 2–5 Integration Suites:** OTP auth, JWT/refresh/CSRF, multi-role auth, RBAC, PostGIS spatial discovery, owner listings, admin moderation, real PostgreSQL concurrent booking protection, QR/sessions/Socket.IO, Razorpay checkout/webhooks/refunds/earnings/reconciliation.

### 3. Frontend Component & Portal Tests (`frontend/src/`)
- **`src/features/trustOps/__tests__/TrustOpsPortals.test.tsx` (Phase 6):**
  - Verification badges, account status badges, `RatingSummary`, `ReviewCard` with owner response, `VerificationHistoryTimeline`.
  - `AdminOwnersPage` directory and `SupportPortalPage` rendering with mocked RTK Query responses.
- **Preserved Phase 1–5 Frontend Suites:** `AuthShell`, `OtpCodeInput`, `ProtectedRoute`, `authSlice`, `OwnerListingWizardPage`, `ParkingDiscoveryAndDetail`, `AdminModerationPages`, `BookingWorkflow`, `PaymentPortals`.

### 4. Static Verification & Live Browser QA
- Backend `tsc --noEmit`, `oxlint`, `vitest run`, `npm run build`.
- Frontend `tsc -p tsconfig.app.json --noEmit`, `oxlint`, `vitest run --run`, `vite build`.
- Live end-to-end browser verification against running Vite (`:5173`), Express (`:4000`), PostgreSQL (`:5432`), and Mailpit (`:8025`) covering desktop & mobile (`390×844`) responsive layouts.
