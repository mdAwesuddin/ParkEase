import {
  AccountStatus,
  CouponStatus,
  ListingStatus,
  PaymentPolicy,
  type PrismaClient,
} from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { BookingPricingService } from '../bookings/pricing.service.js'
import { LISTING_FULL_INCLUDE, serializePublicListing } from '../parking/parking.validators.js'
import type { CampaignService } from './campaign.service.js'
import type { CommissionService } from './commission.service.js'
import type { CouponService } from './coupon.service.js'
import type { FeaturedListingService } from './featuredListing.service.js'
import {
  buildCsvDocument,
  type GrowthAnalyticsService,
} from './growthAnalytics.service.js'
import type { LoyaltyService } from './loyalty.service.js'
import type { PromotionService } from './promotion.service.js'
import type { ReferralService } from './referral.service.js'
import type { SubscriptionService } from './subscription.service.js'

function slugifyCity(city: string): string {
  return city
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export class GrowthController {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly pricingService: BookingPricingService
  private readonly couponService: CouponService
  private readonly referralService: ReferralService
  private readonly loyaltyService: LoyaltyService
  private readonly subscriptionService: SubscriptionService
  private readonly commissionService: CommissionService
  private readonly promotionService: PromotionService
  private readonly featuredService: FeaturedListingService
  private readonly campaignService: CampaignService
  private readonly analyticsService: GrowthAnalyticsService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    pricingService: BookingPricingService
    couponService: CouponService
    referralService: ReferralService
    loyaltyService: LoyaltyService
    subscriptionService: SubscriptionService
    commissionService: CommissionService
    promotionService: PromotionService
    featuredService: FeaturedListingService
    campaignService: CampaignService
    analyticsService: GrowthAnalyticsService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.pricingService = deps.pricingService
    this.couponService = deps.couponService
    this.referralService = deps.referralService
    this.loyaltyService = deps.loyaltyService
    this.subscriptionService = deps.subscriptionService
    this.commissionService = deps.commissionService
    this.promotionService = deps.promotionService
    this.featuredService = deps.featuredService
    this.campaignService = deps.campaignService
    this.analyticsService = deps.analyticsService
  }

  // ============================================================================
  // COUPONS
  // ============================================================================

  listAvailableCoupons = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        listingId?: string
        city?: string
        vehicleType?: never
      }
      const coupons = await this.couponService.listAvailableForCustomer({
        customerId: req.auth?.userId ?? null,
        listingId: q.listingId,
        city: q.city,
        vehicleType: q.vehicleType,
      })
      res.status(200).json({ success: true, data: { coupons } })
    } catch (error) {
      next(error)
    }
  }

  validateCoupon = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const customerId = req.auth!.userId
      const body = req.body as {
        code: string
        listingId: string
        vehicleType: never
        startTime: string
        endTime: string
        bookingAmountPaise?: number
        paymentPolicy?: PaymentPolicy
      }

      const listing = await this.prisma.parkingListing.findUnique({
        where: { id: body.listingId },
        include: { pricing: true },
      })
      if (!listing || listing.status !== ListingStatus.APPROVED) {
        throw new AppError(404, 'LISTING_NOT_BOOKABLE', 'Parking listing is not available.')
      }

      const startTime = new Date(body.startTime)
      const endTime = new Date(body.endTime)
      // Always compute authoritative subtotal on backend — never trust client bookingAmountPaise
      const quote = this.pricingService.calculateQuote({
        pricingRules: listing.pricing,
        policy: {
          currency: listing.currency,
          paymentPolicy: listing.paymentPolicy,
          gracePeriodMinutes: listing.gracePeriodMinutes,
          overtimeMultiplier: Number(listing.overtimeMultiplier),
          freeCancellationMinutes: listing.freeCancellationMinutes,
          bufferMinutes: listing.bufferMinutes,
        },
        vehicleType: body.vehicleType,
        startTime,
        endTime,
      })

      const evaluated = await this.couponService.evaluateCoupon({
        code: body.code,
        customerId,
        listingId: listing.id,
        ownerId: listing.ownerId,
        city: listing.city,
        vehicleType: body.vehicleType,
        paymentPolicy: body.paymentPolicy ?? listing.paymentPolicy,
        bookingAmountPaise: quote.baseAmountPaise,
        bookingStartTime: startTime,
      })

      res.status(200).json({
        success: true,
        data: {
          valid: true,
          coupon: evaluated,
          authoritativeBaseAmountPaise: quote.baseAmountPaise,
          finalAmountPaise: evaluated.finalAmountPaise,
        },
      })
    } catch (error) {
      next(error)
    }
  }

  adminListCoupons = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: CouponStatus
        search?: string
        page: number
        limit: number
      }
      const data = await this.couponService.adminListCoupons(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminCreateCoupon = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const coupon = await this.couponService.adminCreateCoupon(req.auth!.userId, req.body)
      res.status(201).json({ success: true, data: { coupon } })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateCoupon = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const coupon = await this.couponService.adminUpdateCoupon(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data: { coupon } })
    } catch (error) {
      next(error)
    }
  }

  adminActivateCoupon = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const coupon = await this.couponService.adminSetCouponStatus(
        req.auth!.userId,
        String(req.params.id),
        CouponStatus.ACTIVE,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      )
      res.status(200).json({ success: true, data: { coupon } })
    } catch (error) {
      next(error)
    }
  }

  adminDeactivateCoupon = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const coupon = await this.couponService.adminSetCouponStatus(
        req.auth!.userId,
        String(req.params.id),
        CouponStatus.PAUSED,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      )
      res.status(200).json({ success: true, data: { coupon } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // REFERRALS
  // ============================================================================

  getMyReferrals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.referralService.getCustomerReferralDashboard(req.auth!.userId)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  getMyReferralHistory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { page: number; limit: number }
      const data = await this.referralService.getCustomerReferralHistory(
        req.auth!.userId,
        q.page,
        q.limit,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  validateReferral = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.referralService.validateReferralCode(
        String(req.body.code),
        req.auth?.userId ?? null,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminListReferrals = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: never
        referrerUserId?: string
        page: number
        limit: number
      }
      const data = await this.referralService.adminGetReferrals(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateReferralConfig = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const config = await this.referralService.adminUpdateConfig(req.auth!.userId, req.body)
      res.status(200).json({ success: true, data: { config } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // LOYALTY
  // ============================================================================

  getMyLoyalty = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.loyaltyService.getCustomerSummary(req.auth!.userId)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  getMyLoyaltyTransactions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { page: number; limit: number }
      const data = await this.loyaltyService.listCustomerTransactions(
        req.auth!.userId,
        q.page,
        q.limit,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  previewLoyaltyRedemption = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.loyaltyService.evaluateRedemption({
        customerId: req.auth!.userId,
        pointsToRedeem: req.body.pointsToRedeem,
        payableAmountPaise: req.body.payableAmountPaise,
      })
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminGetLoyalty = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { page: number; limit: number }
      const data = await this.loyaltyService.adminGetLoyaltyOverview(q.page, q.limit)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateLoyaltyConfig = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const config = await this.loyaltyService.adminUpdateConfig(req.auth!.userId, req.body)
      res.status(200).json({ success: true, data: { config } })
    } catch (error) {
      next(error)
    }
  }

  adminAdjustLoyalty = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const transaction = await this.loyaltyService.adminAdjustCustomerPoints(
        req.auth!.userId,
        req.body,
      )
      res.status(200).json({ success: true, data: { transaction } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // OWNER SUBSCRIPTIONS
  // ============================================================================

  listSubscriptionPlans = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const plans = await this.subscriptionService.listActivePlans()
      res.status(200).json({ success: true, data: { plans } })
    } catch (error) {
      next(error)
    }
  }

  getOwnerSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.subscriptionService.getOwnerCurrentSubscriptionAndUsage(
        req.auth!.userId,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  checkoutOwnerSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.subscriptionService.initiateSubscriptionCheckout(
        req.auth!.userId,
        req.body,
      )
      res.status(201).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  verifyOwnerSubscriptionPayment = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.subscriptionService.verifySubscriptionPayment(
        req.auth!.userId,
        req.body,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  changeOwnerSubscriptionPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.subscriptionService.changeOwnerPlan(req.auth!.userId, req.body)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  cancelOwnerSubscription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subscription = await this.subscriptionService.cancelOwnerSubscription(
        req.auth!.userId,
        req.body,
      )
      res.status(200).json({ success: true, data: { subscription } })
    } catch (error) {
      next(error)
    }
  }

  getOwnerSubscriptionHistory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { page: number; limit: number }
      const data = await this.subscriptionService.getOwnerSubscriptionHistory(
        req.auth!.userId,
        q.page,
        q.limit,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminListSubscriptionPlans = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const plans = await this.subscriptionService.adminListPlans()
      res.status(200).json({ success: true, data: { plans } })
    } catch (error) {
      next(error)
    }
  }

  adminCreateSubscriptionPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const plan = await this.subscriptionService.adminCreatePlan(req.auth!.userId, req.body)
      res.status(201).json({ success: true, data: { plan } })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateSubscriptionPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const plan = await this.subscriptionService.adminUpdatePlan(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data: { plan } })
    } catch (error) {
      next(error)
    }
  }

  adminListSubscriptions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: never
        planId?: string
        page: number
        limit: number
      }
      const data = await this.subscriptionService.adminListSubscriptions(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // COMMISSIONS (SCOPED MONETIZATION)
  // ============================================================================

  adminListScopedCommissions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.commissionService.listScopedCommissions()
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminCreateScopedCommission = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const config = await this.commissionService.createScopedCommission(
        req.auth!.userId,
        req.body,
      )
      res.status(201).json({ success: true, data: { config } })
    } catch (error) {
      next(error)
    }
  }

  adminToggleScopedCommission = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const config = await this.commissionService.toggleCommissionActive(
        req.auth!.userId,
        String(req.params.id),
        Boolean(req.body?.isActive),
        typeof req.body?.reason === 'string' ? req.body.reason : undefined,
      )
      res.status(200).json({ success: true, data: { config } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // OWNER PROMOTIONAL CAMPAIGNS
  // ============================================================================

  listOwnerPromotions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const promotions = await this.promotionService.listOwnerPromotions(req.auth!.userId)
      res.status(200).json({ success: true, data: { promotions } })
    } catch (error) {
      next(error)
    }
  }

  createOwnerPromotion = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const promotion = await this.promotionService.createOwnerPromotion(
        req.auth!.userId,
        req.body,
      )
      res.status(201).json({ success: true, data: { promotion } })
    } catch (error) {
      next(error)
    }
  }

  updateOwnerPromotion = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const promotion = await this.promotionService.updateOwnerPromotion(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data: { promotion } })
    } catch (error) {
      next(error)
    }
  }

  adminListPromotions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: never
        ownerId?: string
        page: number
        limit: number
      }
      const data = await this.promotionService.adminListPromotions(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminDisablePromotion = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const promotion = await this.promotionService.adminDisablePromotion(
        req.auth!.userId,
        String(req.params.id),
        String(req.body.reason),
      )
      res.status(200).json({ success: true, data: { promotion } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // FEATURED LISTINGS
  // ============================================================================

  listOwnerFeaturedListings = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.featuredService.listOwnerFeaturedListings(req.auth!.userId)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  createOwnerFeaturedListing = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.featuredService.createFeaturedListing(req.auth!.userId, req.body)
      res.status(201).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  verifyOwnerFeaturedPayment = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.featuredService.verifyFeaturedListingPayment(
        req.auth!.userId,
        req.body,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  recordFeaturedClick = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.featuredService.recordFeaturedClick(String(req.params.id))
      res.status(200).json({ success: true, data: { recorded: true } })
    } catch (error) {
      next(error)
    }
  }

  adminListFeaturedPackages = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const packages = await this.featuredService.adminListPackages()
      res.status(200).json({ success: true, data: { packages } })
    } catch (error) {
      next(error)
    }
  }

  adminCreateFeaturedPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pkg = await this.featuredService.adminCreatePackage(req.auth!.userId, req.body)
      res.status(201).json({ success: true, data: { package: pkg } })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateFeaturedPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const pkg = await this.featuredService.adminUpdatePackage(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data: { package: pkg } })
    } catch (error) {
      next(error)
    }
  }

  adminListFeaturedListings = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: never
        ownerId?: string
        page: number
        limit: number
      }
      const data = await this.featuredService.adminListFeaturedListings(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminModerateFeaturedListing = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const featuredListing = await this.featuredService.adminModerateFeaturedListing(
        req.auth!.userId,
        String(req.params.id),
        req.body.action,
        req.body.reason,
      )
      res.status(200).json({ success: true, data: { featuredListing } })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // ADMIN GROWTH CAMPAIGNS
  // ============================================================================

  listPublicActiveCampaigns = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const campaigns = await this.campaignService.listPublicActiveCampaigns()
      res.status(200).json({ success: true, data: { campaigns } })
    } catch (error) {
      next(error)
    }
  }

  adminListCampaigns = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        status?: never
        campaignType?: never
        page: number
        limit: number
      }
      const data = await this.campaignService.adminListCampaigns(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminCreateCampaign = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const campaign = await this.campaignService.adminCreateCampaign(req.auth!.userId, req.body)
      res.status(201).json({ success: true, data: { campaign } })
    } catch (error) {
      next(error)
    }
  }

  adminUpdateCampaign = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const campaign = await this.campaignService.adminUpdateCampaign(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data: { campaign } })
    } catch (error) {
      next(error)
    }
  }

  adminTransitionCampaign = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.campaignService.adminTransitionCampaign(
        req.auth!.userId,
        String(req.params.id),
        req.body,
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // GROWTH ANALYTICS
  // ============================================================================

  adminGrowthOverview = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as {
        dateFrom?: string
        dateTo?: string
        city?: string
        format: 'json' | 'csv'
      }
      const overview = await this.analyticsService.getAdminOverview(q)
      if (q.format === 'csv') {
        const csv = buildCsvDocument(
          ['Metric', 'Value'],
          [
            ['New Customers', overview.acquisition.newCustomerRegistrations],
            ['New Owners', overview.acquisition.newOwnerRegistrations],
            ['Referral Signups', overview.acquisition.referralRegistrations],
            ['Total Bookings', overview.bookings.totalBookings],
            ['Completed Bookings', overview.bookings.completedBookings],
            ['Cancellation Rate (%)', overview.bookings.cancellationRatePercent],
            ['Repeat Booking Rate (%)', overview.bookings.repeatBookingRatePercent],
            ['Captured Customer Payments (Paise)', overview.revenue.capturedCustomerPaymentsPaise],
            ['Processed Refunds (Paise)', overview.revenue.processedRefundsPaise],
            ['Refund-Adjusted Booking Volume (Paise)', overview.revenue.refundAdjustedBookingVolumePaise],
            ['Platform Commission Revenue (Paise)', overview.revenue.platformCommissionRevenuePaise],
            ['Subscription Revenue (Paise)', overview.revenue.subscriptionRevenuePaise],
            ['Featured Promotion Revenue (Paise)', overview.revenue.promotionFeaturedRevenuePaise],
            ['Total Platform Revenue (Paise)', overview.revenue.totalPlatformRevenuePaise],
            ['Owner Net Earnings (Paise)', overview.revenue.ownerNetEarningsPaise],
            ['Pending Payment Obligations (Paise)', overview.revenue.pendingPaymentObligationsPaise],
            ['Promotional Discounts Granted (Paise)', overview.revenue.promotionalDiscountsGrantedPaise],
            ['Active Subscriptions', overview.subscriptions.activeSubscriptions],
            ['Qualified Referrals', overview.referrals.qualifiedReferrals],
          ],
        )
        res.setHeader('Content-Type', 'text/csv; charset=utf-8')
        res.setHeader('Content-Disposition', 'attachment; filename="parqorbit-growth-overview.csv"')
        res.status(200).send(csv)
        return
      }
      res.status(200).json({ success: true, data: overview })
    } catch (error) {
      next(error)
    }
  }

  adminGrowthAcquisition = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { dateFrom?: string; dateTo?: string; city?: string }
      const data = await this.analyticsService.getAdminAcquisition(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminGrowthRevenue = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { dateFrom?: string; dateTo?: string; city?: string }
      const data = await this.analyticsService.getAdminRevenue(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminGrowthReferrals = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { dateFrom?: string; dateTo?: string; city?: string }
      const data = await this.analyticsService.getAdminReferrals(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  adminGrowthSubscriptions = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { dateFrom?: string; dateTo?: string; city?: string }
      const data = await this.analyticsService.getAdminSubscriptions(q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  ownerGrowthOverview = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const q = res.locals.validatedQuery as { dateFrom?: string; dateTo?: string; city?: string }
      const data = await this.analyticsService.getOwnerGrowthOverview(req.auth!.userId, q)
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // SEO DISCOVERY & SITEMAP (REAL APPROVED LISTINGS ONLY)
  // ============================================================================

  listSeoCities = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const grouped = await this.prisma.parkingListing.groupBy({
        by: ['city', 'state'],
        where: {
          status: ListingStatus.APPROVED,
          owner: { accountStatus: AccountStatus.ACTIVE },
        },
        _count: { _all: true },
        orderBy: { _count: { city: 'desc' } },
        take: 50,
      })

      const cities = grouped
        .filter((row) => row.city.trim().length > 0 && row._count._all > 0)
        .map((row) => ({
          city: row.city,
          state: row.state,
          slug: slugifyCity(row.city),
          approvedListingsCount: row._count._all,
        }))

      res.status(200).json({ success: true, data: { cities } })
    } catch (error) {
      next(error)
    }
  }

  getSeoCityPage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetSlug = String(req.params.citySlug ?? '').toLowerCase()
      const approvedListings = await this.prisma.parkingListing.findMany({
        where: {
          status: ListingStatus.APPROVED,
          owner: { accountStatus: AccountStatus.ACTIVE },
        },
        include: LISTING_FULL_INCLUDE,
        orderBy: { updatedAt: 'desc' },
        take: 200,
      })

      const matching = approvedListings.filter((l) => slugifyCity(l.city) === targetSlug)
      if (matching.length === 0) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'No approved parking listings are currently available for this location page.',
        )
      }

      const cityName = matching[0].city
      const stateName = matching[0].state
      const featuredMap = await this.featuredService.getActiveFeaturedMapForListings(
        matching.map((m) => m.id),
        cityName,
      )

      const serialized = matching
        .map((listing) => {
          const base = serializePublicListing(listing)
          const sponsor = featuredMap.get(listing.id)
          return {
            ...base,
            sponsorship: sponsor
              ? {
                  isSponsored: true,
                  badgeLabel: sponsor.badgeLabel,
                  placementType: sponsor.placementType,
                  featuredListingId: sponsor.featuredListingId,
                }
              : {
                  isSponsored: false,
                  badgeLabel: null,
                  placementType: null,
                  featuredListingId: null,
                },
          }
        })
        .sort((a, b) => Number(b.sponsorship.isSponsored) - Number(a.sponsorship.isSponsored))

      const minHourlyRatePaise = serialized.reduce<number | null>((min, l) => {
        const rate = l.startingHourlyRate
        if (rate === null || rate === undefined) return min
        const paise = Math.round(rate * 100)
        return min === null ? paise : Math.min(min, paise)
      }, null)

      res.status(200).json({
        success: true,
        data: {
          city: cityName,
          state: stateName,
          slug: targetSlug,
          canonicalPath: `/parking-in/${targetSlug}`,
          approvedListingsCount: serialized.length,
          minHourlyRatePaise,
          listings: serialized,
        },
      })
    } catch (error) {
      next(error)
    }
  }

  getDynamicSitemapXml = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const siteUrl = this.config.PUBLIC_SITE_URL.replace(/\/+$/, '')
      const [citiesRaw, listings] = await Promise.all([
        this.prisma.parkingListing.groupBy({
          by: ['city'],
          where: {
            status: ListingStatus.APPROVED,
            owner: { accountStatus: AccountStatus.ACTIVE },
          },
          _count: { _all: true },
        }),
        this.prisma.parkingListing.findMany({
          where: {
            status: ListingStatus.APPROVED,
            owner: { accountStatus: AccountStatus.ACTIVE },
          },
          select: { id: true, updatedAt: true },
          take: 500,
        }),
      ])

      const escapeXml = (input: string) =>
        input
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&apos;')

      const staticUrls = ['/', '/search', '/offers', '/parking-assistant']
      const urlsXml: string[] = []

      for (const p of staticUrls) {
        urlsXml.push(`  <url><loc>${escapeXml(`${siteUrl}${p}`)}</loc><changefreq>daily</changefreq></url>`)
      }
      for (const c of citiesRaw) {
        if (c._count._all > 0 && c.city.trim()) {
          urlsXml.push(
            `  <url><loc>${escapeXml(`${siteUrl}/parking-in/${encodeURIComponent(slugifyCity(c.city))}`)}</loc><changefreq>daily</changefreq></url>`,
          )
        }
      }
      for (const l of listings) {
        urlsXml.push(
          `  <url><loc>${escapeXml(`${siteUrl}/parking/${encodeURIComponent(l.id)}`)}</loc><lastmod>${escapeXml(l.updatedAt.toISOString())}</lastmod></url>`,
        )
      }

      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urlsXml,
        '</urlset>',
      ].join('\n')

      res.setHeader('Content-Type', 'application/xml; charset=utf-8')
      res.setHeader('Cache-Control', 'public, max-age=3600')
      res.status(200).send(xml)
    } catch (error) {
      next(error)
    }
  }

  // ============================================================================
  // USER NOTIFICATION PREFERENCES (OPT-OUT / CONSENT)
  // ============================================================================

  getNotificationPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.auth!.userId
      const [customerProfile, ownerProfile] = await Promise.all([
        this.prisma.customerProfile.findUnique({
          where: { userId },
          select: { marketingEmailsEnabled: true, promotionalAlertsEnabled: true },
        }),
        this.prisma.ownerProfile.findUnique({
          where: { userId },
          select: { subscriptionAlertsEnabled: true, campaignEmailsEnabled: true },
        }),
      ])

      res.status(200).json({
        success: true,
        data: {
          preferences: {
            marketingEmailsEnabled: customerProfile?.marketingEmailsEnabled ?? true,
            promotionalAlertsEnabled: customerProfile?.promotionalAlertsEnabled ?? true,
            subscriptionAlertsEnabled: ownerProfile?.subscriptionAlertsEnabled ?? true,
            campaignEmailsEnabled: ownerProfile?.campaignEmailsEnabled ?? true,
          },
        },
      })
    } catch (error) {
      next(error)
    }
  }

  updateNotificationPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.auth!.userId
      const body = req.body as {
        marketingEmailsEnabled?: boolean
        promotionalAlertsEnabled?: boolean
        subscriptionAlertsEnabled?: boolean
        campaignEmailsEnabled?: boolean
      }

      if (
        body.marketingEmailsEnabled !== undefined ||
        body.promotionalAlertsEnabled !== undefined
      ) {
        await this.prisma.customerProfile.updateMany({
          where: { userId },
          data: {
            ...(body.marketingEmailsEnabled !== undefined
              ? { marketingEmailsEnabled: body.marketingEmailsEnabled }
              : {}),
            ...(body.promotionalAlertsEnabled !== undefined
              ? { promotionalAlertsEnabled: body.promotionalAlertsEnabled }
              : {}),
          },
        })
      }

      if (
        body.subscriptionAlertsEnabled !== undefined ||
        body.campaignEmailsEnabled !== undefined
      ) {
        await this.prisma.ownerProfile.updateMany({
          where: { userId },
          data: {
            ...(body.subscriptionAlertsEnabled !== undefined
              ? { subscriptionAlertsEnabled: body.subscriptionAlertsEnabled }
              : {}),
            ...(body.campaignEmailsEnabled !== undefined
              ? { campaignEmailsEnabled: body.campaignEmailsEnabled }
              : {}),
          },
        })
      }

      return this.getNotificationPreferences(req, res, next)
    } catch (error) {
      next(error)
    }
  }
}
