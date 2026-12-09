# Parqorbit Phase 6 – Parking Listing Moderation Improvements

## Overview

Phase 6 extends the existing Phase 3 listing moderation engine (`backend/src/modules/admin/adminListings.service.ts` and `frontend/src/pages/admin/AdminListingDetailPage.tsx`) without creating a duplicate moderation system.

## Enhancements Delivered in Phase 6

1. **Owner Verification & Account Status Enforcement on Approval:**
   - `AdminListingsService.approveListing` now verifies that the listing's owner has both `ownerProfile.verificationStatus === 'APPROVED'` and `user.accountStatus === 'ACTIVE'`.
   - Attempting to approve a listing belonging to an unverified or suspended owner fails cleanly with `409 OWNER_NOT_VERIFIED` or `409 OWNER_SUSPENDED`, ensuring unverified or suspended operators cannot publish bookable inventory.

2. **Request Corrections Workflow (`POST /api/v1/admin/parking-listings/:id/request-corrections`):**
   - Allows an administrator to send a listing back for targeted owner edits with a mandatory `reason` (e.g., unclear entrance coordinates, missing photos, pricing discrepancy).
   - Preserves complete moderation history in `ListingApprovalHistory`, writes an `AdminAuditLog` entry, and notifies the owner via email + Socket.IO.

3. **Listing Reinstatement (`POST /api/v1/admin/parking-listings/:id/reinstate`):**
   - Allows an administrator to reinstate a `SUSPENDED` listing back to `APPROVED` with a mandatory `reason` after verifying the owner is still `APPROVED` and `ACTIVE`.
   - Re-enables `acceptingBookings: true`, logs both `ListingApprovalHistory` and `AdminAuditLog`, and notifies the owner.

4. **Future-Booking Safe Listing Suspension:**
   - When suspending a listing (`POST /api/v1/admin/parking-listings/:id/suspend`), Parqorbit disables new bookings (`acceptingBookings: false`, `status: SUSPENDED`) while **never deleting or silently cancelling** existing confirmed/active customer bookings.
   - The response returns `affectedConfirmedBookingsCount` and an operational warning notice so admins can manage impacted customers explicitly via Bookings, Support, and Phase 5 Refunds.

5. **Enriched Listing Detail Context & Audit Integration:**
   - `/admin/listings/:id` displays the owner's verification status, account status, direct link to `/admin/owners/:ownerId`, parking details (location, map, capacity, pricing, operating hours, amenities, photos), and complete `ListingApprovalHistory`.
   - All moderation actions (`approve`, `reject`, `request-corrections`, `suspend`, `reinstate`) are dual-recorded in `ListingApprovalHistory` (Phase 3) and `AdminAuditLog` (Phase 6).
