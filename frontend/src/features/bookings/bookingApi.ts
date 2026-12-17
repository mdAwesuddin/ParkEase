import { authApi } from '@/features/auth/authApi'
import type { ApiSuccessEnvelope } from '@/features/auth/authTypes'
import type { ListingVehicleType, PaginationMeta } from '@/features/parking/parkingTypes'
import type {
  AvailabilityDto,
  BookingDto,
  BookingQrCredentialDto,
  BookingQuoteDto,
  BookingStatus,
  EntryVerificationDto,
  ParkingSessionListItemDto,
  PaymentMethodChoice,
  PaymentStatus,
} from './bookingTypes'

export interface CustomerBookingsResponse {
  bookings: BookingDto[]
  summary: {
    total: number
    byStatus: Record<BookingStatus, number>
  }
  pagination: PaginationMeta
}

export interface OwnerBookingsResponse {
  bookings: BookingDto[]
  summary: {
    total: number
    today: number
    upcoming: number
    active: number
    completed: number
    cancelled: number
    expired: number
    pendingPaymentObligations: number
  }
  pagination: PaginationMeta
}

export interface OwnerSessionsResponse {
  sessions: ParkingSessionListItemDto[]
  pagination: PaginationMeta
}

export interface AdminBookingsResponse {
  bookings: BookingDto[]
  summary: {
    total: number
    byStatus: Record<BookingStatus, number>
  }
  pagination: PaginationMeta
}

export const bookingApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    // Availability & Authoritative Quote
    checkListingAvailability: builder.mutation<
      { availability: AvailabilityDto },
      { listingId: string; vehicleType: ListingVehicleType; startTime: string; endTime: string }
    >({
      query: ({ listingId, ...body }) => ({
        url: `/parking/${encodeURIComponent(listingId)}/availability/check`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ availability: AvailabilityDto }>) => res.data,
    }),

    getBookingQuote: builder.mutation<
      { availability: AvailabilityDto; quote: BookingQuoteDto },
      {
        listingId: string
        vehicleType: ListingVehicleType
        startTime: string
        endTime: string
        paymentMode?: PaymentMethodChoice
        couponCode?: string
        loyaltyPointsToRedeem?: number
        promotionCampaignId?: string
      }
    >({
      query: ({ listingId, ...body }) => ({
        url: `/parking/${encodeURIComponent(listingId)}/quote`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ availability: AvailabilityDto; quote: BookingQuoteDto }>,
      ) => res.data,
    }),

    // Customer Bookings
    createBooking: builder.mutation<
      { booking: BookingDto; idempotentReplay: boolean },
      {
        listingId: string
        vehicleType: ListingVehicleType
        vehiclePlateNumber: string
        vehicleMakeModel?: string | null
        startTime: string
        endTime: string
        paymentMode?: PaymentMethodChoice
        idempotencyKey?: string
        couponCode?: string
        loyaltyPointsToRedeem?: number
        promotionCampaignId?: string
      }
    >({
      query: ({ idempotencyKey, ...body }) => ({
        url: '/bookings',
        method: 'POST',
        body,
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ booking: BookingDto; idempotentReplay: boolean }>,
      ) => res.data,
      invalidatesTags: ['CustomerBookings', 'OwnerBookings', 'AdminBookings'],
    }),

    getCustomerBookings: builder.query<
      CustomerBookingsResponse,
      { status?: BookingStatus; bucket?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.bucket) params.set('bucket', arg.bucket)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/bookings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<CustomerBookingsResponse>) => res.data,
      providesTags: ['CustomerBookings'],
    }),

    getCustomerBookingById: builder.query<{ booking: BookingDto }, string>({
      query: (id) => `/bookings/${encodeURIComponent(id)}`,
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      providesTags: (_r, _e, id) => [{ type: 'CustomerBookings', id }],
    }),

    getCustomerBookingQr: builder.query<{ credential: BookingQrCredentialDto }, string>({
      query: (id) => `/bookings/${encodeURIComponent(id)}/qr`,
      transformResponse: (res: ApiSuccessEnvelope<{ credential: BookingQrCredentialDto }>) =>
        res.data,
      providesTags: (_r, _e, id) => [{ type: 'CustomerBookings', id }],
    }),

    cancelCustomerBooking: builder.mutation<
      { booking: BookingDto },
      { id: string; reason?: string }
    >({
      query: ({ id, reason }) => ({
        url: `/bookings/${encodeURIComponent(id)}/cancel`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      invalidatesTags: (_r, _e, arg) => [
        'CustomerBookings',
        { type: 'CustomerBookings', id: arg.id },
        'OwnerBookings',
        'AdminBookings',
      ],
    }),

    rescheduleCustomerBooking: builder.mutation<
      { booking: BookingDto },
      { id: string; startTime: string; endTime: string; reason?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/bookings/${encodeURIComponent(id)}/reschedule`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      invalidatesTags: (_r, _e, arg) => [
        'CustomerBookings',
        { type: 'CustomerBookings', id: arg.id },
        'OwnerBookings',
        'AdminBookings',
      ],
    }),

    // Owner Bookings & Sessions
    getOwnerBookings: builder.query<
      OwnerBookingsResponse,
      {
        status?: BookingStatus
        bucket?: string
        listingId?: string
        search?: string
        date?: string
        page?: number
        limit?: number
      } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.bucket) params.set('bucket', arg.bucket)
        if (arg?.listingId) params.set('listingId', arg.listingId)
        if (arg?.search) params.set('search', arg.search)
        if (arg?.date) params.set('date', arg.date)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/owners/bookings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerBookingsResponse>) => res.data,
      providesTags: ['OwnerBookings'],
    }),

    getOwnerBookingById: builder.query<{ booking: BookingDto }, string>({
      query: (id) => `/owners/bookings/${encodeURIComponent(id)}`,
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      providesTags: (_r, _e, id) => [{ type: 'OwnerBookings', id }],
    }),

    getOwnerParkingSessions: builder.query<
      OwnerSessionsResponse,
      { status?: 'ACTIVE' | 'COMPLETED'; listingId?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.listingId) params.set('listingId', arg.listingId)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/owners/parking-sessions${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerSessionsResponse>) => res.data,
      providesTags: ['OwnerSessions'],
    }),

    verifyOwnerEntry: builder.mutation<
      { verification: EntryVerificationDto },
      { qrToken?: string; bookingReference?: string }
    >({
      query: (body) => ({
        url: '/owners/bookings/verify-entry',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ verification: EntryVerificationDto }>) =>
        res.data,
    }),

    checkInBooking: builder.mutation<
      { booking: BookingDto },
      { id: string; qrToken?: string; bookingReference?: string; notes?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/owners/bookings/${encodeURIComponent(id)}/check-in`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      invalidatesTags: (_r, _e, arg) => [
        'OwnerBookings',
        { type: 'OwnerBookings', id: arg.id },
        'OwnerSessions',
        'CustomerBookings',
        'AdminBookings',
      ],
    }),

    checkOutBooking: builder.mutation<
      {
        booking: BookingDto
        checkoutSummary: {
          actualDurationMinutes: number
          overtimeMinutes: number
          overtimeAmountPaise: number
          finalAmountPaise: number
          formattedOvertime: string
          formattedFinal: string
        }
      },
      { id: string; notes?: string }
    >({
      query: ({ id, notes }) => ({
        url: `/owners/bookings/${encodeURIComponent(id)}/check-out`,
        method: 'POST',
        body: notes ? { notes } : {},
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          booking: BookingDto
          checkoutSummary: {
            actualDurationMinutes: number
            overtimeMinutes: number
            overtimeAmountPaise: number
            finalAmountPaise: number
            formattedOvertime: string
            formattedFinal: string
          }
        }>,
      ) => res.data,
      invalidatesTags: (_r, _e, arg) => [
        'OwnerBookings',
        { type: 'OwnerBookings', id: arg.id },
        'OwnerSessions',
        'CustomerBookings',
        'AdminBookings',
      ],
    }),

    // Admin Bookings
    getAdminBookings: builder.query<
      AdminBookingsResponse,
      {
        status?: BookingStatus
        paymentStatus?: PaymentStatus
        search?: string
        date?: string
        page?: number
        limit?: number
      } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.paymentStatus) params.set('paymentStatus', arg.paymentStatus)
        if (arg?.search) params.set('search', arg.search)
        if (arg?.date) params.set('date', arg.date)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/bookings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminBookingsResponse>) => res.data,
      providesTags: ['AdminBookings'],
    }),

    getAdminBookingById: builder.query<{ booking: BookingDto }, string>({
      query: (id) => `/admin/bookings/${encodeURIComponent(id)}`,
      transformResponse: (res: ApiSuccessEnvelope<{ booking: BookingDto }>) => res.data,
      providesTags: (_r, _e, id) => [{ type: 'AdminBookings', id }],
    }),
  }),
})

export const {
  useCheckListingAvailabilityMutation,
  useGetBookingQuoteMutation,
  useCreateBookingMutation,
  useGetCustomerBookingsQuery,
  useGetCustomerBookingByIdQuery,
  useGetCustomerBookingQrQuery,
  useCancelCustomerBookingMutation,
  useRescheduleCustomerBookingMutation,
  useGetOwnerBookingsQuery,
  useGetOwnerBookingByIdQuery,
  useGetOwnerParkingSessionsQuery,
  useVerifyOwnerEntryMutation,
  useCheckInBookingMutation,
  useCheckOutBookingMutation,
  useGetAdminBookingsQuery,
  useGetAdminBookingByIdQuery,
} = bookingApi
