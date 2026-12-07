import { authApi } from '@/features/auth/authApi'
import type { ApiSuccessEnvelope } from '@/features/auth/authTypes'
import type {
  AdminPaymentsListResponseDto,
  AdminReconciliationResponseDto,
  OwnerEarningsResponseDto,
  OwnerSettlementItemDto,
  PaymentAttemptStatus,
  PaymentObligationItemDto,
  PaymentRecordDto,
  PaymentRefundItemDto,
  PublicPaymentConfigDto,
  RazorpayCheckoutOrderResponse,
  ReconciliationStatus,
  RefundReasonCategory,
  RefundStatus,
} from './paymentTypes'

export const paymentApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    getPublicPaymentConfig: builder.query<PublicPaymentConfigDto, void>({
      query: () => '/payments/config',
      transformResponse: (res: ApiSuccessEnvelope<PublicPaymentConfigDto>) => res.data,
      providesTags: ['PaymentConfig'],
    }),

    createBookingRazorpayOrder: builder.mutation<RazorpayCheckoutOrderResponse, string>({
      query: (bookingId) => ({
        url: `/bookings/${bookingId}/payment/razorpay/order`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<RazorpayCheckoutOrderResponse>) => res.data,
      invalidatesTags: ['CustomerPayments', 'CustomerBookings'],
    }),

    createObligationRazorpayOrder: builder.mutation<RazorpayCheckoutOrderResponse, string>({
      query: (obligationId) => ({
        url: `/payment-obligations/${obligationId}/razorpay/order`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<RazorpayCheckoutOrderResponse>) => res.data,
      invalidatesTags: ['CustomerPayments', 'PaymentObligations'],
    }),

    verifyRazorpayCheckout: builder.mutation<
      {
        verified: boolean
        captured: boolean
        replayed: boolean
        exceptionRefundInitiated?: boolean
        payment: PaymentRecordDto
      },
      {
        bookingId?: string
        paymentRecordId?: string
        razorpayOrderId: string
        razorpayPaymentId: string
        razorpaySignature: string
      }
    >({
      query: (body) => ({
        url: '/payments/razorpay/verify',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          verified: boolean
          captured: boolean
          replayed: boolean
          exceptionRefundInitiated?: boolean
          payment: PaymentRecordDto
        }>,
      ) => res.data,
      invalidatesTags: [
        'CustomerPayments',
        'PaymentObligations',
        'CustomerBookings',
        'OwnerBookings',
        'OwnerEarnings',
        'AdminPayments',
      ],
    }),

    listCustomerPayments: builder.query<
      {
        payments: PaymentRecordDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { status?: PaymentAttemptStatus; bookingId?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.bookingId) sp.set('bookingId', params.bookingId)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/payments${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          payments: PaymentRecordDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['CustomerPayments'],
    }),

    getCustomerPaymentById: builder.query<{ payment: PaymentRecordDto }, string>({
      query: (id) => `/payments/${id}`,
      transformResponse: (res: ApiSuccessEnvelope<{ payment: PaymentRecordDto }>) => res.data,
      providesTags: ['CustomerPayments'],
    }),

    listCustomerObligations: builder.query<
      {
        obligations: PaymentObligationItemDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/payment-obligations${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          obligations: PaymentObligationItemDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['PaymentObligations'],
    }),

    listCustomerRefunds: builder.query<
      {
        refunds: PaymentRefundItemDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { status?: RefundStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/refunds${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          refunds: PaymentRefundItemDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['CustomerRefunds'],
    }),

    // Owner Finance & Route
    getOwnerEarnings: builder.query<OwnerEarningsResponseDto, { page?: number; limit?: number } | void>({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/owners/earnings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerEarningsResponseDto>) => res.data,
      providesTags: ['OwnerEarnings'],
    }),

    listOwnerSettlements: builder.query<
      {
        routeEnabled: boolean
        linkedAccount: {
          id: string
          razorpayAccountId: string | null
          status: string
          legalBusinessName: string | null
          lastSyncedAt: string | null
        } | null
        settlements: OwnerSettlementItemDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/owners/settlements${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          routeEnabled: boolean
          linkedAccount: {
            id: string
            razorpayAccountId: string | null
            status: string
            legalBusinessName: string | null
            lastSyncedAt: string | null
          } | null
          settlements: OwnerSettlementItemDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['OwnerSettlements'],
    }),

    onboardOwnerLinkedAccount: builder.mutation<
      unknown,
      { legalBusinessName: string; businessType: string; contactEmail?: string; tncAccepted: true }
    >({
      query: (body) => ({
        url: '/owners/route/linked-account',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['OwnerEarnings', 'OwnerSettlements'],
    }),

    syncOwnerLinkedAccount: builder.mutation<unknown, void>({
      query: () => ({
        url: '/owners/route/linked-account/sync',
        method: 'POST',
      }),
      invalidatesTags: ['OwnerEarnings', 'OwnerSettlements'],
    }),

    // Admin Payments, Refunds, Settlements & Reconciliation
    listAdminPayments: builder.query<
      AdminPaymentsListResponseDto,
      { search?: string; status?: PaymentAttemptStatus; dateFrom?: string; dateTo?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.search) sp.set('search', params.search)
        if (params?.status) sp.set('status', params.status)
        if (params?.dateFrom) sp.set('dateFrom', params.dateFrom)
        if (params?.dateTo) sp.set('dateTo', params.dateTo)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/payments${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminPaymentsListResponseDto>) => res.data,
      providesTags: ['AdminPayments'],
    }),

    getAdminPaymentById: builder.query<
      {
        payment: PaymentRecordDto
        webhooks: Array<{
          id: string
          eventId: string
          eventType: string
          status: string
          attempts: number
          lastError: string | null
          receivedAt: string
          processedAt: string | null
        }>
        auditLogs: Array<{
          id: string
          actorRole: string | null
          action: string
          summary: string
          createdAt: string
        }>
      },
      string
    >({
      query: (id) => `/admin/payments/${id}`,
      transformResponse: (
        res: ApiSuccessEnvelope<{
          payment: PaymentRecordDto
          webhooks: Array<{
            id: string
            eventId: string
            eventType: string
            status: string
            attempts: number
            lastError: string | null
            receivedAt: string
            processedAt: string | null
          }>
          auditLogs: Array<{
            id: string
            actorRole: string | null
            action: string
            summary: string
            createdAt: string
          }>
        }>,
      ) => res.data,
      providesTags: ['AdminPayments'],
    }),

    adminInitiateRefund: builder.mutation<
      { refund: PaymentRefundItemDto; replayed: boolean },
      {
        paymentId: string
        amountPaise?: number
        reason: string
        reasonCategory?: RefundReasonCategory
        speed?: 'normal' | 'optimum'
      }
    >({
      query: ({ paymentId, ...body }) => ({
        url: `/admin/payments/${paymentId}/refund`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ refund: PaymentRefundItemDto; replayed: boolean }>,
      ) => res.data,
      invalidatesTags: ['AdminPayments', 'AdminRefunds', 'CustomerPayments', 'CustomerRefunds'],
    }),

    adminReconcilePayment: builder.mutation<unknown, string>({
      query: (paymentId) => ({
        url: `/admin/payments/${paymentId}/reconcile`,
        method: 'POST',
      }),
      invalidatesTags: ['AdminPayments', 'AdminReconciliation', 'CustomerPayments'],
    }),

    listAdminRefunds: builder.query<
      {
        summary: {
          pendingCount: number
          processedCount: number
          totalProcessedRefundPaise: number
          totalProcessedRefundFormatted: string
        }
        refunds: PaymentRefundItemDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { status?: RefundStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/refunds${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          summary: {
            pendingCount: number
            processedCount: number
            totalProcessedRefundPaise: number
            totalProcessedRefundFormatted: string
          }
          refunds: PaymentRefundItemDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['AdminRefunds'],
    }),

    listAdminSettlements: builder.query<
      {
        routeEnabled: boolean
        totalLedgerEntries: number
        pendingEarnings: Array<{
          earningsLedgerId: string
          bookingId: string
          bookingReference: string
          bookingStatus: string
          listingTitle: string
          ownerId: string
          ownerEmail: string
          linkedAccountStatus: string
          grossAmountPaise: number
          commissionAmountPaise: number
          netEarningsPaise: number
          netEarningsFormatted: string
          transferStatus: string
          settlementStatus: string
          createdAt: string
        }>
        settlements: OwnerSettlementItemDto[]
        pagination: { page: number; limit: number; total: number; totalPages: number }
      },
      { page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/settlements${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          routeEnabled: boolean
          totalLedgerEntries: number
          pendingEarnings: Array<{
            earningsLedgerId: string
            bookingId: string
            bookingReference: string
            bookingStatus: string
            listingTitle: string
            ownerId: string
            ownerEmail: string
            linkedAccountStatus: string
            grossAmountPaise: number
            commissionAmountPaise: number
            netEarningsPaise: number
            netEarningsFormatted: string
            transferStatus: string
            settlementStatus: string
            createdAt: string
          }>
          settlements: OwnerSettlementItemDto[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }>,
      ) => res.data,
      providesTags: ['AdminSettlements'],
    }),

    adminInitiateTransfer: builder.mutation<
      unknown,
      { earningsLedgerId: string; onHold?: boolean; onHoldHours?: number }
    >({
      query: ({ earningsLedgerId, ...body }) => ({
        url: `/admin/settlements/${earningsLedgerId}/transfer`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminSettlements', 'OwnerSettlements', 'OwnerEarnings'],
    }),

    listAdminReconciliation: builder.query<
      AdminReconciliationResponseDto,
      { status?: ReconciliationStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/reconciliation${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminReconciliationResponseDto>) => res.data,
      providesTags: ['AdminReconciliation'],
    }),

    adminRunReconciliation: builder.mutation<unknown, void>({
      query: () => ({
        url: '/admin/reconciliation/run',
        method: 'POST',
      }),
      invalidatesTags: ['AdminReconciliation', 'AdminPayments', 'AdminRefunds', 'AdminSettlements'],
    }),

    adminRetryReconciliation: builder.mutation<unknown, string>({
      query: (id) => ({
        url: `/admin/reconciliation/${id}/retry`,
        method: 'POST',
      }),
      invalidatesTags: ['AdminReconciliation', 'AdminPayments'],
    }),

    adminRetryWebhook: builder.mutation<unknown, string>({
      query: (id) => ({
        url: `/admin/webhooks/${id}/retry`,
        method: 'POST',
      }),
      invalidatesTags: ['AdminReconciliation', 'AdminPayments'],
    }),

    listAdminCommissions: builder.query<
      Array<{
        id: string
        name: string
        isActive: boolean
        commissionType: 'PERCENTAGE' | 'FIXED'
        commissionBasis: 'GROSS_BOOKING' | 'BASE_AMOUNT'
        percentageBps: number | null
        fixedAmountPaise: number | null
        effectiveFrom: string
        effectiveUntil: string | null
        notes: string | null
      }>,
      void
    >({
      query: () => '/admin/commissions',
      transformResponse: (
        res: ApiSuccessEnvelope<{
          commissions: Array<{
            id: string
            name: string
            isActive: boolean
            commissionType: 'PERCENTAGE' | 'FIXED'
            commissionBasis: 'GROSS_BOOKING' | 'BASE_AMOUNT'
            percentageBps: number | null
            fixedAmountPaise: number | null
            effectiveFrom: string
            effectiveUntil: string | null
            notes: string | null
          }>
        }>,
      ) => res.data.commissions,
      providesTags: ['AdminSettlements'],
    }),

    createAdminCommission: builder.mutation<
      unknown,
      {
        name: string
        isActive: boolean
        commissionType: 'PERCENTAGE' | 'FIXED'
        commissionBasis: 'GROSS_BOOKING' | 'BASE_AMOUNT'
        percentageBps?: number | null
        fixedAmountPaise?: number | null
        effectiveFrom: string
        notes?: string | null
      }
    >({
      query: (body) => ({
        url: '/admin/commissions',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminSettlements', 'OwnerEarnings'],
    }),
  }),
})

export const {
  useGetPublicPaymentConfigQuery,
  useCreateBookingRazorpayOrderMutation,
  useCreateObligationRazorpayOrderMutation,
  useVerifyRazorpayCheckoutMutation,
  useListCustomerPaymentsQuery,
  useGetCustomerPaymentByIdQuery,
  useListCustomerObligationsQuery,
  useListCustomerRefundsQuery,
  useGetOwnerEarningsQuery,
  useListOwnerSettlementsQuery,
  useOnboardOwnerLinkedAccountMutation,
  useSyncOwnerLinkedAccountMutation,
  useListAdminPaymentsQuery,
  useGetAdminPaymentByIdQuery,
  useAdminInitiateRefundMutation,
  useAdminReconcilePaymentMutation,
  useListAdminRefundsQuery,
  useListAdminSettlementsQuery,
  useAdminInitiateTransferMutation,
  useListAdminReconciliationQuery,
  useAdminRunReconciliationMutation,
  useAdminRetryReconciliationMutation,
  useAdminRetryWebhookMutation,
  useListAdminCommissionsQuery,
  useCreateAdminCommissionMutation,
} = paymentApi
