import type { PaginationMeta, PublicListingDto } from '@/features/parking/parkingTypes'

export type DiscountType = 'PERCENTAGE' | 'FIXED'
export type CouponStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'EXPIRED'
export type CouponRestorationPolicy = 'RESTORE_ON_CANCEL' | 'NO_RESTORE'
export type BillingInterval = 'MONTHLY' | 'ANNUAL'
export type SubscriptionStatus =
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'PAUSED'
  | 'CANCELLED'
  | 'EXPIRED'
export type FeaturedPlacementType =
  | 'SEARCH_TOP'
  | 'AREA_FEATURED'
  | 'SPONSORED_SLOT'
  | 'CATEGORY_FEATURED'
export type FeaturedListingStatus =
  | 'PENDING_PAYMENT'
  | 'ACTIVE'
  | 'PAUSED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'TERMINATED'
export type PromotionCampaignStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'ENDED'
  | 'DISABLED_BY_ADMIN'
export type GrowthCampaignType =
  | 'COUPON'
  | 'REFERRAL'
  | 'LOYALTY'
  | 'FEATURED_LISTING'
  | 'OWNER_PROMOTION'
  | 'RETENTION_EMAIL'
export type GrowthCampaignStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'PAUSED' | 'ENDED'

export interface CouponDto {
  id: string
  code: string
  name: string
  description: string | null
  discountType: DiscountType
  discountValue: number
  discountPercent: number | null
  minBookingValuePaise: number
  maxDiscountPaise: number | null
  startsAt: string
  expiresAt: string
  totalRedemptionLimit: number | null
  currentRedemptions: number
  perCustomerLimit: number
  firstBookingOnly: boolean
  newCustomerOnly: boolean
  stackable: boolean
  restorationPolicy: CouponRestorationPolicy
  eligibleListingIds: string[]
  eligibleOwnerIds: string[]
  eligibleVehicleTypes: string[]
  eligibleCities: string[]
  eligibleCustomerIds: string[]
  applicablePaymentPolicies: string[]
  validTimeStart: string | null
  validTimeEnd: string | null
  status: CouponStatus
  createdAt: string
  updatedAt: string
}

export interface EvaluatedCouponDto {
  couponId: string
  code: string
  name: string
  discountType: DiscountType
  discountValue: number
  discountPaise: number
  originalAmountPaise: number
  finalAmountPaise: number
  stackable: boolean
  restorationPolicy: CouponRestorationPolicy
}

export interface ReferralProgramConfigDto {
  id: string
  isActive: boolean
  referrerRewardType: string
  referrerRewardValue: number
  referredRewardType: string
  referredRewardValue: number
  minQualifyingBookingPaise: number
  qualifyingBookingStatus: string
  requirePaidBooking: boolean
  maxReferralsPerCustomer: number
  referralExpiryDays: number
  rewardExpiryDays: number
  startsAt: string | null
  expiresAt: string | null
  updatedAt: string
}

export interface CustomerReferralDashboardDto {
  program: ReferralProgramConfigDto
  referralCode: string
  shareUrl: string
  stats: {
    totalSignups: number
    totalQualified: number
    totalRewarded: number
    totalPointsEarned: number
    remainingQuota: number
  }
  referredBy: {
    code: string
    status: string
    rewardValue: number
    rewardUnit: string
    expiresAt: string | null
    rewardedAt: string | null
  } | null
  recentReferrals: Array<{
    id: string
    referredEmailMasked: string
    status: string
    referrerRewardValue: number
    rewardUnit: string
    qualifiedAt: string | null
    rewardedAt: string | null
    expiresAt: string | null
    createdAt: string
  }>
}

export interface LoyaltyTierDto {
  name: string
  minLifetimePoints: number
  bonusMultiplierBps: number
  perks: string[]
}

export interface LoyaltyProgramConfigDto {
  id: string
  isActive: boolean
  pointsPer100Inr: number
  earnBasis: string
  pointRedemptionValuePaise: number
  minPointsToRedeem: number
  maxRedemptionPctBps: number
  pointsExpiryDays: number
  tiers: LoyaltyTierDto[]
  updatedAt: string
  disclaimer: string
}

export interface LoyaltyTransactionDto {
  id: string
  type: 'EARN' | 'REDEEM' | 'REVERSE' | 'EXPIRE' | 'ADMIN_ADJUST'
  pointsDelta: number
  balanceAfter: number
  bookingId: string | null
  referralTransactionId: string | null
  description: string
  expiresAt: string | null
  createdAt: string
}

export interface CustomerLoyaltySummaryDto {
  program: LoyaltyProgramConfigDto
  account: {
    id: string
    customerId: string
    pointsBalance: number
    lifetimeEarnedPoints: number
    lifetimeRedeemedPoints: number
    currentTier: string
    nextTier: {
      name: string
      pointsNeeded: number
      minLifetimePoints: number
    } | null
    estimatedRedemptionValuePaise: number
    canRedeem: boolean
    nonCashNotice: string
  }
  recentTransactions: LoyaltyTransactionDto[]
}

export interface SubscriptionPlanDto {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPricePaise: number
  annualPricePaise: number
  currency: string
  trialDays: number
  gracePeriodDays: number
  maxActiveListings: number | null
  analyticsAccess: boolean
  advancedAiInsights: boolean
  promotionsAllowed: boolean
  maxActivePromotions: number
  featuredListingSlots: number
  commissionOverrideBps: number | null
  razorpayMonthlyPlanId: string | null
  razorpayAnnualPlanId: string | null
  isActive: boolean
  effectiveFrom: string
  effectiveUntil: string | null
  activeSubscribersCount?: number
  createdAt: string
  updatedAt: string
}

export interface OwnerSubscriptionDto {
  id: string
  ownerId: string
  planId: string
  plan?: SubscriptionPlanDto
  billingInterval: BillingInterval
  status: SubscriptionStatus
  razorpaySubscriptionId: string | null
  currentPeriodStart: string
  currentPeriodEnd: string
  trialEndsAt: string | null
  gracePeriodEndsAt: string | null
  cancelAtPeriodEnd: boolean
  cancelledAt: string | null
  cancellationReason: string | null
  ownerEmail?: string
  ownerBusinessName?: string | null
  createdAt: string
  updatedAt: string
}

export interface SubscriptionPaymentDto {
  id: string
  subscriptionId?: string
  planName?: string
  planCode?: string
  invoiceReference: string
  amountPaise: number
  currency: string
  status: 'CREATED' | 'AUTHORIZED' | 'CAPTURED' | 'FAILED' | 'REFUNDED'
  billingPeriodStart: string
  billingPeriodEnd: string
  razorpayOrderId: string | null
  razorpayPaymentId: string | null
  razorpayInvoiceId?: string | null
  signatureVerified: boolean
  failureReason: string | null
  paidAt: string | null
  createdAt: string
}

export interface OwnerSubscriptionPortalDto {
  paymentsEnabled: boolean
  razorpayKeyId: string | null
  subscription: OwnerSubscriptionDto | null
  lastInactiveSubscription: OwnerSubscriptionDto | null
  inGracePeriod: boolean
  entitlements: {
    maxActiveListings: number | null
    analyticsAccess: boolean
    advancedAiInsights: boolean
    promotionsAllowed: boolean
    maxActivePromotions: number
    featuredListingSlots: number
  } | null
  usage: {
    activeListingsCount: number
    activePromotionsCount: number
    activeFeaturedEntitlementCount: number
  }
  recentPayments: SubscriptionPaymentDto[]
}

export interface ScopedCommissionDto {
  id: string
  name: string
  isActive: boolean
  commissionType: string
  commissionBasis: string
  percentageBps: number | null
  percentageDisplay: number
  fixedAmountPaise: number | null
  appliesToPolicy: string | null
  scope: 'GLOBAL' | 'OWNER' | 'SUBSCRIPTION_PLAN' | 'LISTING'
  ownerId: string | null
  ownerLabel: string | null
  subscriptionPlanId: string | null
  subscriptionPlanName: string | null
  listingId: string | null
  listingTitle: string | null
  effectiveFrom: string
  effectiveUntil: string | null
  configuredByEmail: string | null
  notes: string | null
  createdAt: string
}

export interface OwnerPromotionDto {
  id: string
  ownerId: string
  ownerEmail?: string
  ownerBusinessName?: string | null
  name: string
  description: string | null
  eligibleListingIds: string[]
  discountType: DiscountType
  discountValue: number
  discountPercent: number | null
  minBookingDurationMinutes: number
  maxDiscountPaise: number | null
  applicableVehicleTypes: string[]
  startsAt: string
  endsAt: string
  usageLimit: number | null
  currentUsage: number
  budgetCapPaise: number | null
  budgetSpentPaise: number
  stackableWithCoupons: boolean
  status: PromotionCampaignStatus
  adminDisabledReason: string | null
  createdAt: string
  updatedAt: string
}

export interface FeaturedPackageDto {
  id: string
  code: string
  name: string
  description: string | null
  placementType: FeaturedPlacementType
  durationDays: number
  pricePaise: number
  currency: string
  boostPriority: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface FeaturedListingDto {
  id: string
  listingId: string
  listingTitle: string | null
  listingCity: string | null
  listingStatus: string | null
  ownerId: string
  ownerEmail?: string
  ownerBusinessName?: string | null
  packageId: string
  packageName: string | null
  placementType: FeaturedPlacementType
  status: FeaturedListingStatus
  targetCity: string | null
  startsAt: string
  endsAt: string
  amountPaise: number
  currency: string
  fundedBySubscriptionEntitlement: boolean
  razorpayOrderId: string | null
  razorpayPaymentId: string | null
  impressionsCount: number
  clicksCount: number
  ctrPercent: number
  pausedReason: string | null
  disclosureLabel: string
  createdAt: string
  updatedAt: string
}

export interface GrowthCampaignDto {
  id: string
  name: string
  description: string | null
  campaignType: GrowthCampaignType
  status: GrowthCampaignStatus
  startsAt: string
  endsAt: string
  budgetCapPaise: number
  budgetSpentPaise: number
  budgetUtilizationPercent: number
  targetAudience: Record<string, unknown>
  linkedCouponId: string | null
  linkedCoupon: { id: string; code: string; name: string } | null
  impressionsCount: number
  redemptionsCount: number
  createdAt: string
  updatedAt: string
}

export interface GrowthOverviewDto {
  filter: { dateFrom: string | null; dateTo: string | null; city: string | null }
  generatedAt: string
  financialAccuracyNotice: string
  acquisition: {
    newCustomerRegistrations: number
    newOwnerRegistrations: number
    referralRegistrations: number
    convertingCustomersCount: number
    firstBookingConversionRatePercent: number
    trackedSearchEvents: number
    searchToBookingConversionRatePercent: number | null
    acquisitionBySource: Array<{ source: string; count: number }>
  }
  bookings: {
    totalBookings: number
    completedBookings: number
    cancelledBookings: number
    cancellationRatePercent: number
    completionRatePercent: number
    repeatBookingRatePercent: number
    averageBookingValuePaise: number
    bookingFrequencyPerCustomer: number
  }
  owners: {
    activeOwners: number
    averageBookingsPerOwner: number
    promotionRedemptionsCount: number
    ownersByPlan: Array<{
      planId: string
      planCode: string
      planName: string
      activeOwnersCount: number
    }>
  }
  revenue: {
    capturedCustomerPaymentsPaise: number
    capturedPaymentsCount: number
    processedRefundsPaise: number
    processedRefundsCount: number
    refundAdjustedBookingVolumePaise: number
    platformCommissionRevenuePaise: number
    subscriptionRevenuePaise: number
    subscriptionPaymentsCount: number
    promotionFeaturedRevenuePaise: number
    paidFeaturedListingsCount: number
    totalPlatformRevenuePaise: number
    ownerNetEarningsPaise: number
    pendingPaymentObligationsPaise: number
    pendingPaymentObligationsCount: number
    promotionalDiscountsGrantedPaise: number
    couponRedemptionsCount: number
    ownerPromotionRedemptionsCount: number
  }
  referrals: {
    referralCodesIssued: number
    referralRegistrations: number
    qualifiedReferrals: number
    rewardedReferrals: number
    totalPointsIssued: number
    referralConversionRatePercent: number
    fraudFlagsCount: number
    reversedReferralsCount: number
  }
  subscriptions: {
    activeSubscriptions: number
    trialingSubscriptions: number
    pastDueSubscriptions: number
    newSubscriptions: number
    cancellations: number
    successfulChargesCount: number
    failedRenewalsCount: number
    subscriptionRevenuePaise: number
    planDistribution: Array<{
      planId: string
      planCode: string
      planName: string
      count: number
    }>
  }
}

export interface OwnerGrowthOverviewDto {
  generatedAt: string
  subscription: {
    planName: string
    planCode: string
    status: SubscriptionStatus
    currentPeriodEnd: string
  } | null
  promotions: {
    totalCampaigns: number
    activeCampaigns: number
    totalRedemptions: number
    totalDiscountSponsoredPaise: number
  }
  featuredListings: {
    totalPlacements: number
    activePlacements: number
    totalImpressions: number
    totalClicks: number
    ctrPercent: number
  }
  financials: {
    grossCapturedPaise: number
    commissionPaise: number
    refundDeductionsPaise: number
    netEarningsPaise: number
  }
}

export interface SeoCitySummaryDto {
  city: string
  state: string
  slug: string
  approvedListingsCount: number
}

export interface SeoCityPageDto {
  city: string
  state: string
  slug: string
  canonicalPath: string
  approvedListingsCount: number
  minHourlyRatePaise: number | null
  listings: PublicListingDto[]
}

export interface NotificationPreferencesDto {
  marketingEmailsEnabled: boolean
  promotionalAlertsEnabled: boolean
  subscriptionAlertsEnabled: boolean
  campaignEmailsEnabled: boolean
}

export type PaginatedResponse<TKey extends string, TItem> = {
  [K in TKey]: TItem[]
} & {
  pagination: PaginationMeta
}

export function formatInrPaise(paise: number | null | undefined, currency = 'INR'): string {
  const val = (paise ?? 0) / 100
  if (currency === 'INR') {
    return `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  return `${currency} ${val.toFixed(2)}`
}
