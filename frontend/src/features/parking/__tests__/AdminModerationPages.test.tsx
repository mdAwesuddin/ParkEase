import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer from '@/features/auth/authSlice'
import listingsReducer from '@/features/listings/listingsSlice'
import searchReducer from '@/features/search/searchSlice'
import { AdminListingDetailPage } from '@/pages/admin/AdminListingDetailPage'
import { AdminListingsPage } from '@/pages/admin/AdminListingsPage'

const MOCK_ADMIN_LISTING = {
  id: '22222222-2222-2222-2222-222222222222',
  ownerId: 'owner-2',
  title: 'Bell Street Pier Parking',
  slug: 'bell-street-pier-9a8b',
  description: 'Multi-level waterfront parking deck.',
  category: 'MULTI_LEVEL',
  addressLine1: '2323 Elliott Ave',
  addressLine2: null,
  landmark: 'Pier 66',
  city: 'Seattle',
  state: 'WA',
  country: 'United States',
  postalCode: '98121',
  latitude: 47.6122,
  longitude: -122.3489,
  entranceLatitude: 47.6124,
  entranceLongitude: -122.3491,
  entranceInstructions: 'Enter off Elliott Ave.',
  contactName: 'Site Manager',
  contactPhone: '+1-206-555-0144',
  contactEmail: 'ops@bellpier.local',
  rules: 'No trailers.',
  currency: 'USD',
  status: 'PENDING_REVIEW',
  rejectionReason: null,
  submittedAt: '2026-12-05T11:00:00.000Z',
  publishedAt: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T11:00:00.000Z',
  totalCapacity: 120,
  startingHourlyRate: 7,
  capacities: [{ id: 'c-1', vehicleType: 'SEDAN', totalCapacity: 120, maxHeightCm: 215, notes: null }],
  images: [
    {
      id: 'i-1',
      publicUrl: '/uploads/listings/bell/photo1.png',
      altText: 'Pier garage',
      isPrimary: true,
      sortOrder: 0,
    },
  ],
  amenities: [{ id: 'a-1', code: 'CCTV', name: 'CCTV surveillance', category: 'SECURITY' }],
  operatingHours: [{ id: 'oh-1', dayOfWeek: 0, isClosed: false, is24Hours: true, openTime: null, closeTime: null, isOvernight: false }],
  pricing: [
    {
      id: 'p-1',
      vehicleType: null,
      hourlyRate: 7,
      dailyRate: 30,
      overnightRate: null,
      minDurationMinutes: 60,
      additionalCharges: null,
      additionalChargesNote: null,
      currency: 'USD',
    },
  ],
  approvalHistory: [
    {
      id: 'h-1',
      actorUserId: 'owner-2',
      actorEmail: 'owner@bellpier.local',
      previousStatus: 'DRAFT',
      newStatus: 'PENDING_REVIEW',
      reason: 'Submitted by owner for initial moderation review.',
      createdAt: '2026-12-05T11:00:00.000Z',
    },
  ],
  owner: {
    id: 'owner-2',
    email: 'owner@bellpier.local',
    accountStatus: 'ACTIVE',
    displayName: 'Pier Ops',
    businessName: 'Pier Parking LLC',
    ownerVerificationStatus: 'APPROVED',
  },
}

function makeAdminStore() {
  return configureStore({
    reducer: {
      search: searchReducer,
      listings: listingsReducer,
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (getDefault) => getDefault().concat(authApi.middleware),
    preloadedState: {
      auth: {
        accessToken: 'test-admin-jwt',
        activeRole: 'ADMIN' as const,
        isBootstrapping: false,
        user: {
          id: 'admin-1',
          email: 'admin@parkease.local',
          emailVerified: true,
          accountStatus: 'ACTIVE' as const,
          roles: ['ADMIN' as const],
          customerProfile: null,
          ownerProfile: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
  })
}

describe('Admin Parking Moderation Pages', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders moderation queue with status summary and owner info', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            listings: [MOCK_ADMIN_LISTING],
            summary: {
              total: 1,
              byStatus: { DRAFT: 0, PENDING_REVIEW: 1, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 },
            },
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    render(
      <Provider store={makeAdminStore()}>
        <MemoryRouter initialEntries={['/admin/listings']}>
          <Routes>
            <Route path="/admin/listings" element={<AdminListingsPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('Bell Street Pier Parking')).toBeInTheDocument()
    expect(screen.getByText(/Pier Parking LLC/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review listing/i })).toBeInTheDocument()
  })

  it('enforces mandatory rejection reason and displays listing approval history', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      if (url.includes('/approve')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { listing: { ...MOCK_ADMIN_LISTING, status: 'APPROVED' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { listing: MOCK_ADMIN_LISTING },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    render(
      <Provider store={makeAdminStore()}>
        <MemoryRouter initialEntries={[`/admin/listings/${MOCK_ADMIN_LISTING.id}`]}>
          <Routes>
            <Route path="/admin/listings/:id" element={<AdminListingDetailPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('Bell Street Pier Parking')).toBeInTheDocument()
    expect(screen.getByText(/DRAFT → PENDING_REVIEW/)).toBeInTheDocument()

    // Clicking Reject without reason shows validation error
    await user.click(screen.getByRole('button', { name: /reject listing/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 5 characters/i)

    // Clicking Approve succeeds
    await user.click(screen.getByRole('button', { name: /approve & publish listing/i }))
    expect(
      await screen.findByText(/listing approved and published for public discovery/i),
    ).toBeInTheDocument()
  })
})
