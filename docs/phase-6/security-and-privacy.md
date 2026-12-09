# Parqorbit Phase 6 – Security & Privacy Architecture

## Authorization & Access Boundaries

| Resource / Action | Public | `CUSTOMER` | `OWNER` | `ADMIN` |
| --- | --- | --- | --- | --- |
| `/admin/*` UI & `/api/v1/admin/*` APIs | Denied (hidden login) | `403 FORBIDDEN` | `403 FORBIDDEN` | Allowed (live `ACTIVE` check) |
| Owner verification documents (`download`) | Denied (not static) | `403 FORBIDDEN` | Own docs only | Allowed |
| Owner verification status mutation | Denied | Denied | Cannot self-approve | Approve / Reject / Request Info |
| Support ticket & attachment access | Denied | Own tickets only | Own tickets only | All tickets |
| Support/Dispute `isInternalNote` messages | Never exposed | Never exposed | Never exposed | Visible & writable |
| Booking review creation | Denied | Own `COMPLETED` booking only (non-owner) | Cannot review own listing | Read/Moderate |
| Owner review response | Denied | Denied | Own listing reviews only | Moderate only |
| Abuse reporter identity | Hidden | Hidden from reported party | Hidden from reported party | Visible for review |
| Dispute refund execution | Denied | Denied | Denied | Via Phase 5 `RefundService` only |

## Private Document & Attachment Security

1. **Zero Public Exposure:** All verification documents, support attachments, and dispute evidence reside in `PRIVATE_UPLOAD_DIR` outside the public `/uploads` static mount.
2. **Binary Signature Verification:** Magic-byte checks reject disguised files even if HTTP `Content-Type` and file extensions claim `application/pdf` or `image/png`.
3. **Path Traversal Prevention:** Storage keys are validated against `..`, null bytes, leading slashes, and resolved directory escape (`path.resolve(rootDir, key)` must stay strictly inside `rootDir`).
4. **Hardened Download Headers:** Private downloads set `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store, max-age=0`, and safe `Content-Disposition`.
5. **Virus Scanning Transparency:** `NoopDocumentScanner` provides a clean `DocumentScanner` hook; active antivirus scanning is explicitly deferred to Production Readiness and is not misrepresented as active.

## Privacy & Data Minimization

- **Audit Log Redaction:** `AdminAuditService` recursively masks secrets, tokens, passwords, and identity document numbers before inserting into `admin_audit_logs`.
- **Reporter Anonymity:** Marketplace reports never leak the reporter's email or user ID in public or reported-user responses.
- **Account Suspension Safety:** Suspending a user revokes active refresh tokens and immediately blocks API access via live DB check in `authorize.ts` (`403 ACCOUNT_INACTIVE`) while preserving all historical transactions, bookings, and audit trails (no destructive deletes).
- **Rate Limiting:** Dedicated express-rate-limit middlewares guard `POST /api/v1/reports` (`createReportRateLimiter`) and support/dispute/upload endpoints (`createSupportRateLimiter`).
