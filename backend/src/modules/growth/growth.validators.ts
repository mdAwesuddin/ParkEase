import {
  BillingInterval,
  CouponRestorationPolicy,
  CouponStatus,
  DiscountType,
  FeaturedListingStatus,
  FeaturedPlacementType,
  GrowthCampaignStatus,
  GrowthCampaignType,
  PaymentPolicy,
  PromotionCampaignStatus,
  ReferralStatus,
  SubscriptionStatus,
  VehicleType,
} from '@prisma/client'
import { z } from 'zod'

const uuidSchema = z.string().uuid()
const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:MM 24-hour format')

const isoDateTimeSchema = z.string().datetime({ offset: true }).or(z.string().datetime())

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

// ============================================================================
// COUPONS
// ============================================================================

export const validateCouponBodySchema = z.object({
  code: z.string().trim().min(2).max(48),
  listingId: uuidSchema,
  vehicleType: z.nativeEnum(VehicleType),
  startTime: isoDateTimeSchema,
  endTime: isoDateTimeSchema,
  bookingAmountPaise: z.number().int().min(0).optional(),
  paymentPolicy: z.nativeEnum(PaymentPolicy).optional(),
})

export const availableCouponsQuerySchema = z.object({
  listingId: uuidSchema.optional(),
  city: z.string().trim().max(120).optional(),
  vehicleType: z.nativeEnum(VehicleType).optional(),
})

export const createCouponBodySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(48)
      .regex(/^[A-Za-z0-9_-]+$/, 'Coupon code may only contain letters, numbers, hyphens, and underscores')
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional().nullable(),
    discountType: z.nativeEnum(DiscountType),
    discountValue: z.number().int().positive(),
    minBookingValuePaise: z.number().int().min(0).default(0),
    maxDiscountPaise: z.number().int().positive().optional().nullable(),
    startsAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
    totalRedemptionLimit: z.number().int().positive().optional().nullable(),
    perCustomerLimit: z.number().int().min(1).max(100).default(1),
    firstBookingOnly: z.boolean().default(false),
    newCustomerOnly: z.boolean().default(false),
    stackable: z.boolean().default(false),
    restorationPolicy: z
      .nativeEnum(CouponRestorationPolicy)
      .default(CouponRestorationPolicy.RESTORE_ON_CANCEL),
    eligibleListingIds: z.array(uuidSchema).max(100).default([]),
    eligibleOwnerIds: z.array(uuidSchema).max(100).default([]),
    eligibleVehicleTypes: z.array(z.nativeEnum(VehicleType)).max(10).default([]),
    eligibleCities: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
    eligibleCustomerIds: z.array(uuidSchema).max(200).default([]),
    applicablePaymentPolicies: z.array(z.nativeEnum(PaymentPolicy)).max(5).default([]),
    validTimeStart: hhmmSchema.optional().nullable(),
    validTimeEnd: hhmmSchema.optional().nullable(),
    status: z.nativeEnum(CouponStatus).default(CouponStatus.DRAFT),
  })
  .superRefine((val, ctx) => {
    if (new Date(val.expiresAt) <= new Date(val.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiresAt'],
        message: 'Coupon expiry date must be after start date.',
      })
    }
    if (val.discountType === DiscountType.PERCENTAGE && val.discountValue > 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount in basis points cannot exceed 10000 (100%).',
      })
    }
    if ((val.validTimeStart && !val.validTimeEnd) || (!val.validTimeStart && val.validTimeEnd)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['validTimeEnd'],
        message: 'Both validTimeStart and validTimeEnd must be provided together.',
      })
    }
  })

export const updateCouponBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    discountType: z.nativeEnum(DiscountType).optional(),
    discountValue: z.number().int().positive().optional(),
    minBookingValuePaise: z.number().int().min(0).optional(),
    maxDiscountPaise: z.number().int().positive().optional().nullable(),
    startsAt: isoDateTimeSchema.optional(),
    expiresAt: isoDateTimeSchema.optional(),
    totalRedemptionLimit: z.number().int().positive().optional().nullable(),
    perCustomerLimit: z.number().int().min(1).max(100).optional(),
    firstBookingOnly: z.boolean().optional(),
    newCustomerOnly: z.boolean().optional(),
    stackable: z.boolean().optional(),
    restorationPolicy: z.nativeEnum(CouponRestorationPolicy).optional(),
    eligibleListingIds: z.array(uuidSchema).max(100).optional(),
    eligibleOwnerIds: z.array(uuidSchema).max(100).optional(),
    eligibleVehicleTypes: z.array(z.nativeEnum(VehicleType)).max(10).optional(),
    eligibleCities: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    eligibleCustomerIds: z.array(uuidSchema).max(200).optional(),
    applicablePaymentPolicies: z.array(z.nativeEnum(PaymentPolicy)).max(5).optional(),
    validTimeStart: hhmmSchema.optional().nullable(),
    validTimeEnd: hhmmSchema.optional().nullable(),
    reason: z.string().trim().max(500).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.discountType === DiscountType.PERCENTAGE && val.discountValue !== undefined && val.discountValue > 10000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percentage discount in basis points cannot exceed 10000 (100%).',
      })
    }
  })

export const adminListCouponsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(CouponStatus).optional(),
  search: z.string().trim().max(100).optional(),
})

export const couponIdParamSchema = z.object({
  id: uuidSchema,
})

// ============================================================================
// REFERRALS
// ============================================================================

export const validateReferralBodySchema = z.object({
  code: z.string().trim().min(3).max(32),
})

export const updateReferralConfigBodySchema = z.object({
  isActive: z.boolean().optional(),
  referrerRewardType: z.enum(['LOYALTY_POINTS']).optional(),
  referrerRewardValue: z.number().int().min(0).max(100000).optional(),
  referredRewardType: z.enum(['LOYALTY_POINTS']).optional(),
  referredRewardValue: z.number().int().min(0).max(100000).optional(),
  minQualifyingBookingPaise: z.number().int().min(0).max(100000000).optional(),
  qualifyingBookingStatus: z.enum(['CONFIRMED', 'COMPLETED']).optional(),
  requirePaidBooking: z.boolean().optional(),
  maxReferralsPerCustomer: z.number().int().min(1).max(1000).optional(),
  referralExpiryDays: z.number().int().min(1).max(365).optional(),
  rewardExpiryDays: z.number().int().min(1).max(730).optional(),
  startsAt: isoDateTimeSchema.optional().nullable(),
  expiresAt: isoDateTimeSchema.optional().nullable(),
  reason: z.string().trim().max(500).optional(),
})

export const adminListReferralsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(ReferralStatus).optional(),
  referrerUserId: uuidSchema.optional(),
})

// ============================================================================
// LOYALTY
// ============================================================================

export const loyaltyTierSchema = z.object({
  name: z.string().trim().min(2).max(48),
  minLifetimePoints: z.number().int().min(0),
  bonusMultiplierBps: z.number().int().min(10000).max(50000).default(10000),
  perks: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
})

export const updateLoyaltyConfigBodySchema = z.object({
  isActive: z.boolean().optional(),
  pointsPer100Inr: z.number().int().min(0).max(10000).optional(),
  earnBasis: z.enum(['DISCOUNTED_AMOUNT', 'ORIGINAL_AMOUNT']).optional(),
  pointRedemptionValuePaise: z.number().int().min(0).max(10000).optional(),
  minPointsToRedeem: z.number().int().min(1).max(1000000).optional(),
  maxRedemptionPctBps: z.number().int().min(0).max(10000).optional(),
  pointsExpiryDays: z.number().int().min(1).max(1825).optional(),
  tiers: z.array(loyaltyTierSchema).max(10).optional(),
  reason: z.string().trim().max(500).optional(),
})

export const adminLoyaltyAdjustBodySchema = z.object({
  customerId: uuidSchema,
  pointsDelta: z.number().int().refine((v) => v !== 0, 'pointsDelta must be non-zero'),
  reason: z.string().trim().min(5).max(300),
})

export const previewLoyaltyRedemptionBodySchema = z.object({
  pointsToRedeem: z.number().int().positive(),
  payableAmountPaise: z.number().int().positive(),
})

// ============================================================================
// SUBSCRIPTIONS
// ============================================================================

export const createSubscriptionPlanBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[A-Za-z0-9_-]+$/, 'Plan code may only contain letters, numbers, hyphens, and underscores')
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().nullable(),
  monthlyPricePaise: z.number().int().min(0),
  annualPricePaise: z.number().int().min(0),
  currency: z.string().trim().length(3).default('INR').transform((v) => v.toUpperCase()),
  trialDays: z.number().int().min(0).max(365).default(0),
  gracePeriodDays: z.number().int().min(0).max(60).default(7),
  maxActiveListings: z.number().int().min(1).max(10000).optional().nullable(),
  analyticsAccess: z.boolean().default(true),
  advancedAiInsights: z.boolean().default(false),
  promotionsAllowed: z.boolean().default(false),
  maxActivePromotions: z.number().int().min(0).max(100).default(0),
  featuredListingSlots: z.number().int().min(0).max(100).default(0),
  commissionOverrideBps: z.number().int().min(0).max(5000).optional().nullable(),
  razorpayMonthlyPlanId: z.string().trim().max(80).optional().nullable(),
  razorpayAnnualPlanId: z.string().trim().max(80).optional().nullable(),
  isActive: z.boolean().default(false),
  effectiveFrom: isoDateTimeSchema.optional(),
  effectiveUntil: isoDateTimeSchema.optional().nullable(),
})

export const updateSubscriptionPlanBodySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  monthlyPricePaise: z.number().int().min(0).optional(),
  annualPricePaise: z.number().int().min(0).optional(),
  trialDays: z.number().int().min(0).max(365).optional(),
  gracePeriodDays: z.number().int().min(0).max(60).optional(),
  maxActiveListings: z.number().int().min(1).max(10000).optional().nullable(),
  analyticsAccess: z.boolean().optional(),
  advancedAiInsights: z.boolean().optional(),
  promotionsAllowed: z.boolean().optional(),
  maxActivePromotions: z.number().int().min(0).max(100).optional(),
  featuredListingSlots: z.number().int().min(0).max(100).optional(),
  commissionOverrideBps: z.number().int().min(0).max(5000).optional().nullable(),
  razorpayMonthlyPlanId: z.string().trim().max(80).optional().nullable(),
  razorpayAnnualPlanId: z.string().trim().max(80).optional().nullable(),
  isActive: z.boolean().optional(),
  effectiveUntil: isoDateTimeSchema.optional().nullable(),
  reason: z.string().trim().max(500).optional(),
})

export const subscriptionCheckoutBodySchema = z.object({
  planId: uuidSchema,
  billingInterval: z.nativeEnum(BillingInterval).default(BillingInterval.MONTHLY),
})

export const subscriptionVerifyBodySchema = z.object({
  subscriptionId: uuidSchema,
  razorpayPaymentId: z.string().trim().min(4).max(100),
  razorpaySignature: z.string().trim().min(16).max(256),
  razorpayOrderId: z.string().trim().min(4).max(100).optional(),
  razorpaySubscriptionId: z.string().trim().min(4).max(100).optional(),
})

export const subscriptionChangePlanBodySchema = z.object({
  planId: uuidSchema,
  billingInterval: z.nativeEnum(BillingInterval).optional(),
})

export const subscriptionCancelBodySchema = z.object({
  cancelAtPeriodEnd: z.boolean().default(true),
  reason: z.string().trim().max(500).optional(),
})

export const adminListSubscriptionsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(SubscriptionStatus).optional(),
  planId: uuidSchema.optional(),
})

// ============================================================================
// COMMISSIONS (EXTENDED)
// ============================================================================

export const upsertScopedCommissionBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    commissionPercentBps: z.number().int().min(0).max(5000).default(0),
    fixedFeePaise: z.number().int().min(0).max(1000000).default(0),
    appliesToPolicy: z.nativeEnum(PaymentPolicy).optional().nullable(),
    ownerId: uuidSchema.optional().nullable(),
    subscriptionPlanId: uuidSchema.optional().nullable(),
    listingId: uuidSchema.optional().nullable(),
    effectiveFrom: isoDateTimeSchema.optional(),
    effectiveTo: isoDateTimeSchema.optional().nullable(),
    isActive: z.boolean().default(true),
    notes: z.string().trim().max(500).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const scopeCount = [val.ownerId, val.subscriptionPlanId, val.listingId].filter(Boolean).length
    if (scopeCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ownerId'],
        message: 'Specify at most one override scope (ownerId, subscriptionPlanId, or listingId).',
      })
    }
  })

// ============================================================================
// OWNER PROMOTIONAL CAMPAIGNS
// ============================================================================

export const createOwnerPromotionBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional().nullable(),
    eligibleListingIds: z.array(uuidSchema).min(1).max(50),
    discountType: z.nativeEnum(DiscountType),
    discountValue: z.number().int().positive(),
    minBookingDurationMinutes: z.number().int().min(15).max(10080).default(60),
    maxDiscountPaise: z.number().int().positive().optional().nullable(),
    applicableVehicleTypes: z.array(z.nativeEnum(VehicleType)).max(10).default([]),
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema,
    usageLimit: z.number().int().positive().optional().nullable(),
    budgetCapPaise: z.number().int().positive().optional().nullable(),
    stackableWithCoupons: z.boolean().default(false),
    activateImmediately: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (new Date(val.endsAt) <= new Date(val.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'Promotion end date must be after start date.',
      })
    }
    if (val.discountType === DiscountType.PERCENTAGE && val.discountValue > 8000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Owner promotion percentage cannot exceed 8000 bps (80%).',
      })
    }
  })

export const updateOwnerPromotionBodySchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  discountType: z.nativeEnum(DiscountType).optional(),
  discountValue: z.number().int().positive().optional(),
  minBookingDurationMinutes: z.number().int().min(15).max(10080).optional(),
  maxDiscountPaise: z.number().int().positive().optional().nullable(),
  applicableVehicleTypes: z.array(z.nativeEnum(VehicleType)).max(10).optional(),
  startsAt: isoDateTimeSchema.optional(),
  endsAt: isoDateTimeSchema.optional(),
  usageLimit: z.number().int().positive().optional().nullable(),
  budgetCapPaise: z.number().int().positive().optional().nullable(),
  stackableWithCoupons: z.boolean().optional(),
  status: z
    .enum([
      PromotionCampaignStatus.DRAFT,
      PromotionCampaignStatus.SCHEDULED,
      PromotionCampaignStatus.ACTIVE,
      PromotionCampaignStatus.PAUSED,
      PromotionCampaignStatus.ENDED,
    ])
    .optional(),
})

export const adminDisablePromotionBodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
})

export const adminListPromotionsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(PromotionCampaignStatus).optional(),
  ownerId: uuidSchema.optional(),
})

// ============================================================================
// FEATURED LISTINGS
// ============================================================================

export const createFeaturedPackageBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(48)
    .regex(/^[A-Za-z0-9_-]+$/)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1000).optional().nullable(),
  placementType: z.nativeEnum(FeaturedPlacementType),
  durationDays: z.number().int().min(1).max(365),
  pricePaise: z.number().int().min(0),
  currency: z.string().trim().length(3).default('INR').transform((v) => v.toUpperCase()),
  boostPriority: z.number().int().min(1).max(100).default(10),
  isActive: z.boolean().default(false),
})

export const updateFeaturedPackageBodySchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  durationDays: z.number().int().min(1).max(365).optional(),
  pricePaise: z.number().int().min(0).optional(),
  boostPriority: z.number().int().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
})

export const createFeaturedListingBodySchema = z.object({
  listingId: uuidSchema,
  packageId: uuidSchema,
  targetCity: z.string().trim().max(120).optional().nullable(),
  startsAt: isoDateTimeSchema.optional(),
  useSubscriptionEntitlement: z.boolean().default(false),
})

export const verifyFeaturedPaymentBodySchema = z.object({
  featuredListingId: uuidSchema,
  razorpayOrderId: z.string().trim().min(4).max(100),
  razorpayPaymentId: z.string().trim().min(4).max(100),
  razorpaySignature: z.string().trim().min(16).max(256),
})

export const adminModerateFeaturedBodySchema = z.object({
  action: z.enum(['PAUSE', 'RESUME', 'TERMINATE']),
  reason: z.string().trim().min(5).max(500),
})

export const adminListFeaturedQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(FeaturedListingStatus).optional(),
  ownerId: uuidSchema.optional(),
})

// ============================================================================
// ADMIN GROWTH CAMPAIGNS
// ============================================================================

export const createGrowthCampaignBodySchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(1000).optional().nullable(),
    campaignType: z.nativeEnum(GrowthCampaignType),
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema,
    budgetCapPaise: z.number().int().min(0).default(0),
    targetAudience: z
      .object({
        roles: z.array(z.enum(['CUSTOMER', 'OWNER'])).optional(),
        cities: z.array(z.string().trim().max(120)).optional(),
        minBookings: z.number().int().min(0).optional(),
        maxBookings: z.number().int().min(0).optional(),
      })
      .default({}),
    linkedCouponId: uuidSchema.optional().nullable(),
    linkedConfig: z.record(z.string(), z.unknown()).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (new Date(val.endsAt) <= new Date(val.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'Campaign end date must be after start date.',
      })
    }
  })

export const updateGrowthCampaignBodySchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  startsAt: isoDateTimeSchema.optional(),
  endsAt: isoDateTimeSchema.optional(),
  budgetCapPaise: z.number().int().min(0).optional(),
  targetAudience: z
    .object({
      roles: z.array(z.enum(['CUSTOMER', 'OWNER'])).optional(),
      cities: z.array(z.string().trim().max(120)).optional(),
      minBookings: z.number().int().min(0).optional(),
      maxBookings: z.number().int().min(0).optional(),
    })
    .optional(),
  linkedCouponId: uuidSchema.optional().nullable(),
  linkedConfig: z.record(z.string(), z.unknown()).optional().nullable(),
  reason: z.string().trim().max(500).optional(),
})

export const growthCampaignTransitionBodySchema = z.object({
  status: z.nativeEnum(GrowthCampaignStatus),
  notifyEligibleUsers: z.boolean().default(false),
  reason: z.string().trim().max(500).optional(),
})

export const adminListCampaignsQuerySchema = paginationQuerySchema.extend({
  status: z.nativeEnum(GrowthCampaignStatus).optional(),
  campaignType: z.nativeEnum(GrowthCampaignType).optional(),
})

// ============================================================================
// GROWTH ANALYTICS
// ============================================================================

export const growthAnalyticsQuerySchema = z.object({
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateFrom must be YYYY-MM-DD')
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateTo must be YYYY-MM-DD')
    .optional(),
  city: z.string().trim().max(120).optional(),
  format: z.enum(['json', 'csv']).default('json'),
})

export const notificationPreferencesBodySchema = z.object({
  marketingEmailsEnabled: z.boolean().optional(),
  promotionalAlertsEnabled: z.boolean().optional(),
  subscriptionAlertsEnabled: z.boolean().optional(),
  campaignEmailsEnabled: z.boolean().optional(),
})
