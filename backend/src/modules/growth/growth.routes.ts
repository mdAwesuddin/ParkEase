import { Role } from '@prisma/client'
import { Router, type RequestHandler } from 'express'
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.js'
import type { GrowthController } from './growth.controller.js'
import {
  adminDisablePromotionBodySchema,
  adminListCampaignsQuerySchema,
  adminListCouponsQuerySchema,
  adminListFeaturedQuerySchema,
  adminListPromotionsQuerySchema,
  adminListReferralsQuerySchema,
  adminListSubscriptionsQuerySchema,
  adminLoyaltyAdjustBodySchema,
  adminModerateFeaturedBodySchema,
  availableCouponsQuerySchema,
  couponIdParamSchema,
  createCouponBodySchema,
  createFeaturedListingBodySchema,
  createFeaturedPackageBodySchema,
  createGrowthCampaignBodySchema,
  createOwnerPromotionBodySchema,
  createSubscriptionPlanBodySchema,
  growthAnalyticsQuerySchema,
  growthCampaignTransitionBodySchema,
  notificationPreferencesBodySchema,
  paginationQuerySchema,
  previewLoyaltyRedemptionBodySchema,
  subscriptionCancelBodySchema,
  subscriptionChangePlanBodySchema,
  subscriptionCheckoutBodySchema,
  subscriptionVerifyBodySchema,
  updateCouponBodySchema,
  updateFeaturedPackageBodySchema,
  updateGrowthCampaignBodySchema,
  updateLoyaltyConfigBodySchema,
  updateOwnerPromotionBodySchema,
  updateReferralConfigBodySchema,
  updateSubscriptionPlanBodySchema,
  upsertScopedCommissionBodySchema,
  validateCouponBodySchema,
  validateReferralBodySchema,
  verifyFeaturedPaymentBodySchema,
} from './growth.validators.js'

type AuthorizeFn = (...roles: Role[]) => RequestHandler

export function createPublicAndCustomerGrowthRouter(deps: {
  controller: GrowthController
  authenticate: RequestHandler
  optionalAuthenticate: RequestHandler
  authorize: AuthorizeFn
  growthRateLimiter: RequestHandler
}): Router {
  const router = Router()

  // Coupons (Customer + Public discovery)
  router.get(
    '/coupons/available',
    deps.optionalAuthenticate,
    validateQuery(availableCouponsQuerySchema),
    deps.controller.listAvailableCoupons,
  )
  router.post(
    '/coupons/validate',
    deps.growthRateLimiter,
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateBody(validateCouponBodySchema),
    deps.controller.validateCoupon,
  )

  // Public active campaigns & featured click tracking
  router.get('/campaigns/active', deps.controller.listPublicActiveCampaigns)
  router.post(
    '/featured-listings/:id/click',
    deps.growthRateLimiter,
    validateParams(couponIdParamSchema),
    deps.controller.recordFeaturedClick,
  )

  // Referrals (Customer + public code validate)
  router.get(
    '/referrals/me',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    deps.controller.getMyReferrals,
  )
  router.get(
    '/referrals/history',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateQuery(paginationQuerySchema),
    deps.controller.getMyReferralHistory,
  )
  router.post(
    '/referrals/validate',
    deps.growthRateLimiter,
    deps.optionalAuthenticate,
    validateBody(validateReferralBodySchema),
    deps.controller.validateReferral,
  )

  // Loyalty (Customer)
  router.get(
    '/loyalty/me',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    deps.controller.getMyLoyalty,
  )
  router.get(
    '/loyalty/transactions',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateQuery(paginationQuerySchema),
    deps.controller.getMyLoyaltyTransactions,
  )
  router.post(
    '/loyalty/preview-redemption',
    deps.growthRateLimiter,
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateBody(previewLoyaltyRedemptionBodySchema),
    deps.controller.previewLoyaltyRedemption,
  )

  // Public subscription plans catalog
  router.get('/subscriptions/plans', deps.controller.listSubscriptionPlans)

  // SEO endpoints (real approved listings only)
  router.get('/seo/cities', deps.controller.listSeoCities)
  router.get('/seo/cities/:citySlug', deps.controller.getSeoCityPage)
  router.get('/seo/sitemap.xml', deps.controller.getDynamicSitemapXml)

  // User notification preferences (opt-out controls)
  router.get(
    '/users/notification-preferences',
    deps.authenticate,
    deps.controller.getNotificationPreferences,
  )
  router.patch(
    '/users/notification-preferences',
    deps.authenticate,
    validateBody(notificationPreferencesBodySchema),
    deps.controller.updateNotificationPreferences,
  )

  return router
}

export function createOwnerGrowthRouter(deps: {
  controller: GrowthController
  authenticate: RequestHandler
  authorize: AuthorizeFn
  growthRateLimiter: RequestHandler
}): Router {
  const router = Router()
  const ownerGuard = [deps.authenticate, deps.authorize(Role.OWNER)]

  // Owner Subscriptions
  router.get('/subscription', ...ownerGuard, deps.controller.getOwnerSubscription)
  router.post(
    '/subscription/checkout',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(subscriptionCheckoutBodySchema),
    deps.controller.checkoutOwnerSubscription,
  )
  router.post(
    '/subscription/verify',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(subscriptionVerifyBodySchema),
    deps.controller.verifyOwnerSubscriptionPayment,
  )
  router.post(
    '/subscription/change-plan',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(subscriptionChangePlanBodySchema),
    deps.controller.changeOwnerSubscriptionPlan,
  )
  router.post(
    '/subscription/cancel',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(subscriptionCancelBodySchema),
    deps.controller.cancelOwnerSubscription,
  )
  router.get(
    '/subscription/history',
    ...ownerGuard,
    validateQuery(paginationQuerySchema),
    deps.controller.getOwnerSubscriptionHistory,
  )

  // Owner Promotional Campaigns
  router.get('/promotions', ...ownerGuard, deps.controller.listOwnerPromotions)
  router.post(
    '/promotions',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(createOwnerPromotionBodySchema),
    deps.controller.createOwnerPromotion,
  )
  router.patch(
    '/promotions/:id',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateParams(couponIdParamSchema),
    validateBody(updateOwnerPromotionBodySchema),
    deps.controller.updateOwnerPromotion,
  )

  // Owner Featured Listings
  router.get('/featured-listings', ...ownerGuard, deps.controller.listOwnerFeaturedListings)
  router.post(
    '/featured-listings',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(createFeaturedListingBodySchema),
    deps.controller.createOwnerFeaturedListing,
  )
  router.post(
    '/featured-listings/verify',
    deps.growthRateLimiter,
    ...ownerGuard,
    validateBody(verifyFeaturedPaymentBodySchema),
    deps.controller.verifyOwnerFeaturedPayment,
  )

  // Owner Growth Overview
  router.get(
    '/growth/overview',
    ...ownerGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.ownerGrowthOverview,
  )

  return router
}

export function createAdminGrowthRouter(deps: {
  controller: GrowthController
  authenticate: RequestHandler
  authorize: AuthorizeFn
}): Router {
  const router = Router()
  const adminGuard = [deps.authenticate, deps.authorize(Role.ADMIN)]

  // Admin Coupons
  router.get(
    '/coupons',
    ...adminGuard,
    validateQuery(adminListCouponsQuerySchema),
    deps.controller.adminListCoupons,
  )
  router.post(
    '/coupons',
    ...adminGuard,
    validateBody(createCouponBodySchema),
    deps.controller.adminCreateCoupon,
  )
  router.patch(
    '/coupons/:id',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(updateCouponBodySchema),
    deps.controller.adminUpdateCoupon,
  )
  router.post(
    '/coupons/:id/activate',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    deps.controller.adminActivateCoupon,
  )
  router.post(
    '/coupons/:id/deactivate',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    deps.controller.adminDeactivateCoupon,
  )

  // Admin Referrals
  router.get(
    '/referrals',
    ...adminGuard,
    validateQuery(adminListReferralsQuerySchema),
    deps.controller.adminListReferrals,
  )
  router.patch(
    '/referrals/config',
    ...adminGuard,
    validateBody(updateReferralConfigBodySchema),
    deps.controller.adminUpdateReferralConfig,
  )

  // Admin Loyalty
  router.get(
    '/loyalty',
    ...adminGuard,
    validateQuery(paginationQuerySchema),
    deps.controller.adminGetLoyalty,
  )
  router.patch(
    '/loyalty/config',
    ...adminGuard,
    validateBody(updateLoyaltyConfigBodySchema),
    deps.controller.adminUpdateLoyaltyConfig,
  )
  router.post(
    '/loyalty/adjust',
    ...adminGuard,
    validateBody(adminLoyaltyAdjustBodySchema),
    deps.controller.adminAdjustLoyalty,
  )

  // Admin Subscription Plans & Subscriptions
  router.get('/subscriptions/plans', ...adminGuard, deps.controller.adminListSubscriptionPlans)
  router.post(
    '/subscriptions/plans',
    ...adminGuard,
    validateBody(createSubscriptionPlanBodySchema),
    deps.controller.adminCreateSubscriptionPlan,
  )
  router.patch(
    '/subscriptions/plans/:id',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(updateSubscriptionPlanBodySchema),
    deps.controller.adminUpdateSubscriptionPlan,
  )
  router.get(
    '/subscriptions',
    ...adminGuard,
    validateQuery(adminListSubscriptionsQuerySchema),
    deps.controller.adminListSubscriptions,
  )

  // Admin Scoped Commissions (Monetization)
  router.get(
    '/monetization/commissions',
    ...adminGuard,
    deps.controller.adminListScopedCommissions,
  )
  router.post(
    '/monetization/commissions',
    ...adminGuard,
    validateBody(upsertScopedCommissionBodySchema),
    deps.controller.adminCreateScopedCommission,
  )
  router.patch(
    '/monetization/commissions/:id/toggle',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    deps.controller.adminToggleScopedCommission,
  )

  // Admin Owner Promotions Moderation
  router.get(
    '/promotions',
    ...adminGuard,
    validateQuery(adminListPromotionsQuerySchema),
    deps.controller.adminListPromotions,
  )
  router.post(
    '/promotions/:id/disable',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(adminDisablePromotionBodySchema),
    deps.controller.adminDisablePromotion,
  )

  // Admin Featured Packages & Featured Listings Moderation
  router.get('/featured-packages', ...adminGuard, deps.controller.adminListFeaturedPackages)
  router.post(
    '/featured-packages',
    ...adminGuard,
    validateBody(createFeaturedPackageBodySchema),
    deps.controller.adminCreateFeaturedPackage,
  )
  router.patch(
    '/featured-packages/:id',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(updateFeaturedPackageBodySchema),
    deps.controller.adminUpdateFeaturedPackage,
  )
  router.get(
    '/featured-listings',
    ...adminGuard,
    validateQuery(adminListFeaturedQuerySchema),
    deps.controller.adminListFeaturedListings,
  )
  router.post(
    '/featured-listings/:id/moderate',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(adminModerateFeaturedBodySchema),
    deps.controller.adminModerateFeaturedListing,
  )

  // Admin Growth Campaigns
  router.get(
    '/campaigns',
    ...adminGuard,
    validateQuery(adminListCampaignsQuerySchema),
    deps.controller.adminListCampaigns,
  )
  router.post(
    '/campaigns',
    ...adminGuard,
    validateBody(createGrowthCampaignBodySchema),
    deps.controller.adminCreateCampaign,
  )
  router.patch(
    '/campaigns/:id',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(updateGrowthCampaignBodySchema),
    deps.controller.adminUpdateCampaign,
  )
  router.post(
    '/campaigns/:id/transition',
    ...adminGuard,
    validateParams(couponIdParamSchema),
    validateBody(growthCampaignTransitionBodySchema),
    deps.controller.adminTransitionCampaign,
  )

  // Admin Growth Analytics & BI
  router.get(
    '/growth/overview',
    ...adminGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.adminGrowthOverview,
  )
  router.get(
    '/growth/acquisition',
    ...adminGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.adminGrowthAcquisition,
  )
  router.get(
    '/growth/revenue',
    ...adminGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.adminGrowthRevenue,
  )
  router.get(
    '/growth/referrals',
    ...adminGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.adminGrowthReferrals,
  )
  router.get(
    '/growth/subscriptions',
    ...adminGuard,
    validateQuery(growthAnalyticsQuerySchema),
    deps.controller.adminGrowthSubscriptions,
  )

  return router
}
