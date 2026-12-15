# AI-Assisted Parking Listing Creation

## Integration

Embedded in Step 1 (**Basics**) of `frontend/src/pages/owner/OwnerListingWizardPage.tsx` via `ListingAIWriter` (`frontend/src/features/ai/components/ListingAIWriter.tsx`), backed by:
- `POST /api/v1/ai/listings/generate-description` (`Role.OWNER`)
- `POST /api/v1/ai/listings/improve-description` (`Role.OWNER`)

Implemented in `backend/src/modules/ai/ai.listing-writer.service.ts` (`AIListingWriterService`).

## Capabilities

- Generates title suggestions, structured descriptions, bullet highlights, and concise summaries from the owner's actual wizard inputs (category, city/address/landmark, capacities, selected amenity codes, operating hours summary, hourly/daily pricing, payment policy, rules, entrance instructions).
- Rewrites unclear or rough owner draft descriptions (`improve-description`) in `PROFESSIONAL`, `FRIENDLY`, or `CONCISE` tone.

## Hallucination & Publishing Safeguards

- **Claim Verification (`AIGuardrailService.verifyListingCopyClaims`):** Every generated draft is post-checked against the owner's actual structured inputs. If the model invents unconfigured amenities (CCTV, EV charging, Valet, Security Guard, Wheelchair Access, Covered bays), unverified certifications (ISO / police-certified / 100% theft-proof), or invented bay capacity counts, the AI output is automatically rejected and replaced with a strictly factual deterministic draft.
- **Full Owner Control:** Generated text is applied into editable form fields only when the owner clicks a title suggestion or **Use Description**.
- **No Auto-Publishing:** The writing assistant never persists or publishes a listing; existing draft save, photo validation, and Admin moderation (`PENDING_REVIEW` -> `APPROVED`) remain untouched.
