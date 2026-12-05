# ParkEase Phase 3 — UI Screen Structure & Role Permissions Matrix

---

## 1. Frontend Screen & Route Architecture

All Phase 1 routes (`/`, `/user/login`, `/owner/login`, `/admin/login`) and Phase 2 routes (`/account`, `/owner/onboarding`, `/admin/portal`) are preserved. Phase 3 adds modular, lazy-loaded discovery, owner listing, and admin moderation screens reusing existing Shadcn/Radix UI primitives and Tailwind tokens.

### 1.1 Customer & Public Discovery Screens
| Route | Access | Purpose & Key Components |
| :--- | :--- | :--- |
| `/` *(Preserved)* | Public | Phase 1 Landing Page. Clicking **Find Parking** can optionally navigate to `/search` carrying destination/location/vehicle query params while preserving the landing preview. |
| `/search` | Public | Split-screen live PostGIS Discovery Explorer: Current Location opt-in button, Destination search bar, Radius selector (`1 km`, `3 km`, `5 km`, `10 km`, `25 km`), Vehicle Type filter, Min/Max Hourly Price filter, Amenity chips, Sort (`Nearest`, `Price: Low–High`, `Price: High–Low`), synchronized `LeafletDiscoveryMap` + `DiscoveryListingCard` grid, loading skeletons, and empty state. Clearly displays *"Owner-configured capacity — live booking launches in Phase 4"*. |
| `/listings/:idOrSlug` | Public | Parking Detail Page: photo gallery lightbox, facility address + **Entrance Pin Map** (distinct driveway coordinate + "Open Directions" link), per-vehicle capacity breakdown (`SEDAN`, `SUV`, `EV`, `MOTORCYCLE`), clearance height, hourly & daily-max pricing table, weekly operating hours table, amenity badges, and transparent *"Reservation checkout coming in Phase 4"* notice. |

### 1.2 Owner Listing Management Screens (`ProtectedRoute: OWNER`)
| Route | Access | Purpose & Key Components |
| :--- | :--- | :--- |
| `/owner/listings` | `OWNER` | Owner Listing Inventory table/cards showing `DRAFT`, `PENDING_REVIEW`, `APPROVED`, `REJECTED` (with admin feedback banner), and `SUSPENDED` listings, plus "Create New Listing" CTA and owner verification status callout. |
| `/owner/listings/new` | `OWNER` | Multi-step Listing Creation Wizard: (1) Basics & Facility Type → (2) Address, Map Pin & Entrance Pin Picker (Leaflet click-to-place) → (3) Vehicle Capacities & Clearance → (4) Amenities & Weekly Operating Hours → (5) Pricing (Hourly & Daily Max) → (6) Photo Uploads (drag/reorder) → Save Draft or Submit for Review. |
| `/owner/listings/:id/edit` | `OWNER` | Edit existing listing, manage gallery images, inspect moderation history (`ListingApproval`), and submit/resubmit for admin review. |

### 1.3 Admin Listing Moderation Screens (`ProtectedRoute: ADMIN`, Unlinked Publicly)
| Route | Access | Purpose & Key Components |
| :--- | :--- | :--- |
| `/admin/listings` | `ADMIN` | Tabbed moderation queue (`Pending Review`, `Approved`, `Rejected`, `Suspended`, `All`) linked from `/admin/portal` (never linked from public navbar/footer). |
| `/admin/listings/:id` | `ADMIN` | Full inspection view: image gallery, facility vs. entrance map pins, capacity/pricing/hours review, owner verification badge, audit history timeline, and Approve / Reject (reason modal) / Suspend (reason modal) / Reinstate actions. |

---

## 2. RTK Query Frontend Integration

Extend the existing Redux store (`frontend/src/app/store.ts`) by injecting endpoints into `authApi` (or adding a dedicated `listingsApi` sharing the same `baseQueryWithReauth`):
- `useSearchListingsQuery` (debounced query params + pagination)
- `useGetPublicListingQuery`
- `useGetOwnerListingsQuery`, `useCreateOwnerListingMutation`, `useUpdateOwnerListingMutation`, `useSubmitOwnerListingMutation`, `useUploadListingImageMutation`, `useDeleteListingImageMutation`, `useReorderListingImagesMutation`
- `useGetAdminListingsQuery`, `useApproveListingMutation`, `useRejectListingMutation`, `useSuspendListingMutation`, `useReinstateListingMutation`

Cache invalidation tags (`OwnerListings`, `PublicListings`, `AdminListings`) keep owner status badges, admin queues, and public search results synchronized automatically.

---

## 3. Complete Role Permissions Matrix

| Action / Resource | Guest (Unauthenticated) | `CUSTOMER` | `OWNER` (`INCOMPLETE` / `PENDING_REVIEW` / `REJECTED`) | `OWNER` (`APPROVED`) | `ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Search & view `APPROVED` listings (`/search`, `/listings/:id`) | Allow | Allow | Allow | Allow | Allow |
| View `DRAFT` / `PENDING_REVIEW` / `REJECTED` / `SUSPENDED` listings publicly | Deny (`404`) | Deny (`404`) | Own only (via `/owner/listings`) | Own only (via `/owner/listings`) | All (via `/admin/listings`) |
| Create & edit own `DRAFT` parking listings + upload images | Deny (`401`) | Deny (`403`) | Allow (draft only) | Allow | Deny unless also `OWNER` |
| Submit listing for admin review (`DRAFT`/`REJECTED` → `PENDING_REVIEW`) | Deny (`401`) | Deny (`403`) | Deny (`403 OWNER_NOT_APPROVED`) | Allow | Deny unless also `OWNER` |
| Edit or delete another owner's listing | Deny (`401`) | Deny (`403`) | Deny (`404`) | Deny (`404`) | Moderate only via `/admin/*` |
| Approve / Reject / Suspend / Reinstate any listing | Deny (`401`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | **Allow** |
| Approve / Reject `OwnerProfile.ownerVerificationStatus` | Deny (`401`) | Deny (`403`) | Deny (`403`) | Deny (`403`) | **Allow** |
| See Admin links in public Navbar / Landing / Footer | Never | Never | Never | Never | Never (direct `/admin/login` only) |
