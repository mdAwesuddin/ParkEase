# Parqorbit Phase 6 – Owner Document Management

## Overview

Owners submit verification documents through `/owner/onboarding` (backed by `POST /api/v1/owners/verification/documents`), and administrators inspect, preview/download, approve, reject, or request replacement for each document individually in `/admin/owners/:ownerId` and `/admin/owners/:ownerId/verification`.

## Configurable Document Categories

The `DocumentCategory` enum supports flexible business verification needs without mandating every category for every business type:
- `BUSINESS_REGISTRATION`
- `BUSINESS_LICENSE`
- `BUSINESS_ADDRESS_PROOF`
- `IDENTITY_PROOF`
- `TAX_REGISTRATION`
- `OTHER`

## Private Storage Architecture

Implemented in `backend/src/modules/media/privateDocument.storage.ts`:

- **Abstraction:** `PrivateDocumentStorageProvider` interface (`savePrivateDocument`, `readPrivateDocument`, `deletePrivateDocument`) implemented by `LocalPrivateDiskStorageProvider` for local development. Designed so cloud object storage (S3 / GCS / Azure Blob with signed URLs) can be plugged in during Production Readiness without touching service logic.
- **Not Publicly Served:** Files are stored under `PRIVATE_UPLOAD_DIR` (default `./private-uploads`), which is **never** mounted on `express.static`. Direct URL guessing is impossible.
- **Magic-Byte Validation:** Every uploaded buffer is inspected against binary file signatures before writing to disk:
  - PDF (`%PDF-`)
  - JPEG (`FF D8 FF`)
  - PNG (`89 50 4E 47 0D 0A 1A 0A`)
  - WEBP (`RIFF....WEBP`)
  - Client-provided MIME types and file extensions are cross-checked; spoofed files (e.g., an executable or script renamed to `.pdf`) are rejected with `400 INVALID_DOCUMENT_TYPE`.
- **Size Limits:** Enforced both in Multer memory upload and inside the storage provider via `MAX_PRIVATE_DOCUMENT_BYTES` (default `10 MB`).
- **Safe Filenames & Path Traversal Protection:** Original filenames are sanitized (`sanitizeDocumentFileName`) for metadata display only; stored files receive cryptographically random UUID names under scoped subdirectories (`owner-verification/<ownerId>/<uuid>.<ext>`), and every disk read validates resolved path containment within `rootDir`.
- **SHA-256 Checksum:** Stored on `OwnerVerificationDocument.checksumSha256` for integrity tracking.

## Antivirus / Malware Scanning Hook (Deferred)

`privateDocument.storage.ts` defines a `DocumentScanner` interface with a default `NoopDocumentScanner` that returns `{ status: 'SKIPPED_DEFERRED', detail: 'Antivirus scanning integration deferred to Production Readiness phase.' }`.

> **Transparency Notice:** Active malware/virus scanning (e.g., ClamAV or cloud DLP) is **not** running in this development phase. The integration point is wired cleanly into `savePrivateDocument` so a real scanner can be injected without modifying callers.

## Document Review & Replacement Lifecycle

1. Owner uploads a document (`status: SUBMITTED`).
2. Admin reviews via authorized streaming endpoint `GET /api/v1/admin/owners/documents/:documentId/download` (`?preview=true` sets `Content-Disposition: inline` with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`).
3. Admin acts via `POST /api/v1/admin/owners/documents/:documentId/review`:
   - `APPROVED`
   - `REJECTED` (mandatory reason)
   - `REPLACEMENT_REQUESTED` (mandatory reason)
4. Owner can view status & rejection notes in `/owner/onboarding` and replace a rejected/replacement-requested document (`POST /api/v1/owners/verification/documents` with `replacesDocumentId`), which preserves the historical document record (`replacedByDocumentId`) while marking the new upload active.
5. Owners may only download their own documents (`GET /api/v1/owners/verification/documents/:documentId/download`); cross-owner and customer attempts receive `403 FORBIDDEN`.
