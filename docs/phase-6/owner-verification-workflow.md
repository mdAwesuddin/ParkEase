# Parqorbit Phase 6 – Owner Verification Workflow

## Verification States

Parqorbit preserves backward compatibility with Phase 2's `OwnerVerificationStatus` enum while adding `INFORMATION_REQUESTED` for iterative document and profile follow-ups:

- `INCOMPLETE` — Owner registered but has not yet submitted complete business details / verification request.
- `PENDING_REVIEW` — Owner submitted profile and required verification documents; awaiting admin review.
- `INFORMATION_REQUESTED` — Admin requested additional clarification or replacement documents; owner sees the exact prompt in `/owner/onboarding` and can update details / re-upload documents and resubmit.
- `APPROVED` — Admin verified owner profile and required documents; owner can publish approved parking listings and operate normally.
- `REJECTED` — Admin rejected the submission with a mandatory reason; owner can inspect the rejection reason, make corrections, and resubmit a new verification version.

> **Important Separation:** Account suspension is NOT stored in `OwnerVerificationStatus`. It is tracked independently via `User.accountStatus` (`ACTIVE` / `SUSPENDED`) and `UserAccountAction`.

## State Transition Diagram

```mermaid
stateDiagram-v2
  [*] --> INCOMPLETE : Owner registers
  INCOMPLETE --> PENDING_REVIEW : Owner submits profile + required docs (v1)
  PENDING_REVIEW --> APPROVED : Admin approves (all required docs verified)
  PENDING_REVIEW --> INFORMATION_REQUESTED : Admin requests info (mandatory message)
  PENDING_REVIEW --> REJECTED : Admin rejects (mandatory reason)
  INFORMATION_REQUESTED --> PENDING_REVIEW : Owner updates profile/docs & resubmits (vN+1)
  REJECTED --> PENDING_REVIEW : Owner corrects issues & resubmits (vN+1)
  APPROVED --> PENDING_REVIEW : Resubmission if re-verification triggered
```

## Versioned Submissions & History

Every owner submission creates an immutable `OwnerVerificationSubmission` row with an incrementing `version` number (`1, 2, ...`), a JSON snapshot of the submitted business profile (`profileSnapshotJson`), and `submittedAt`. Every administrative decision creates an `OwnerVerificationReview` row storing:
- `action` (`SUBMITTED`, `APPROVED`, `REJECTED`, `INFORMATION_REQUESTED`, `RESUBMITTED`)
- `previousStatus` & `newStatus`
- `reviewerUserId`
- `reason` / `requestedInfoMessage`
- `createdAt`

## Configurable Verification Policy

Document requirements are never hardcoded to a single rigid legal checklist. They are controlled via environment configuration (`OWNER_REQUIRED_DOCUMENT_CATEGORIES`, e.g., `IDENTITY_PROOF,BUSINESS_ADDRESS_PROOF`, or empty if optional in a specific deployment).

When an Admin attempts to approve an owner (`POST /api/v1/admin/owners/:ownerId/approve`):
1. The backend validates required business profile fields (`businessName`, `businessType`, `businessPhone`, `city`, `state`, `country`).
2. For each category configured in `OWNER_REQUIRED_DOCUMENT_CATEGORIES`, the backend verifies that at least one active (non-replaced) document in that category exists and is `APPROVED` (or can be reviewed first).
3. If incomplete, the API rejects approval with a clear `400` / `409` validation error instead of silently approving.

## Business Rules Enforced
- Owners can **never** set or mutate `verificationStatus` directly via `PUT /api/v1/owners/profile`.
- Document uploads never auto-approve an owner.
- Owners cannot acquire `ADMIN` privileges via registration or onboarding.
- Multi-role users (`CUSTOMER` + `OWNER`) retain both roles seamlessly.
- `POST /api/v1/admin/parking-listings/:id/approve` enforces that the listing's owner has `verificationStatus === 'APPROVED'` and `accountStatus === 'ACTIVE'`.
