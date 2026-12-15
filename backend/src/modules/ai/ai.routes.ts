import { Role } from '@prisma/client'
import { Router, type RequestHandler } from 'express'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import type { AIController } from './ai.controller.js'
import {
  acceptPricingRecommendationBodySchema,
  adminAIInsightsQuerySchema,
  adminAIUsageQuerySchema,
  adminAnomalyScanBodySchema,
  adminUpdateAISettingsBodySchema,
  assistantEscalateBodySchema,
  assistantFlagMessageSchema,
  assistantMessageBodySchema,
  dismissPricingRecommendationBodySchema,
  listingWriterInputSchema,
  nlSearchExecuteBodySchema,
  nlSearchInterpretBodySchema,
  ownerDemandForecastQuerySchema,
  ownerInsightsQuerySchema,
  ownerPricingRecommendationQuerySchema,
  recommendationFeedbackBodySchema,
  recommendationsQuerySchema,
  updateCustomerAIPreferencesSchema,
} from './ai.validators.js'

export function createAIRouter(deps: {
  controller: AIController
  authenticate: RequestHandler
  optionalAuthenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  aiRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.get('/status', deps.controller.getStatus)

  // Natural-language parking search (public or personalized when signed in)
  router.post(
    '/search/interpret',
    deps.optionalAuthenticate,
    deps.aiRateLimiter,
    validateBody(nlSearchInterpretBodySchema),
    deps.controller.interpretSearch,
  )
  router.post(
    '/search',
    deps.optionalAuthenticate,
    deps.aiRateLimiter,
    validateBody(nlSearchExecuteBodySchema),
    deps.controller.executeSmartSearch,
  )

  // Intelligent parking recommendations & customer privacy controls
  router.get(
    '/recommendations',
    deps.optionalAuthenticate,
    validateQuery(recommendationsQuerySchema),
    deps.controller.getRecommendations,
  )
  router.post(
    '/recommendations/feedback',
    deps.optionalAuthenticate,
    validateBody(recommendationFeedbackBodySchema),
    deps.controller.submitRecommendationFeedback,
  )
  router.get(
    '/preferences',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    deps.controller.getCustomerPreferences,
  )
  router.patch(
    '/preferences',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateBody(updateCustomerAIPreferencesSchema),
    deps.controller.updateCustomerPreferences,
  )
  router.delete(
    '/preferences',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    deps.controller.clearCustomerPreferences,
  )

  // Parqorbit AI Parking & Support Assistant
  router.post(
    '/assistant/message',
    deps.optionalAuthenticate,
    deps.aiRateLimiter,
    validateBody(assistantMessageBodySchema),
    deps.controller.sendAssistantMessage,
  )
  router.get(
    '/assistant/conversations',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    deps.controller.listAssistantConversations,
  )
  router.get(
    '/assistant/conversations/:id',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    deps.controller.getAssistantConversation,
  )
  router.delete(
    '/assistant/conversations/:id',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    deps.controller.deleteAssistantConversation,
  )
  router.post(
    '/assistant/conversations/:id/escalate',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    validateBody(assistantEscalateBodySchema),
    deps.controller.escalateAssistantConversation,
  )
  router.post(
    '/assistant/messages/:messageId/flag',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    validateBody(assistantFlagMessageSchema),
    deps.controller.flagAssistantMessage,
  )

  // AI-Assisted Listing Creation (Owners only)
  router.post(
    '/listings/generate-description',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    deps.aiRateLimiter,
    validateBody(listingWriterInputSchema),
    deps.controller.generateListingDescription,
  )
  router.post(
    '/listings/improve-description',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    deps.aiRateLimiter,
    validateBody(listingWriterInputSchema),
    deps.controller.improveListingDescription,
  )

  return router
}

export function createOwnerAIRouter(deps: {
  controller: AIController
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  aiRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.get(
    '/insights',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateQuery(ownerInsightsQuerySchema),
    deps.controller.getOwnerInsights,
  )
  router.get(
    '/insights/demand',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateQuery(ownerDemandForecastQuerySchema),
    deps.controller.getOwnerDemandForecast,
  )
  router.get(
    '/insights/pricing-recommendations',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateQuery(ownerPricingRecommendationQuerySchema),
    deps.controller.getOwnerPricingRecommendations,
  )
  router.post(
    '/insights/pricing-recommendations/:id/accept',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateBody(acceptPricingRecommendationBodySchema),
    deps.controller.acceptPricingRecommendation,
  )
  router.post(
    '/insights/pricing-recommendations/:id/dismiss',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateBody(dismissPricingRecommendationBodySchema),
    deps.controller.dismissPricingRecommendation,
  )

  return router
}

export function createAdminAIRouter(deps: {
  controller: AIController
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
}): Router {
  const router = Router()

  router.get(
    '/ai-insights',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateQuery(adminAIInsightsQuerySchema),
    deps.controller.getAdminOperationalInsights,
  )
  router.get(
    '/operational-insights',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateQuery(adminAIInsightsQuerySchema),
    deps.controller.getAdminOperationalInsights,
  )
  router.get(
    '/ai-usage',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateQuery(adminAIUsageQuerySchema),
    deps.controller.getAdminAIUsage,
  )
  router.get(
    '/ai-settings',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    deps.controller.getAdminAISettings,
  )
  router.post(
    '/ai-settings',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateBody(adminUpdateAISettingsBodySchema),
    deps.controller.updateAdminAISettings,
  )
  router.post(
    '/anomalies/scan',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateBody(adminAnomalyScanBodySchema),
    deps.controller.runAdminAnomalyScan,
  )

  return router
}
