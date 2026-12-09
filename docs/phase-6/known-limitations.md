# Parqorbit Phase 6 – Known Limitations & Deferred Scope

In alignment with strict engineering transparency, the following items are **not** implemented in Phase 6 and remain explicitly deferred to future phases:

1. **Production Readiness & Cloud Infrastructure (Deferred to Production Readiness Phase):**
   - Parqorbit is **not** claiming production readiness at the end of Phase 6.
   - Cloud deployment pipelines, CI/CD, managed PostgreSQL backups, SSL/TLS termination, CDN/WAF, centralized logging/APM, and Redis-backed distributed rate limiting / Socket.IO horizontal adapters are deferred.

2. **Private Cloud Object Storage (Deferred to Production Readiness Phase):**
   - Private verification documents, support attachments, and dispute evidence currently use `LocalPrivateDiskStorageProvider` on local disk (`PRIVATE_UPLOAD_DIR`).
   - The `PrivateDocumentStorageProvider` abstraction is ready for a drop-in S3/GCS private bucket adapter with short-lived signed URLs in Production Readiness.

3. **Active Antivirus / Malware Scanning (Deferred to Production Readiness Phase):**
   - `privateDocument.storage.ts` includes a `DocumentScanner` interface with a default `NoopDocumentScanner` that records `SKIPPED_DEFERRED`.
   - Active scanning (e.g., ClamAV daemon or cloud DLP scanning) is **not** active in local development.

4. **Razorpay Live/Test Merchant Credentials:**
   - As documented in Phase 5, real Razorpay Checkout / Refund API calls in Test or Live mode require valid merchant `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` with `PAYMENTS_ENABLED=true`. Automated dispute-refund integration tests verify the real Phase 5 `RefundService` pipeline using `FakeRazorpayProvider`.

5. **Out-of-Scope Capabilities (Intentionally Not Built):**
   - No machine-learning fraud detection model (Phase 6 uses deterministic, configurable, advisory rules only).
   - No AI chatbot, automated ticket responder, or dynamic AI pricing.
   - No React Native mobile application.
   - No automated account suspension from abuse reports or risk flags (all enforcement actions require human Admin review and written justification).
