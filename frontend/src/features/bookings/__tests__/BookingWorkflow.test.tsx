import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer from '@/features/auth/authSlice'
import { QrScannerPanel } from '@/features/bookings/components/QrScannerPanel'
import listingsReducer from '@/features/listings/listingsSlice'
import searchReducer from '@/features/search/searchSlice'
import { AdminBookingsPage } from '@/pages/admin/AdminBookingsPage'
import { CustomerBookingDetailPage } from '@/pages/bookings/CustomerBookingDetailPage'

const MOCK_BOOKING = {
  id: '33333333-3333-3333-3333-333333333333',
  bookingReference: 'PQ-20261205-A1B2C3',
  listingId: '11111111-1111-1111-1111-111111111111',
  customerId: 'cust-1',
  vehicleType: 'SEDAN',
  vehiclePlateNumber: 'KA01AB1234',
  vehicleMakeModel: 'Honda City',
  startTime: '2026-12-06T10:00:00.000Z',
  endTime: '2026-12-06T12:00:00.000Z',
  durationMinutes: 120,
  status: 'CONFIRMED',
  paymentPolicy: 'AFTER_PARKING',
  selectedPaymentMode: 'AFTER_PARKING',
  paymentStatus: 'PAYMENT_DUE',
  currency: 'INR',
  pricing: {
    baseAmountPaise: 12000,
    additionalChargesPaise: 1000,
    discountPaise: 0,
    totalAmountPaise: 13000,
    amountPayableNowPaise: 0,
    amountPayableLaterPaise: 13000,
    overtimeMinutes: 0,
    overtimeAmountPaise: 0,
    finalAmountPaise: null,
    formattedTotal: '₹130.00',
    formattedFinal: '₹130.00',
    snapshot: {},
  },
  cancellationReason: null,
  cancelledAt: null,
  rescheduleCount: 0,
  holdExpiresAt: null,
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  listing: {
    id: '11111111-1111-1111-1111-111111111111',
    title: 'Indiranagar Metro Covered Deck',
    slug: 'indiranagar-metro-deck',
    addressLine1: '100 Feet Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    latitude: 12.9784,
    longitude: 77.6408,
    entranceInstructions: 'Enter from 12th Main.',
    businessName: 'Metro Mobility Parks',
    ownerEmail: 'owner@parqorbit.local',
  },
  customer: {
    id: 'cust-1',
    displayName: 'Aarav Rao',
    email: 'driver@parqorbit.local',
  },
  reservationHold: null,
  accessCredential: {
    id: 'cred-1',
    status: 'ACTIVE',
    validFrom: '2026-12-06T09:30:00.000Z',
    validUntil: '2026-12-06T12:00:00.000Z',
    usedAt: null,
    revokedAt: null,
  },
  parkingSession: null,
  paymentObligation: {
    id: 'po-1',
    currency: 'INR',
    estimatedAmountPaise: 13000,
    finalAmountPaise: null,
    paidAmountPaise: 0,
    dueAmountPaise: 13000,
    formattedDue: '₹130.00',
    status: 'PAYMENT_DUE',
    dueAt: '2026-12-06T12:00:00.000Z',
    notes: 'Payable after parking completion.',
  },
  paymentRecords: [],
  statusHistory: [
    {
      id: 'h-1',
      previousStatus: null,
      newStatus: 'CONFIRMED',
      reason: 'Reservation confirmed under AFTER_PARKING payment policy.',
      actorEmail: 'driver@parqorbit.local',
      createdAt: '2026-12-05T10:00:00.000Z',
    },
  ],
}

function makeAuthedStore(role: 'CUSTOMER' | 'OWNER' | 'ADMIN') {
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
        accessToken: 'test-jwt',
        activeRole: role,
        isBootstrapping: false,
        user: {
          id: `${role.toLowerCase()}-1`,
          email: `${role.toLowerCase()}@parqorbit.local`,
          emailVerified: true,
          accountStatus: 'ACTIVE' as const,
          roles: [role],
          customerProfile: null,
          ownerProfile: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    },
  })
}

describe('Phase 4 Booking, QR Verification & Admin Oversight UI', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders CustomerBookingDetailPage with QR pass, pricing breakdown, and cancel confirmation dialog', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      if (url.includes('/qr')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              credential: {
                bookingId: MOCK_BOOKING.id,
                bookingReference: MOCK_BOOKING.bookingReference,
                qrToken: 'pq1.test-secure-token-xyz',
                status: 'ACTIVE',
                validFrom: '2026-12-06T09:30:00.000Z',
                validUntil: '2026-12-06T12:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('/cancel')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { booking: { ...MOCK_BOOKING, status: 'CANCELLED', paymentStatus: 'NOT_REQUIRED' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({ success: true, data: { booking: MOCK_BOOKING } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    render(
      <Provider store={makeAuthedStore('CUSTOMER')}>
        <MemoryRouter initialEntries={[`/bookings/${MOCK_BOOKING.id}`]}>
          <Routes>
            <Route path="/bookings/:id" element={<CustomerBookingDetailPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('Indiranagar Metro Covered Deck')).toBeInTheDocument()
    expect(await screen.findByTestId('booking-qr-pass')).toBeInTheDocument()
    expect(screen.getByText(/Payment Obligation: ₹130\.00/i)).toBeInTheDocument()

    // Open cancel box and confirm cancellation
    await user.click(screen.getByRole('button', { name: /cancel booking/i }))
    expect(screen.getByText(/confirm cancellation\?/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }))
    expect(await screen.findByText(/booking cancelled and parking capacity released/i)).toBeInTheDocument()
  })

  it('verifies booking manually in QrScannerPanel and completes check-in and check-out', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      if (url.includes('/verify-entry')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              verification: {
                valid: true,
                canCheckIn: true,
                canCheckOut: false,
                verificationMethod: 'MANUAL_REFERENCE',
                message: 'Valid reservation ready for check-in.',
                booking: MOCK_BOOKING,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('/check-in')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { booking: { ...MOCK_BOOKING, status: 'ACTIVE' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url.includes('/check-out')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              booking: { ...MOCK_BOOKING, status: 'COMPLETED' },
              checkoutSummary: {
                actualDurationMinutes: 125,
                overtimeMinutes: 0,
                overtimeAmountPaise: 0,
                finalAmountPaise: 13000,
                formattedOvertime: '₹0.00',
                formattedFinal: '₹130.00',
              },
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

    render(
      <Provider store={makeAuthedStore('OWNER')}>
        <MemoryRouter>
          <QrScannerPanel />
        </MemoryRouter>
      </Provider>,
    )

    await user.type(screen.getByLabelText(/booking reference or qr token/i), 'PQ-20261205-A1B2C3')
    await user.click(screen.getByRole('button', { name: /verify entry/i }))
    expect(await screen.findByText(/valid reservation ready for check-in/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm check-in/i }))
    expect(await screen.findByText(/session is now active/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /confirm check-out/i }))
    expect(await screen.findByText(/final charges: ₹130\.00/i)).toBeInTheDocument()
  })

  it('renders AdminBookingsPage with booking audit cards and party emails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            bookings: [MOCK_BOOKING],
            summary: {
              total: 1,
              byStatus: {
                PENDING_PAYMENT: 0,
                CONFIRMED: 1,
                ACTIVE: 0,
                COMPLETED: 0,
                CANCELLED: 0,
                EXPIRED: 0,
                NO_SHOW: 0,
              },
            },
            pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    render(
      <Provider store={makeAuthedStore('ADMIN')}>
        <MemoryRouter initialEntries={['/admin/bookings']}>
          <Routes>
            <Route path="/admin/bookings" element={<AdminBookingsPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('PQ-20261205-A1B2C3')).toBeInTheDocument()
    expect(screen.getByText('driver@parqorbit.local')).toBeInTheDocument()
    expect(screen.getByText('owner@parqorbit.local')).toBeInTheDocument()
  })
})
