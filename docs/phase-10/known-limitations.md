# Parqorbit Phase 10 – Known Limitations & Remaining Launch Blockers

This document distinguishes honestly between what is implemented and verified locally versus what remains blocked on external accounts, merchant approvals, or post-launch upgrades.

## 1. External Launch Blockers (Require User / Business Authorization)
1. **Cloud Infrastructure Not Yet Provisioned:** AWS Terraform definitions (`infra/terraform/`) and CI/CD workflows (`.github/workflows/`) are prepared and ready, but **no AWS resources have been provisioned** because cloud credentials and budget authorization are not present locally.
2. **Custom Domain & TLS Certificates Pending:** No custom production or staging domain has been purchased or delegated. Placeholder domains appear in `.env.*.example`, `infra/terraform/environments/*.tfvars`, and static `frontend/public/sitemap.xml`.
3. **Live Razorpay Merchant Verification Pending:** All payment, refund, webhook, and subscription flows are verified via automated integration tests with mocked/stubbed gateway providers. Real **Stage A (Test Mode)** and **Stage B (Live Mode)** verification against Razorpay's live API and HTTPS webhooks has **not** been executed.
4. **Razorpay Route Approval Pending:** `RAZORPAY_ROUTE_ENABLED` remains `false` by default until Razorpay grants explicit Route merchant approval.
5. **Production Transactional Email Provider Pending:** AWS SES (or Postmark/SendGrid) SMTP credentials, domain verification, SPF, DKIM, DMARC, and SES production access approval are required before switching off local Mailpit.
6. **Legal & Compliance Counsel Review Pending:** Privacy Policy, Terms & Conditions, Refund/Cancellation Policy, Owner Agreement, and DPDP Act (India) notices require review and sign-off by qualified legal professionals before public launch.

## 2. Technical Limitations & Planned Post-Launch Hardening
1. **Malware Scanning on Uploaded Private Documents:** `DocumentScannerAdapter` currently uses `NoopDocumentScanner` (with an explicit production startup warning in `backend/src/server.ts`). Before accepting high-volume KYC uploads in production, integrate ClamAV/ICAP or AWS GuardDuty Malware Protection for S3.
2. **Backend Transitive/Major-Version `npm audit` Advisories:** Frontend production dependencies have **0 vulnerabilities**. Backend production dependencies currently report 6 high advisories requiring major breaking upgrades (`nodemailer@6 -> 10`, `zod@3 -> 4`, and `@prisma/config` CLI chain). Schedule a dedicated dependency-upgrade PR with full regression testing before production release.
3. **Dedicated Background Worker Service Split:** `DistributedJobRunner` safely prevents duplicate job runs across ECS API replicas via Redis locks, and `WORKERS_ENABLED=false` allows disabling jobs on API tasks if moved to a dedicated ECS worker service or AWS EventBridge + SQS queue at higher scale.
4. **External Geocoding Rate Limits:** Default geocoding uses public OpenStreetMap Nominatim (`NOMINATIM_BASE_URL`), which enforces strict fair-use rate limits. For high production search traffic, switch to a self-hosted Nominatim/Pelias instance or commercial geocoder behind the existing `GeocodingProvider` interface.
5. **Deferred Roadmap Phases:** Phase 9 (Smart Infrastructure & IoT — physical sensors, ANPR, gate controllers) and Phase 11 (React Native Android/iOS apps) are explicitly out of scope for Phase 10.
