import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query/react'
import { clearAuth, setCredentials } from './authSlice'
import type {
  AdminOverviewResponse,
  ApiErrorEnvelope,
  ApiSuccessEnvelope,
  AuthUser,
  OwnerProfileDto,
  RefreshResponse,
  RequestOtpResponse,
  VerifyOtpResponse,
} from './authTypes'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1'
const CSRF_COOKIE_NAME = 'parkease_csrf'

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null
  const prefix = `${name}=`
  const parts = document.cookie.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return null
}

interface StateWithAuth {
  auth?: {
    accessToken: string | null
  }
}

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as StateWithAuth).auth?.accessToken
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
    const csrfToken = readCookie(CSRF_COOKIE_NAME)
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken)
    }
    headers.set('X-Requested-With', 'XMLHttpRequest')
    return headers
  },
})

// Single-flight refresh mutex prevents parallel 401 responses from triggering refresh-token reuse detection
let refreshPromise: Promise<boolean> | null = null

const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await rawBaseQuery(args, api, extraOptions)

  const reqUrl = typeof args === 'string' ? args : args.url
  const isAuthBypass =
    reqUrl.startsWith('/auth/refresh') ||
    reqUrl.startsWith('/auth/logout') ||
    reqUrl.startsWith('/auth/email/') ||
    reqUrl.startsWith('/auth/admin/email/')

  if (result.error && result.error.status === 401 && !isAuthBypass) {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        const refreshResult = await rawBaseQuery(
          { url: '/auth/refresh', method: 'POST' },
          api,
          extraOptions,
        )
        const envelope = refreshResult.data as ApiSuccessEnvelope<RefreshResponse> | undefined
        if (envelope?.success && envelope.data) {
          api.dispatch(
            setCredentials({
              accessToken: envelope.data.accessToken,
              user: envelope.data.user,
            }),
          )
          return true
        }
        api.dispatch(clearAuth())
        return false
      })().finally(() => {
        refreshPromise = null
      })
    }

    const refreshed = await refreshPromise
    if (refreshed) {
      result = await rawBaseQuery(args, api, extraOptions)
    }
  }

  return result
}

export function extractApiError(error: unknown): {
  code: string
  message: string
  retryAfterSeconds?: number
  remainingAttempts?: number
} {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = (error as { data?: ApiErrorEnvelope }).data
    if (data?.error) {
      return {
        code: data.error.code,
        message: data.error.message,
        retryAfterSeconds: data.error.details?.retryAfterSeconds,
        remainingAttempts: data.error.details?.remainingAttempts,
      }
    }
  }
  return {
    code: 'NETWORK_ERROR',
    message: 'Unable to connect to Parqorbit right now. Please check your connection and try again.',
  }
}

export const authApi = createApi({
  reducerPath: 'authApi',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'AuthMe',
    'OwnerProfile',
    'OwnerListings',
    'AdminListings',
    'PublicListings',
    'Amenities',
    'CustomerBookings',
    'OwnerBookings',
    'OwnerSessions',
    'AdminBookings',
    'PaymentConfig',
    'CustomerPayments',
    'PaymentObligations',
    'CustomerRefunds',
    'OwnerEarnings',
    'OwnerSettlements',
    'AdminPayments',
    'AdminRefunds',
    'AdminSettlements',
    'AdminReconciliation',
    'AdminCommissions',
    'AdminOverview',
    'AdminOwners',
    'OwnerDocuments',
    'AdminCustomers',
    'Reviews',
    'AdminReviews',
    'AdminReports',
    'SupportTickets',
    'AdminSupportTickets',
    'Disputes',
    'AdminDisputes',
    'AdminAuditLogs',
    'AdminRiskFlags',
    'AIStatus',
    'AIRecommendations',
    'AIPreferences',
    'AIConversations',
    'OwnerInsights',
    'OwnerDemandForecast',
    'OwnerPricingRecs',
    'AdminAIInsights',
    'AdminAIUsage',
    'AdminAISettings',
    'AvailableCoupons',
    'AdminCoupons',
    'MyReferrals',
    'AdminReferrals',
    'MyLoyalty',
    'AdminLoyalty',
    'SubscriptionPlans',
    'OwnerSubscription',
    'AdminSubscriptions',
    'ScopedCommissions',
    'OwnerPromotions',
    'AdminPromotions',
    'OwnerFeaturedListings',
    'AdminFeaturedListings',
    'AdminFeaturedPackages',
    'AdminCampaigns',
    'GrowthAnalytics',
    'OwnerGrowth',
    'NotificationPreferences',
    'SeoCities',
  ],
  endpoints: (builder) => ({
    requestPublicOtp: builder.mutation<
      RequestOtpResponse,
      { email: string; intendedRole: 'CUSTOMER' | 'OWNER' }
    >({
      query: (body) => ({
        url: '/auth/email/request-otp',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<RequestOtpResponse>) => res.data,
    }),

    verifyPublicOtp: builder.mutation<
      VerifyOtpResponse,
      { email: string; otp: string; intendedRole: 'CUSTOMER' | 'OWNER'; referralCode?: string }
    >({
      query: (body) => ({
        url: '/auth/email/verify-otp',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<VerifyOtpResponse>) => res.data,
      invalidatesTags: ['AuthMe', 'OwnerProfile'],
    }),

    requestAdminOtp: builder.mutation<RequestOtpResponse, { email: string }>({
      query: (body) => ({
        url: '/auth/admin/email/request-otp',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<RequestOtpResponse>) => res.data,
    }),

    verifyAdminOtp: builder.mutation<VerifyOtpResponse, { email: string; otp: string }>({
      query: (body) => ({
        url: '/auth/admin/email/verify-otp',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<VerifyOtpResponse>) => res.data,
      invalidatesTags: ['AuthMe'],
    }),

    refreshSession: builder.mutation<RefreshResponse, void>({
      query: () => ({
        url: '/auth/refresh',
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<RefreshResponse>) => res.data,
    }),

    logout: builder.mutation<{ message: string }, void>({
      query: () => ({
        url: '/auth/logout',
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ message: string }>) => res.data,
    }),

    getMe: builder.query<{ user: AuthUser }, void>({
      query: () => '/auth/me',
      transformResponse: (res: ApiSuccessEnvelope<{ user: AuthUser }>) => res.data,
      providesTags: ['AuthMe'],
    }),

    updateCustomerProfile: builder.mutation<
      { profile: { id: string; displayName: string | null } },
      { displayName: string }
    >({
      query: (body) => ({
        url: '/users/profile',
        method: 'PATCH',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ profile: { id: string; displayName: string | null } }>,
      ) => res.data,
      invalidatesTags: ['AuthMe'],
    }),

    getOwnerProfile: builder.query<
      {
        ownerProfile: OwnerProfileDto
        documents?: Array<{
          id: string
          ownerId: string
          category: string
          label: string | null
          originalFileName: string
          mimeType: string
          fileSizeBytes: number
          reviewStatus: string
          reviewReason: string | null
          reviewedByEmail: string | null
          reviewedAt: string | null
          isActive: boolean
          replacedByDocumentId: string | null
          createdAt: string
        }>
        reviewHistory?: Array<{
          id: string
          action: string
          previousStatus: string
          newStatus: string
          reason: string | null
          actorEmail: string | null
          createdAt: string
        }>
      },
      void
    >({
      query: () => '/owners/profile',
      transformResponse: (
        res: ApiSuccessEnvelope<{
          ownerProfile: OwnerProfileDto
          documents?: Array<{
            id: string
            ownerId: string
            category: string
            label: string | null
            originalFileName: string
            mimeType: string
            fileSizeBytes: number
            reviewStatus: string
            reviewReason: string | null
            reviewedByEmail: string | null
            reviewedAt: string | null
            isActive: boolean
            replacedByDocumentId: string | null
            createdAt: string
          }>
          reviewHistory?: Array<{
            id: string
            action: string
            previousStatus: string
            newStatus: string
            reason: string | null
            actorEmail: string | null
            createdAt: string
          }>
        }>,
      ) => res.data,
      providesTags: ['OwnerProfile'],
    }),

    updateOwnerProfile: builder.mutation<
      { ownerProfile: OwnerProfileDto },
      {
        displayName?: string
        phone?: string | null
        businessName?: string
        businessType?: string | null
        businessEmail?: string | null
        businessPhone?: string | null
        addressLine1?: string | null
        addressLine2?: string | null
        city?: string | null
        state?: string | null
        country?: string | null
        postalCode?: string | null
        businessRegistrationNumber?: string | null
        submitForReview?: boolean
      }
    >({
      query: (body) => ({
        url: '/owners/profile',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ ownerProfile: OwnerProfileDto }>) => res.data,
      invalidatesTags: ['AuthMe', 'OwnerProfile', 'AdminOwners'],
    }),

    getAdminOverview: builder.query<
      AdminOverviewResponse,
      { dateFrom?: string; dateTo?: string } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.dateFrom) sp.set('dateFrom', params.dateFrom)
        if (params?.dateTo) sp.set('dateTo', params.dateTo)
        const qs = sp.toString()
        return `/admin/overview${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminOverviewResponse>) => res.data,
      providesTags: ['AdminOverview'],
    }),
  }),
})

export const {
  useRequestPublicOtpMutation,
  useVerifyPublicOtpMutation,
  useRequestAdminOtpMutation,
  useVerifyAdminOtpMutation,
  useRefreshSessionMutation,
  useLogoutMutation,
  useGetMeQuery,
  useUpdateCustomerProfileMutation,
  useGetOwnerProfileQuery,
  useUpdateOwnerProfileMutation,
  useGetAdminOverviewQuery,
} = authApi
