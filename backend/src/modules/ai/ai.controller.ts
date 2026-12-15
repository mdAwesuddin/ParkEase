import { Role } from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import type { z } from 'zod'
import { AppError } from '../../utils/AppError.js'
import type { AIAdminAnalyticsService } from './ai.admin-analytics.service.js'
import type { AIAssistantService } from './ai.assistant.service.js'
import type { AIListingWriterService } from './ai.listing-writer.service.js'
import type { AIOwnerAnalyticsService } from './ai.owner-analytics.service.js'
import type { AIRecommendationService } from './ai.recommendation.service.js'
import type { AIParkingSearchService } from './ai.search.service.js'
import type { AIService } from './ai.service.js'
import type { AIUsageService } from './ai.usage.service.js'
import type {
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

export class AIController {
  private readonly aiService: AIService
  private readonly usageService: AIUsageService
  private readonly searchService: AIParkingSearchService
  private readonly recommendationService: AIRecommendationService
  private readonly assistantService: AIAssistantService
  private readonly listingWriterService: AIListingWriterService
  private readonly ownerAnalyticsService: AIOwnerAnalyticsService
  private readonly adminAnalyticsService: AIAdminAnalyticsService

  constructor(deps: {
    aiService: AIService
    usageService: AIUsageService
    searchService: AIParkingSearchService
    recommendationService: AIRecommendationService
    assistantService: AIAssistantService
    listingWriterService: AIListingWriterService
    ownerAnalyticsService: AIOwnerAnalyticsService
    adminAnalyticsService: AIAdminAnalyticsService
  }) {
    this.aiService = deps.aiService
    this.usageService = deps.usageService
    this.searchService = deps.searchService
    this.recommendationService = deps.recommendationService
    this.assistantService = deps.assistantService
    this.listingWriterService = deps.listingWriterService
    this.ownerAnalyticsService = deps.ownerAnalyticsService
    this.adminAnalyticsService = deps.adminAnalyticsService
  }

  getStatus = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const status = await this.aiService.getPublicStatus()
      res.status(200).json({ success: true, data: status })
    } catch (error) {
      next(error)
    }
  }

  interpretSearch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof nlSearchInterpretBodySchema>
      const interpreted = await this.searchService.interpretQuery({
        query: body.query,
        latitude: body.latitude,
        longitude: body.longitude,
        userId: req.auth?.userId ?? null,
        userRole: req.auth?.roles[0] ?? null,
      })
      res.status(200).json({ success: true, data: { interpreted } })
    } catch (error) {
      next(error)
    }
  }

  executeSmartSearch = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof nlSearchExecuteBodySchema>
      const result = await this.searchService.executeSmartSearch({
        query: body.query,
        latitude: body.latitude,
        longitude: body.longitude,
        radiusKm: body.radiusKm,
        page: body.page,
        limit: body.limit,
        overrides: body.overrides,
        userId: req.auth?.userId ?? null,
        userRole: req.auth?.roles[0] ?? null,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  getRecommendations = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof recommendationsQuerySchema>
      const result = await this.recommendationService.getRecommendations({
        userId: req.auth?.userId ?? null,
        lat: query.lat,
        lng: query.lng,
        destination: query.destination,
        city: query.city,
        radiusKm: query.radiusKm,
        vehicleType: query.vehicleType,
        category: query.category,
        amenities: query.amenities,
        maxHourlyBudgetPaise: query.maxHourlyBudgetPaise,
        startTime: query.startTime,
        endTime: query.endTime,
        usePersonalization: query.usePersonalization,
        limit: query.limit,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  submitRecommendationFeedback = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof recommendationFeedbackBodySchema>
      const feedback = await this.recommendationService.recordFeedback({
        userId: req.auth?.userId ?? null,
        listingId: body.listingId,
        feature: body.feature,
        feedbackKind: body.feedbackKind,
        rankPosition: body.rankPosition,
        scoreSnapshot: body.scoreSnapshot,
        reason: body.reason,
      })
      res.status(201).json({ success: true, data: { feedback } })
    } catch (error) {
      next(error)
    }
  }

  getCustomerPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const preferences = await this.recommendationService.getCustomerPreferences(req.auth!.userId)
      res.status(200).json({ success: true, data: { preferences } })
    } catch (error) {
      next(error)
    }
  }

  updateCustomerPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof updateCustomerAIPreferencesSchema>
      const preferences = await this.recommendationService.updateCustomerPreferences(
        req.auth!.userId,
        body,
      )
      res.status(200).json({ success: true, data: { preferences } })
    } catch (error) {
      next(error)
    }
  }

  clearCustomerPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const preferences = await this.recommendationService.clearCustomerPreferences(req.auth!.userId)
      res.status(200).json({ success: true, data: { preferences } })
    } catch (error) {
      next(error)
    }
  }

  sendAssistantMessage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof assistantMessageBodySchema>
      const result = await this.assistantService.sendMessage({
        userId: req.auth?.userId ?? null,
        userRoles: req.auth?.roles,
        conversationId: body.conversationId,
        contextType: body.contextType,
        message: body.message,
        latitude: body.latitude,
        longitude: body.longitude,
        listingId: body.listingId,
        bookingId: body.bookingId,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  listAssistantConversations = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const conversations = await this.assistantService.listConversations(req.auth!.userId)
      res.status(200).json({ success: true, data: { conversations } })
    } catch (error) {
      next(error)
    }
  }

  getAssistantConversation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const conversation = await this.assistantService.getConversationById(
        req.auth!.userId,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: { conversation } })
    } catch (error) {
      next(error)
    }
  }

  deleteAssistantConversation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.assistantService.deleteConversation(
        req.auth!.userId,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  escalateAssistantConversation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof assistantEscalateBodySchema>
      const creatorRole = req.auth!.roles.includes(Role.OWNER) ? Role.OWNER : Role.CUSTOMER
      const result = await this.assistantService.escalateToSupportTicket({
        userId: req.auth!.userId,
        creatorRole,
        conversationId: String(req.params.id),
        category: body.category,
        priority: body.priority,
        subject: body.subject,
        userMessage: body.userMessage,
        bookingId: body.bookingId,
        includeConversationSummary: body.includeConversationSummary,
      })
      res.status(201).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  flagAssistantMessage = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof assistantFlagMessageSchema>
      const message = await this.assistantService.flagMessageAsIncorrect(
        req.auth!.userId,
        String(req.params.messageId),
        body.reason,
      )
      res.status(200).json({ success: true, data: { message } })
    } catch (error) {
      next(error)
    }
  }

  generateListingDescription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof listingWriterInputSchema>
      const draft = await this.listingWriterService.generateOrImprove({
        ownerId: req.auth!.userId,
        mode: 'generate',
        input: body,
      })
      res.status(200).json({ success: true, data: { draft } })
    } catch (error) {
      next(error)
    }
  }

  improveListingDescription = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof listingWriterInputSchema>
      if (!body.existingDescription || body.existingDescription.trim().length < 5) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'existingDescription (at least 5 characters) is required to improve a description.',
        )
      }
      const draft = await this.listingWriterService.generateOrImprove({
        ownerId: req.auth!.userId,
        mode: 'improve',
        input: body,
      })
      res.status(200).json({ success: true, data: { draft } })
    } catch (error) {
      next(error)
    }
  }

  getOwnerInsights = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof ownerInsightsQuerySchema>
      const insights = await this.ownerAnalyticsService.getOwnerInsights({
        ownerId: req.auth!.userId,
        listingId: query.listingId,
        days: query.days,
      })
      res.status(200).json({ success: true, data: insights })
    } catch (error) {
      next(error)
    }
  }

  getOwnerDemandForecast = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof ownerDemandForecastQuerySchema>
      const forecast = await this.ownerAnalyticsService.getDemandForecast({
        ownerId: req.auth!.userId,
        listingId: query.listingId,
        horizonDays: query.horizonDays,
      })
      res.status(200).json({ success: true, data: { forecast } })
    } catch (error) {
      next(error)
    }
  }

  getOwnerPricingRecommendations = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<
        typeof ownerPricingRecommendationQuerySchema
      >
      const data = await this.ownerAnalyticsService.getPricingRecommendations({
        ownerId: req.auth!.userId,
        listingId: query.listingId,
      })
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  }

  acceptPricingRecommendation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof acceptPricingRecommendationBodySchema>
      const result = await this.ownerAnalyticsService.acceptPricingRecommendation({
        ownerId: req.auth!.userId,
        recommendationId: String(req.params.id),
        appliedHourlyRatePaise: body.appliedHourlyRatePaise,
        note: body.note,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  dismissPricingRecommendation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof dismissPricingRecommendationBodySchema>
      const result = await this.ownerAnalyticsService.dismissPricingRecommendation({
        ownerId: req.auth!.userId,
        recommendationId: String(req.params.id),
        reason: body.reason,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  getAdminOperationalInsights = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof adminAIInsightsQuerySchema>
      const insights = await this.adminAnalyticsService.getAdminOperationalInsights({
        adminUserId: req.auth!.userId,
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        category: query.category,
      })

      if (query.export === 'csv') {
        const csv = this.adminAnalyticsService.exportOperationalInsightsCsv(insights)
        res.setHeader('Content-Type', 'text/csv; charset=utf-8')
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="parqorbit-operational-insights-${new Date().toISOString().slice(0, 10)}.csv"`,
        )
        res.status(200).send(csv)
        return
      }

      res.status(200).json({ success: true, data: insights })
    } catch (error) {
      next(error)
    }
  }

  getAdminAIUsage = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const query = res.locals.validatedQuery as z.infer<typeof adminAIUsageQuerySchema>
      const usage = await this.usageService.getUsageSummary({
        days: query.days,
        feature: query.feature,
      })
      res.status(200).json({ success: true, data: usage })
    } catch (error) {
      next(error)
    }
  }

  getAdminAISettings = async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const settings = await this.usageService.getEffectiveSettings()
      res.status(200).json({ success: true, data: { settings } })
    } catch (error) {
      next(error)
    }
  }

  updateAdminAISettings = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof adminUpdateAISettingsBodySchema>
      const settings = await this.usageService.updateSettings(req.auth!.userId, body)
      res.status(200).json({ success: true, data: { settings } })
    } catch (error) {
      next(error)
    }
  }

  runAdminAnomalyScan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as z.infer<typeof adminAnomalyScanBodySchema>
      const result = await this.adminAnalyticsService.runAnomalyScan({
        adminUserId: req.auth!.userId,
        windowDays: body.windowDays,
        includeAiRanking: body.includeAiRanking,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }
}
