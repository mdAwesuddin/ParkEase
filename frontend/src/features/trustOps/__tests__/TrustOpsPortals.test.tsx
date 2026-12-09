import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer, { setCredentials } from '@/features/auth/authSlice'
import {
  AccountStatusBadge,
  OwnerVerificationStatusBadge,
  RatingSummary,
  ReviewCard,
  VerificationHistoryTimeline,
} from '@/features/trustOps/components/TrustOpsComponents'
import { AdminOwnersPage } from '@/pages/admin/AdminOwnersPage'
import { SupportPortalPage } from '@/pages/support/SupportPortalPage'

function createStoreWithRole(role: 'CUSTOMER' | 'OWNER' | 'ADMIN') {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (gdm) => gdm().concat(authApi.middleware),
  })
  store.dispatch(
    setCredentials({
      accessToken: 'test-token',
      activeRole: role,
      user: {
        id: 'user-1',
        email: `${role.toLowerCase()}@parqorbit.local`,
        emailVerified: true,
        accountStatus: 'ACTIVE',
        roles: [role],
        customerProfile: null,
        ownerProfile: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }),
  )
  return store
}

describe('Phase 6 Frontend — Marketplace Trust & Operations Components and Portals', () => {
  it('renders verification badges, rating summary, review card with owner response, and timeline cleanly', () => {
    const store = createStoreWithRole('CUSTOMER')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <div>
            <OwnerVerificationStatusBadge status="INFORMATION_REQUESTED" />
            <AccountStatusBadge status="SUSPENDED" />
            <RatingSummary
              summary={{
                reviewCount: 2,
                averageRating: 4.5,
                distribution: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 },
              }}
            />
            <ReviewCard
              review={{
                id: 'rev-1',
                bookingId: 'bk-1',
                bookingReference: 'PQ-100',
                listingId: 'lst-1',
                listingTitle: 'Indiranagar Hub',
                listingCity: 'Bengaluru',
                rating: 5,
                title: 'Great EV bays',
                comment: 'Fast QR entry and clean underground lot.',
                status: 'PUBLISHED',
                authorName: 'Asha',
                ownerResponse: {
                  id: 'resp-1',
                  body: 'Thank you for visiting!',
                  status: 'PUBLISHED',
                  createdAt: new Date().toISOString(),
                },
                editedAt: null,
                createdAt: new Date().toISOString(),
              }}
            />
            <VerificationHistoryTimeline
              items={[
                {
                  id: 'h-1',
                  action: 'INFORMATION_REQUESTED',
                  previousStatus: 'PENDING_REVIEW',
                  newStatus: 'INFORMATION_REQUESTED',
                  reason: 'Please upload legible address proof.',
                  actorEmail: 'admin@parkease.local',
                  createdAt: new Date().toISOString(),
                },
              ]}
            />
          </div>
        </MemoryRouter>
      </Provider>,
    )

    expect(screen.getAllByText('INFORMATION REQUESTED').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('SUSPENDED')).toBeTruthy()
    expect(screen.getByText('4.5')).toBeTruthy()
    expect(screen.getByText('Great EV bays')).toBeTruthy()
    expect(screen.getByText('Thank you for visiting!')).toBeTruthy()
    expect(screen.getByText('Please upload legible address proof.')).toBeTruthy()
  })

  it('renders AdminOwnersPage directory and SupportPortalPage cleanly with mocked API responses', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/admin/owners')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              owners: [
                {
                  ownerId: 'own-1',
                  email: 'deck-owner@parqorbit.local',
                  displayName: 'Vikram Singh',
                  phone: '+919999900001',
                  businessName: 'MG Road Deck Pvt Ltd',
                  businessType: 'PRIVATE_LIMITED',
                  city: 'Bengaluru',
                  verificationStatus: 'PENDING_REVIEW',
                  accountStatus: 'ACTIVE',
                  listingsCount: 2,
                  bookingsCount: 14,
                  activeDocumentsCount: 1,
                  submittedAt: new Date().toISOString(),
                  lastActiveAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                },
              ],
              summary: {
                pendingReview: 1,
                informationRequested: 0,
                approved: 0,
                rejected: 0,
                suspended: 0,
              },
              pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { tickets: [], disputes: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    const adminStore = createStoreWithRole('ADMIN')
    const { unmount } = render(
      <Provider store={adminStore}>
        <MemoryRouter initialEntries={['/admin/owners']}>
          <AdminOwnersPage />
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('MG Road Deck Pvt Ltd')).toBeTruthy()
    expect(screen.getByText('Owner Management')).toBeTruthy()
    unmount()

    const custStore = createStoreWithRole('CUSTOMER')
    render(
      <Provider store={custStore}>
        <MemoryRouter initialEntries={['/support']}>
          <SupportPortalPage />
        </MemoryRouter>
      </Provider>,
    )
    expect(screen.getByText('Open a New Support Ticket')).toBeTruthy()
    fetchSpy.mockRestore()
  })
})
