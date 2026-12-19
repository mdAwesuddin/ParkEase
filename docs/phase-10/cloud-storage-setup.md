# Parqorbit Phase 10 – Cloud Image & Private Document Storage Setup

## Storage Abstraction Architecture
Controlled by `STORAGE_PROVIDER=local|s3` (production startup validation enforces `STORAGE_PROVIDER=s3` with separate buckets):

1. **Public Approved Listing Images (`backend/src/modules/media/media.storage.ts`):**
   - Local dev/test: `LocalDiskStorageProvider` served at `/uploads` (only mounted when `STORAGE_PROVIDER=local`).
   - Staging/Production: `S3MediaStorageProvider` uploads validated JPEG/PNG/WEBP images to `S3_PUBLIC_BUCKET` with `CacheControl: public, max-age=31536000, immutable`, UUID filenames, and path-traversal protection (`assertSafeStorageKey`), returning `S3_PUBLIC_CDN_URL` (CloudFront) URLs.
2. **Private Owner Verification Documents, Support Attachments & Dispute Evidence (`backend/src/modules/media/privateDocument.storage.ts`):**
   - Local dev/test: `LocalPrivateDiskStorageProvider` stored outside `express.static` with `0600` file permissions.
   - Staging/Production: `S3PrivateDocumentStorageProvider` stores magic-byte-verified PDF/JPEG/PNG/WEBP files in `S3_PRIVATE_BUCKET` with `ServerSideEncryption: 'AES256'`, `CacheControl: private, no-store, max-age=0`, and strict S3 Block Public Access.
   - Downloads require prior backend JWT + RBAC + ownership checks before streaming (with `Content-Security-Policy: sandbox; default-src 'none'` on inline previews) or generating short-lived presigned URLs (`S3_SIGNED_URL_TTL_SECONDS`, bounded `30–900s`, default `180s`).

## Bucket Isolation & IAM (`infra/terraform/s3_cloudfront.tf`, `ecs_alb.tf`)
- `S3_PUBLIC_BUCKET` and `S3_PRIVATE_BUCKET` are enforced to be distinct buckets.
- ECS tasks authenticate via least-privilege `ecs_task` IAM role (no static AWS access keys needed in ECS).
- Private bucket enables S3 versioning and 90-day noncurrent version expiration.

## Malware Scanning Note
`DocumentScannerAdapter` provides a clean integration boundary. Currently `NoopDocumentScanner` is active by default, and production startup logs an explicit warning (`server.ts`) recommending attachment of an external ClamAV/ICAP/AWS GuardDuty Malware Protection for S3 scanner for regulated production workloads.

## Non-Destructive Local-to-S3 Migration (`backend/scripts/migrate-local-storage-to-s3.ts`)
```powershell
cd backend
npx tsx scripts/migrate-local-storage-to-s3.ts --dry-run
npx tsx scripts/migrate-local-storage-to-s3.ts
```
The script uploads public and private objects with proper encryption/cache metadata, verifies every object via `HeadObjectCommand` byte-length matching, and **never deletes local files automatically**.
