import { authApi } from '@/features/auth/authApi'
import type { ApiSuccessEnvelope } from '@/features/auth/authTypes'
import type { PaginationMeta } from '@/features/parking/parkingTypes'
import type {
  BillingInterval,
  CouponDto,
  CustomerLoyaltySummaryDto,
  CustomerReferralDashboardDto,
  EvaluatedCouponDto,
  FeaturedListingDto,
  FeaturedPackageDto,
  GrowthCampaignDto,
  GrowthCampaignStatus,
  GrowthOverviewDto,
  LoyaltyProgramConfigDto,
  LoyaltyTransactionDto,
  NotificationPreferencesDto,
  OwnerGrowthOverviewDto,
  OwnerPromotionDto,
  OwnerSubscriptionDto,
  OwnerSubscriptionPortalDto,
  ReferralProgramConfigDto,
  ScopedCommissionDto,
  SeoCityPageDto,
  SeoCitySummaryDto,
  SubscriptionPaymentDto,
  SubscriptionPlanDto,
} from './growthTypes'

export const growthApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    // ========================================================================
    // PUBLIC & CUSTOMER OFFERS / COUPONS / REFERRALS / LOYALTY / SEO
    // ========================================================================
    getAvailableCoupons: builder.query<
      { coupons: CouponDto[] },
      { listingId?: string; city?: string; vehicleType?: string } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.listingId) params.set('listingId', arg.listingId)
        if (arg?.city) params.set('city', arg.city)
        if (arg?.vehicleType) params.set('vehicleType', arg.vehicleType)
        const qs = params.toString()
        return `/coupons/available${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<{ coupons: CouponDto[] }>) => res.data,
      providesTags: ['AvailableCoupons'],
    }),

    validateCoupon: builder.mutation<
      {
        valid: boolean
        coupon: EvaluatedCouponDto
        authoritativeBaseAmountPaise: number
        finalAmountPaise: number
      },
      {
        code: string
        listingId: string
        vehicleType: string
        startTime: string
        endTime: string
        paymentPolicy?: string
      }
    >({
      query: (body) => ({
        url: '/coupons/validate',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          valid: boolean
          coupon: EvaluatedCouponDto
          authoritativeBaseAmountPaise: number
          finalAmountPaise: number
        }>,
      ) => res.data,
    }),

    getPublicActiveCampaigns: builder.query<{ campaigns: GrowthCampaignDto[] }, void>({
      query: () => '/campaigns/active',
      transformResponse: (res: ApiSuccessEnvelope<{ campaigns: GrowthCampaignDto[] }>) => res.data,
      providesTags: ['AdminCampaigns'],
    }),

    recordFeaturedListingClick: builder.mutation<{ recorded: boolean }, string>({
      query: (id) => ({
        url: `/featured-listings/${encodeURIComponent(id)}/click`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ recorded: boolean }>) => res.data,
    }),

    getMyReferrals: builder.query<CustomerReferralDashboardDto, void>({
      query: () => '/referrals/me',
      transformResponse: (res: ApiSuccessEnvelope<CustomerReferralDashboardDto>) => res.data,
      providesTags: ['MyReferrals'],
    }),

    validateReferralCode: builder.mutation<
      {
        valid: boolean
        code: string
        referredRewardType: string
        referredRewardValue: number
        minQualifyingBookingPaise: number
        qualifyingBookingStatus: string
      },
      { code: string }
    >({
      query: (body) => ({
        url: '/referrals/validate',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          valid: boolean
          code: string
          referredRewardType: string
          referredRewardValue: number
          minQualifyingBookingPaise: number
          qualifyingBookingStatus: string
        }>,
      ) => res.data,
    }),

    getMyLoyalty: builder.query<CustomerLoyaltySummaryDto, void>({
      query: () => '/loyalty/me',
      transformResponse: (res: ApiSuccessEnvelope<CustomerLoyaltySummaryDto>) => res.data,
      providesTags: ['MyLoyalty'],
    }),

    getMyLoyaltyTransactions: builder.query<
      { transactions: LoyaltyTransactionDto[]; pagination: PaginationMeta },
      { page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/loyalty/transactions${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          transactions: LoyaltyTransactionDto[]
          pagination: PaginationMeta
        }>,
      ) => res.data,
      providesTags: ['MyLoyalty'],
    }),

    getSubscriptionPlans: builder.query<{ plans: SubscriptionPlanDto[] }, void>({
      query: () => '/subscriptions/plans',
      transformResponse: (res: ApiSuccessEnvelope<{ plans: SubscriptionPlanDto[] }>) => res.data,
      providesTags: ['SubscriptionPlans'],
    }),

    getSeoCities: builder.query<{ cities: SeoCitySummaryDto[] }, void>({
      query: () => '/seo/cities',
      transformResponse: (res: ApiSuccessEnvelope<{ cities: SeoCitySummaryDto[] }>) => res.data,
      providesTags: ['SeoCities'],
    }),

    getSeoCityPage: builder.query<SeoCityPageDto, string>({
      query: (citySlug) => `/seo/cities/${encodeURIComponent(citySlug)}`,
      transformResponse: (res: ApiSuccessEnvelope<SeoCityPageDto>) => res.data,
      providesTags: ['SeoCities'],
    }),

    getNotificationPreferences: builder.query<{ preferences: NotificationPreferencesDto }, void>({
      query: () => '/users/notification-preferences',
      transformResponse: (res: ApiSuccessEnvelope<{ preferences: NotificationPreferencesDto }>) =>
        res.data,
      providesTags: ['NotificationPreferences'],
    }),

    updateNotificationPreferences: builder.mutation<
      { preferences: NotificationPreferencesDto },
      Partial<NotificationPreferencesDto>
    >({
      query: (body) => ({
        url: '/users/notification-preferences',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ preferences: NotificationPreferencesDto }>) =>
        res.data,
      invalidatesTags: ['NotificationPreferences'],
    }),

    // ========================================================================
    // OWNER SUBSCRIPTIONS, PROMOTIONS, FEATURED LISTINGS & GROWTH
    // ========================================================================
    getOwnerSubscription: builder.query<OwnerSubscriptionPortalDto, void>({
      query: () => '/owners/subscription',
      transformResponse: (res: ApiSuccessEnvelope<OwnerSubscriptionPortalDto>) => res.data,
      providesTags: ['OwnerSubscription'],
    }),

    checkoutOwnerSubscription: builder.mutation<
      {
        mode: string
        requiresPayment: boolean
        subscription: OwnerSubscriptionDto
        checkout: {
          keyId: string | null
          amountPaise: number
          currency: string
          razorpaySubscriptionId: string | null
          razorpayOrderId: string | null
          shortUrl: string | null
          invoiceReference: string
          subscriptionId: string
        } | null
      },
      { planId: string; billingInterval: BillingInterval }
    >({
      query: (body) => ({
        url: '/owners/subscription/checkout',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['OwnerSubscription'],
    }),

    verifyOwnerSubscription: builder.mutation<
      { alreadyVerified: boolean; subscription: OwnerSubscriptionDto },
      {
        subscriptionId: string
        razorpayPaymentId: string
        razorpaySignature: string
        razorpayOrderId?: string
        razorpaySubscriptionId?: string
      }
    >({
      query: (body) => ({
        url: '/owners/subscription/verify',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['OwnerSubscription'],
    }),

    changeOwnerSubscriptionPlan: builder.mutation<
      any,
      { planId: string; billingInterval?: BillingInterval }
    >({
      query: (body) => ({
        url: '/owners/subscription/change-plan',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['OwnerSubscription'],
    }),

    cancelOwnerSubscription: builder.mutation<
      { subscription: OwnerSubscriptionDto },
      { cancelAtPeriodEnd: boolean; reason?: string }
    >({
      query: (body) => ({
        url: '/owners/subscription/cancel',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ subscription: OwnerSubscriptionDto }>) =>
        res.data,
      invalidatesTags: ['OwnerSubscription'],
    }),

    getOwnerSubscriptionHistory: builder.query<
      {
        subscriptions: OwnerSubscriptionDto[]
        payments: SubscriptionPaymentDto[]
        pagination: PaginationMeta
      },
      { page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/owners/subscription/history${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['OwnerSubscription'],
    }),

    getOwnerPromotions: builder.query<{ promotions: OwnerPromotionDto[] }, void>({
      query: () => '/owners/promotions',
      transformResponse: (res: ApiSuccessEnvelope<{ promotions: OwnerPromotionDto[] }>) => res.data,
      providesTags: ['OwnerPromotions'],
    }),

    createOwnerPromotion: builder.mutation<
      { promotion: OwnerPromotionDto },
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/owners/promotions',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ promotion: OwnerPromotionDto }>) => res.data,
      invalidatesTags: ['OwnerPromotions', 'OwnerGrowth'],
    }),

    updateOwnerPromotion: builder.mutation<
      { promotion: OwnerPromotionDto },
      { id: string; body: Record<string, unknown> }
    >({
      query: ({ id, body }) => ({
        url: `/owners/promotions/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ promotion: OwnerPromotionDto }>) => res.data,
      invalidatesTags: ['OwnerPromotions', 'OwnerGrowth'],
    }),

    getOwnerFeaturedListings: builder.query<
      {
        paymentsEnabled: boolean
        razorpayKeyId: string | null
        subscriptionEntitlement: {
          totalSlots: number
          usedSlots: number
          remainingSlots: number
        }
        packages: FeaturedPackageDto[]
        featuredListings: FeaturedListingDto[]
      },
      void
    >({
      query: () => '/owners/featured-listings',
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['OwnerFeaturedListings'],
    }),

    createOwnerFeaturedListing: builder.mutation<any, Record<string, unknown>>({
      query: (body) => ({
        url: '/owners/featured-listings',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['OwnerFeaturedListings', 'OwnerGrowth'],
    }),

    verifyOwnerFeaturedPayment: builder.mutation<
      any,
      {
        featuredListingId: string
        razorpayOrderId: string
        razorpayPaymentId: string
        razorpaySignature: string
      }
    >({
      query: (body) => ({
        url: '/owners/featured-listings/verify',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['OwnerFeaturedListings', 'OwnerGrowth'],
    }),

    getOwnerGrowthOverview: builder.query<
      OwnerGrowthOverviewDto,
      { dateFrom?: string; dateTo?: string } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.dateFrom) params.set('dateFrom', arg.dateFrom)
        if (arg?.dateTo) params.set('dateTo', arg.dateTo)
        const qs = params.toString()
        return `/owners/growth/overview${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerGrowthOverviewDto>) => res.data,
      providesTags: ['OwnerGrowth'],
    }),

    // ========================================================================
    // ADMIN MONETIZATION, CAMPAIGNS, COUPONS, REFERRALS, LOYALTY & GROWTH BI
    // ========================================================================
    getAdminScopedCommissions: builder.query<
      {
        defaultUnsetRatePercent: number
        commissionNote: string
        financialImpact: {
          totalLedgerEntries: number
          totalGrossCapturedPaise: number
          totalCommissionCollectedPaise: number
          totalOwnerNetEarningsPaise: number
        }
        configs: ScopedCommissionDto[]
      },
      void
    >({
      query: () => '/admin/monetization/commissions',
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['ScopedCommissions'],
    }),

    createAdminScopedCommission: builder.mutation<any, Record<string, unknown>>({
      query: (body) => ({
        url: '/admin/monetization/commissions',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['ScopedCommissions', 'AdminCommissions'],
    }),

    toggleAdminScopedCommission: builder.mutation<any, { id: string; isActive: boolean }>({
      query: ({ id, isActive }) => ({
        url: `/admin/monetization/commissions/${encodeURIComponent(id)}/toggle`,
        method: 'PATCH',
        body: { isActive },
      }),
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      invalidatesTags: ['ScopedCommissions', 'AdminCommissions'],
    }),

    getAdminSubscriptionPlans: builder.query<{ plans: SubscriptionPlanDto[] }, void>({
      query: () => '/admin/subscriptions/plans',
      transformResponse: (res: ApiSuccessEnvelope<{ plans: SubscriptionPlanDto[] }>) => res.data,
      providesTags: ['SubscriptionPlans'],
    }),

    createAdminSubscriptionPlan: builder.mutation<
      { plan: SubscriptionPlanDto },
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/admin/subscriptions/plans',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ plan: SubscriptionPlanDto }>) => res.data,
      invalidatesTags: ['SubscriptionPlans'],
    }),

    updateAdminSubscriptionPlan: builder.mutation<
      { plan: SubscriptionPlanDto },
      { id: string; body: Record<string, unknown> }
    >({
      query: ({ id, body }) => ({
        url: `/admin/subscriptions/plans/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ plan: SubscriptionPlanDto }>) => res.data,
      invalidatesTags: ['SubscriptionPlans'],
    }),

    getAdminSubscriptions: builder.query<
      { subscriptions: OwnerSubscriptionDto[]; pagination: PaginationMeta },
      { status?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/subscriptions${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminSubscriptions'],
    }),

    getAdminFeaturedPackages: builder.query<{ packages: FeaturedPackageDto[] }, void>({
      query: () => '/admin/featured-packages',
      transformResponse: (res: ApiSuccessEnvelope<{ packages: FeaturedPackageDto[] }>) => res.data,
      providesTags: ['AdminFeaturedPackages'],
    }),

    createAdminFeaturedPackage: builder.mutation<
      { package: FeaturedPackageDto },
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/admin/featured-packages',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ package: FeaturedPackageDto }>) => res.data,
      invalidatesTags: ['AdminFeaturedPackages', 'OwnerFeaturedListings'],
    }),

    updateAdminFeaturedPackage: builder.mutation<
      { package: FeaturedPackageDto },
      { id: string; body: Record<string, unknown> }
    >({
      query: ({ id, body }) => ({
        url: `/admin/featured-packages/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ package: FeaturedPackageDto }>) => res.data,
      invalidatesTags: ['AdminFeaturedPackages', 'OwnerFeaturedListings'],
    }),

    getAdminCoupons: builder.query<
      { coupons: CouponDto[]; pagination: PaginationMeta },
      { status?: string; search?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.search) params.set('search', arg.search)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/coupons${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminCoupons'],
    }),

    createAdminCoupon: builder.mutation<{ coupon: CouponDto }, Record<string, unknown>>({
      query: (body) => ({
        url: '/admin/coupons',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ coupon: CouponDto }>) => res.data,
      invalidatesTags: ['AdminCoupons', 'AvailableCoupons'],
    }),

    activateAdminCoupon: builder.mutation<{ coupon: CouponDto }, string>({
      query: (id) => ({
        url: `/admin/coupons/${encodeURIComponent(id)}/activate`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ coupon: CouponDto }>) => res.data,
      invalidatesTags: ['AdminCoupons', 'AvailableCoupons'],
    }),

    deactivateAdminCoupon: builder.mutation<{ coupon: CouponDto }, string>({
      query: (id) => ({
        url: `/admin/coupons/${encodeURIComponent(id)}/deactivate`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ coupon: CouponDto }>) => res.data,
      invalidatesTags: ['AdminCoupons', 'AvailableCoupons'],
    }),

    getAdminReferrals: builder.query<
      {
        config: ReferralProgramConfigDto
        summary: { totalReferrals: number; countsByStatus: Record<string, number> }
        referrals: Array<Record<string, any>>
        pagination: PaginationMeta
      },
      { status?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/referrals${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminReferrals'],
    }),

    updateAdminReferralConfig: builder.mutation<
      { config: ReferralProgramConfigDto },
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/admin/referrals/config',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ config: ReferralProgramConfigDto }>) =>
        res.data,
      invalidatesTags: ['AdminReferrals', 'MyReferrals'],
    }),

    getAdminLoyalty: builder.query<
      {
        config: LoyaltyProgramConfigDto
        totals: {
          enrolledCustomers: number
          outstandingPoints: number
          lifetimeEarnedPoints: number
          lifetimeRedeemedPoints: number
        }
        accounts: Array<Record<string, any>>
        pagination: PaginationMeta
      },
      { page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/loyalty${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminLoyalty'],
    }),

    updateAdminLoyaltyConfig: builder.mutation<
      { config: LoyaltyProgramConfigDto },
      Record<string, unknown>
    >({
      query: (body) => ({
        url: '/admin/loyalty/config',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ config: LoyaltyProgramConfigDto }>) => res.data,
      invalidatesTags: ['AdminLoyalty', 'MyLoyalty'],
    }),

    getAdminCampaigns: builder.query<
      { campaigns: GrowthCampaignDto[]; pagination: PaginationMeta },
      { status?: string; campaignType?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.campaignType) params.set('campaignType', arg.campaignType)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/campaigns${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminCampaigns'],
    }),

    createAdminCampaign: builder.mutation<{ campaign: GrowthCampaignDto }, Record<string, unknown>>(
      {
        query: (body) => ({
          url: '/admin/campaigns',
          method: 'POST',
          body,
        }),
        transformResponse: (res: ApiSuccessEnvelope<{ campaign: GrowthCampaignDto }>) => res.data,
        invalidatesTags: ['AdminCampaigns'],
      },
    ),

    transitionAdminCampaign: builder.mutation<
      { campaign: GrowthCampaignDto; notifiedCount: number },
      { id: string; status: GrowthCampaignStatus; notifyEligibleUsers?: boolean; reason?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/campaigns/${encodeURIComponent(id)}/transition`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ campaign: GrowthCampaignDto; notifiedCount: number }>,
      ) => res.data,
      invalidatesTags: ['AdminCampaigns'],
    }),

    getAdminPromotions: builder.query<
      { promotions: OwnerPromotionDto[]; pagination: PaginationMeta },
      { status?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/promotions${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminPromotions'],
    }),

    disableAdminPromotion: builder.mutation<
      { promotion: OwnerPromotionDto },
      { id: string; reason: string }
    >({
      query: ({ id, reason }) => ({
        url: `/admin/promotions/${encodeURIComponent(id)}/disable`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ promotion: OwnerPromotionDto }>) => res.data,
      invalidatesTags: ['AdminPromotions', 'OwnerPromotions'],
    }),

    getAdminFeaturedListings: builder.query<
      { featuredListings: FeaturedListingDto[]; pagination: PaginationMeta },
      { status?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/featured-listings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<any>) => res.data,
      providesTags: ['AdminFeaturedListings'],
    }),

    moderateAdminFeaturedListing: builder.mutation<
      { featuredListing: FeaturedListingDto },
      { id: string; action: 'PAUSE' | 'RESUME' | 'TERMINATE'; reason: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/featured-listings/${encodeURIComponent(id)}/moderate`,
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ featuredListing: FeaturedListingDto }>) =>
        res.data,
      invalidatesTags: ['AdminFeaturedListings', 'OwnerFeaturedListings'],
    }),

    getAdminGrowthOverview: builder.query<
      GrowthOverviewDto,
      { dateFrom?: string; dateTo?: string; city?: string } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.dateFrom) params.set('dateFrom', arg.dateFrom)
        if (arg?.dateTo) params.set('dateTo', arg.dateTo)
        if (arg?.city) params.set('city', arg.city)
        const qs = params.toString()
        return `/admin/growth/overview${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<GrowthOverviewDto>) => res.data,
      providesTags: ['GrowthAnalytics'],
    }),
  }),
})

export const {
  useGetAvailableCouponsQuery,
  useValidateCouponMutation,
  useGetPublicActiveCampaignsQuery,
  useRecordFeaturedListingClickMutation,
  useGetMyReferralsQuery,
  useValidateReferralCodeMutation,
  useGetMyLoyaltyQuery,
  useGetMyLoyaltyTransactionsQuery,
  useGetSubscriptionPlansQuery,
  useGetSeoCitiesQuery,
  useGetSeoCityPageQuery,
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
  useGetOwnerSubscriptionQuery,
  useCheckoutOwnerSubscriptionMutation,
  useVerifyOwnerSubscriptionMutation,
  useChangeOwnerSubscriptionPlanMutation,
  useCancelOwnerSubscriptionMutation,
  useGetOwnerSubscriptionHistoryQuery,
  useGetOwnerPromotionsQuery,
  useCreateOwnerPromotionMutation,
  useUpdateOwnerPromotionMutation,
  useGetOwnerFeaturedListingsQuery,
  useCreateOwnerFeaturedListingMutation,
  useVerifyOwnerFeaturedPaymentMutation,
  useGetOwnerGrowthOverviewQuery,
  useGetAdminScopedCommissionsQuery,
  useCreateAdminScopedCommissionMutation,
  useToggleAdminScopedCommissionMutation,
  useGetAdminSubscriptionPlansQuery,
  useCreateAdminSubscriptionPlanMutation,
  useUpdateAdminSubscriptionPlanMutation,
  useGetAdminSubscriptionsQuery,
  useGetAdminFeaturedPackagesQuery,
  useCreateAdminFeaturedPackageMutation,
  useUpdateAdminFeaturedPackageMutation,
  useGetAdminCouponsQuery,
  useCreateAdminCouponMutation,
  useActivateAdminCouponMutation,
  useDeactivateAdminCouponMutation,
  useGetAdminReferralsQuery,
  useUpdateAdminReferralConfigMutation,
  useGetAdminLoyaltyQuery,
  useUpdateAdminLoyaltyConfigMutation,
  useGetAdminCampaignsQuery,
  useCreateAdminCampaignMutation,
  useTransitionAdminCampaignMutation,
  useGetAdminPromotionsQuery,
  useDisableAdminPromotionMutation,
  useGetAdminFeaturedListingsQuery,
  useModerateAdminFeaturedListingMutation,
  useGetAdminGrowthOverviewQuery,
} = growthApi
