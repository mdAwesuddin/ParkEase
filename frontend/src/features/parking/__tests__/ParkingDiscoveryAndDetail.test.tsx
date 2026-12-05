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
import { ParkingDetailPage } from '@/pages/parking/ParkingDetailPage'
import { ParkingSearchPage } from '@/pages/parking/ParkingSearchPage'

const MOCK_PUBLIC_LISTING = {
  id: '11111111-1111-1111-1111-111111111111',
  title: 'Waterfront EV Covered Hub',
  slug: 'waterfront-ev-hub-a1b2',
  description: 'Covered EV-ready parking garage steps from the waterfront.',
  category: 'EV_HUB',
  addressLine1: '1501 Alaskan Way',
  addressLine2: null,
  landmark: 'Pike Place Market',
  city: 'Seattle',
  state: 'WA',
  country: 'United States',
  postalCode: '98101',
  latitude: 47.6085,
  longitude: -122.3401,
  entranceLatitude: 47.6087,
  entranceLongitude: -122.3404,
  entranceInstructions: 'Use south lane off Alaskan Way.',
  rules: 'Maximum height 210 cm.',
  currency: 'INR',
  paymentPolicy: 'AFTER_PARKING' as const,
  acceptingBookings: true,
  bufferMinutes: 15,
  gracePeriodMinutes: 15,
  overtimeMultiplier: 1.5,
  freeCancellationMinutes: 60,
  publishedAt: '2026-12-05T10:00:00.000Z',
  distanceMeters: 420,
  capacityNotice: 'OWNER_CONFIGURED_CAPACITY',
  totalCapacity: 63,
  startingHourlyRate: 9.5,
  primaryImageUrl: '/uploads/listings/demo/photo1.png',
  operator: {
    businessName: 'Emerald City Mobility',
    verifiedOwner: true,
  },
  capacities: [
    { vehicleType: 'EV', totalCapacity: 18, maxHeightCm: 210, notes: null },
    { vehicleType: 'SEDAN', totalCapacity: 45, maxHeightCm: 210, notes: null },
  ],
  images: [
    {
      id: 'img-1',
      publicUrl: '/uploads/listings/demo/photo1.png',
      altText: 'Garage entrance',
      isPrimary: true,
      sortOrder: 0,
    },
  ],
  amenities: [
    { code: 'COVERED_PARKING', name: 'Covered parking', category: 'STRUCTURE' },
    { code: 'EV_CHARGING', name: 'EV charging', category: 'EV' },
  ],
  operatingHours: [
    { dayOfWeek: 0, isClosed: false, is24Hours: true, openTime: null, closeTime: null, isOvernight: false },
    { dayOfWeek: 5, isClosed: false, is24Hours: false, openTime: '20:00', closeTime: '06:00', isOvernight: true },
  ],
  pricing: [
    {
      vehicleType: null,
      hourlyRate: 9.5,
      dailyRate: 36,
      overnightRate: 20,
      minDurationMinutes: 60,
      additionalCharges: 2,
      additionalChargesNote: 'Night gate fee',
      currency: 'USD',
    },
  ],
}

function makeStore() {
  return configureStore({
    reducer: {
      search: searchReducer,
      listings: listingsReducer,
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (getDefault) => getDefault().concat(authApi.middleware),
  })
}

describe('Customer Discovery & Parking Detail Pages', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders live search results with distance, price, configured-capacity notice, and filter controls', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            listings: [MOCK_PUBLIC_LISTING],
            searchCenter: { latitude: 47.6097, longitude: -122.3422 },
            resolvedDestination: null,
            radiusMeters: 10000,
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    render(
      <Provider store={makeStore()}>
        <MemoryRouter initialEntries={['/search']}>
          <Routes>
            <Route path="/search" element={<ParkingSearchPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('Waterfront EV Covered Hub')).toBeInTheDocument()
    expect(screen.getByText('420 m away')).toBeInTheDocument()
    expect(screen.getByText(/63 configured bays/i)).toBeInTheDocument()
    expect(
      screen.getByText(/capacity shown is owner-configured \(not live slot availability\)/i),
    ).toBeInTheDocument()

    // Toggle EV Charging amenity filter chip cleanly
    const evChip = screen.getByRole('button', { name: 'EV Charging' })
    await user.click(evChip)
    expect(evChip).toBeInTheDocument()
  })

  it('renders ParkingDetailPage with capacities disclaimer, overnight badge, and disabled Phase 4 booking CTA', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          data: { listing: MOCK_PUBLIC_LISTING },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    render(
      <Provider store={makeStore()}>
        <MemoryRouter initialEntries={[`/parking/${MOCK_PUBLIC_LISTING.id}`]}>
          <Routes>
            <Route path="/parking/:id" element={<ParkingDetailPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('Waterfront EV Covered Hub')).toBeInTheDocument()
    expect(screen.getByText('Emerald City Mobility')).toBeInTheDocument()
    expect(screen.getByText(/owner-configured total bays/i)).toBeInTheDocument()
    expect(screen.getAllByText('Overnight').length).toBeGreaterThanOrEqual(2)

    expect(
      screen.getByRole('button', { name: /check availability & price quote/i }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /sign in as driver to reserve/i })).toBeInTheDocument()
  })
})
