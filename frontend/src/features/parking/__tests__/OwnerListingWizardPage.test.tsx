import { configureStore } from '@reduxjs/toolkit'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer from '@/features/auth/authSlice'
import listingsReducer from '@/features/listings/listingsSlice'
import searchReducer from '@/features/search/searchSlice'
import { OwnerListingWizardPage } from '@/pages/owner/OwnerListingWizardPage'

function renderWizard(initialRoute = '/owner/listings/new') {
  const store = configureStore({
    reducer: {
      search: searchReducer,
      listings: listingsReducer,
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (getDefault) => getDefault().concat(authApi.middleware),
    preloadedState: {
      auth: {
        accessToken: 'test-owner-jwt',
        activeRole: 'OWNER' as const,
        isBootstrapping: false,
        user: {
          id: 'owner-1',
          email: 'owner@parkease.local',
          emailVerified: true,
          accountStatus: 'ACTIVE' as const,
          roles: ['OWNER' as const],
          customerProfile: null,
          ownerProfile: {
            id: 'op-1',
            displayName: 'Alex Owner',
            businessName: 'Metro Parking',
            ownerVerificationStatus: 'APPROVED' as const,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
  })

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Routes>
          <Route path="/owner/listings/new" element={<OwnerListingWizardPage />} />
          <Route path="/owner/listings" element={<div>Owner Listings Index</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

describe('OwnerListingWizardPage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates required fields before saving a draft and steps through wizard sections', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      if (url.includes('/parking/amenities')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              amenities: [
                {
                  id: 'am-1',
                  code: 'COVERED_PARKING',
                  name: 'Covered parking',
                  description: 'Indoor bays',
                  category: 'STRUCTURE',
                },
                {
                  id: 'am-2',
                  code: 'EV_CHARGING',
                  name: 'EV charging',
                  description: 'Fast chargers',
                  category: 'EV',
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    renderWizard()

    // Try saving empty draft -> shows validation alert
    await user.click(screen.getByRole('button', { name: /save draft/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 3 characters/i)

    // Fill step 1 basics
    await user.type(screen.getByLabelText(/parking facility name/i), 'Central Plaza Garage')
    await user.type(
      screen.getByLabelText(/description/i),
      'Spacious multi-level covered parking near transit center.',
    )

    // Navigate to Step 2 and fill address
    await user.click(screen.getByRole('button', { name: /next step/i }))
    await user.type(screen.getByLabelText(/street address/i), '500 Pine St')
    await user.type(screen.getByLabelText(/^city/i), 'Seattle')
    await user.type(screen.getByLabelText(/state \/ region/i), 'WA')
    await user.type(screen.getByLabelText(/postal code/i), '98101')

    // Jump to Step 5 (Amenities & Hours) and verify loaded amenities render
    await user.click(screen.getByRole('button', { name: /5\. amenities & hours/i }))
    await waitFor(() => {
      expect(screen.getByText('EV charging')).toBeInTheDocument()
    })
  })
})
