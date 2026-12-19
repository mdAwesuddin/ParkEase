import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import { createCorsOptions } from './config/cors.js'
import { env as defaultEnv, type AppEnv } from './config/env.js'
import { prisma as defaultPrisma } from './config/prisma.js'
import {
  createAuthenticateMiddleware,
  createOptionalAuthenticateMiddleware,
} from './middlewares/authenticate.js'
import { createAuthorizeMiddleware } from './middlewares/authorize.js'
import { createCsrfProtectionMiddleware } from './middlewares/csrfProtection.js'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js'
import {
  createAIRateLimiter,
  createAdminRateLimiter,
  createBookingCreateRateLimiter,
  createBookingVerifyRateLimiter,
  createGrowthRateLimiter,
  createOtpRateLimiters,
  createPaymentRateLimiter,
  createReportRateLimiter,
  createSearchRateLimiter,
  createSupportRateLimiter,
  type RateLimiterOverrides,
} from './middlewares/rateLimiters.js'
import { requestLogger } from './middlewares/requestLogger.js'
import { createAdminRouter } from './modules/admin/admin.routes.js'
import { AIAdminAnalyticsService } from './modules/ai/ai.admin-analytics.service.js'
import { AIAssistantService } from './modules/ai/ai.assistant.service.js'
import { AIController } from './modules/ai/ai.controller.js'
import { AIGuardrailService } from './modules/ai/ai.guardrails.js'
import { AIListingWriterService } from './modules/ai/ai.listing-writer.service.js'
import { AIOwnerAnalyticsService } from './modules/ai/ai.owner-analytics.service.js'
import { AIPromptService } from './modules/ai/ai.prompts.js'
import { AIProviderRegistry, type AIProvider } from './modules/ai/ai.provider.js'
import { AIRecommendationService } from './modules/ai/ai.recommendation.service.js'
import {
  createAIRouter,
  createAdminAIRouter,
  createOwnerAIRouter,
} from './modules/ai/ai.routes.js'
import { AIParkingSearchService } from './modules/ai/ai.search.service.js'
import { AIService } from './modules/ai/ai.service.js'
import { AIUsageService } from './modules/ai/ai.usage.service.js'
import { AuthController } from './modules/auth/auth.controller.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { AuthService } from './modules/auth/auth.service.js'
import { AvailabilityService } from './modules/bookings/availability.service.js'
import { BookingService } from './modules/bookings/booking.service.js'
import {
  createAdminBookingsRouter,
  createCustomerBookingsRouter,
  createOwnerBookingsRouter,
  createParkingBookingPublicRouter,
} from './modules/bookings/bookings.routes.js'
import {
  RazorpayPaymentGatewayProvider,
  type PaymentGatewayProvider,
} from './modules/bookings/payment.provider.js'
import { BookingPricingService } from './modules/bookings/pricing.service.js'
import { QrCredentialService } from './modules/bookings/qr.service.js'
import { NodemailerSmtpProvider } from './modules/email/email.provider.js'
import { EmailService } from './modules/email/email.service.js'
import {
  NominatimGeocodingProvider,
  type GeocodingProvider,
} from './modules/geocoding/geocoding.provider.js'
import { CampaignService } from './modules/growth/campaign.service.js'
import { CommissionService } from './modules/growth/commission.service.js'
import { CouponService } from './modules/growth/coupon.service.js'
import { FeaturedListingService } from './modules/growth/featuredListing.service.js'
import { GrowthController } from './modules/growth/growth.controller.js'
import {
  createAdminGrowthRouter,
  createOwnerGrowthRouter,
  createPublicAndCustomerGrowthRouter,
} from './modules/growth/growth.routes.js'
import { GrowthAnalyticsService } from './modules/growth/growthAnalytics.service.js'
import { LoyaltyService } from './modules/growth/loyalty.service.js'
import { MonetizationService } from './modules/growth/monetization.service.js'
import { PromotionService } from './modules/growth/promotion.service.js'
import { ReferralService } from './modules/growth/referral.service.js'
import { SubscriptionService } from './modules/growth/subscription.service.js'
import { RedisService } from './modules/infra/redis.service.js'
import {
  LocalDiskStorageProvider,
  S3MediaStorageProvider,
  type MediaStorageProvider,
} from './modules/media/media.storage.js'
import {
  LocalPrivateDiskStorageProvider,
  S3PrivateDocumentStorageProvider,
  type PrivateDocumentStorageProvider,
} from './modules/media/privateDocument.storage.js'
import { createOwnerListingsRouter } from './modules/owner-listings/ownerListings.routes.js'
import { OwnerListingsService } from './modules/owner-listings/ownerListings.service.js'
import { createOwnersRouter } from './modules/owners/owners.routes.js'
import { createParkingDiscoveryRouter } from './modules/parking/parkingDiscovery.routes.js'
import { ParkingDiscoveryService } from './modules/parking/parkingDiscovery.service.js'
import { OwnerEarningsAndRouteService } from './modules/payments/earnings.service.js'
import { PaymentService } from './modules/payments/payment.service.js'
import {
  createAdminPaymentsRouter,
  createBookingPaymentsSubRouter,
  createCustomerPaymentsRouter,
  createOwnerFinanceRouter,
  createPaymentObligationsRouter,
  createRazorpayWebhookRouter,
  createRefundsRouter,
} from './modules/payments/payments.routes.js'
import { PaymentReconciliationService } from './modules/payments/reconciliation.service.js'
import { RefundService } from './modules/payments/refund.service.js'
import { PaymentWebhookService } from './modules/payments/webhook.service.js'
import { RealtimeService } from './modules/realtime/socket.service.js'
import { JwtService } from './modules/sessions/jwt.service.js'
import { SessionService } from './modules/sessions/session.service.js'
import { AdminAuditService } from './modules/trust-ops/audit.service.js'
import { OwnerAndCustomerManagementService } from './modules/trust-ops/ownerManagement.service.js'
import { ReviewsAndReportsService } from './modules/trust-ops/reviewsAndReports.service.js'
import { OperationalRiskService } from './modules/trust-ops/risk.service.js'
import { SupportAndDisputesService } from './modules/trust-ops/supportAndDisputes.service.js'
import {
  createAdminTrustOpsRouter,
  createBookingDisputesSubRouter,
  createDisputesRouter,
  createReportsRouter,
  createReviewsRouter,
  createSupportRouter,
} from './modules/trust-ops/trustOps.routes.js'
import { createUsersRouter } from './modules/users/users.routes.js'

export interface CreateAppOptions {
  config?: AppEnv
  prisma?: PrismaClient
  emailService?: EmailService
  mediaStorage?: MediaStorageProvider
  privateDocumentStorage?: PrivateDocumentStorageProvider
  geocoder?: GeocodingProvider
  paymentProvider?: PaymentGatewayProvider
  aiProvider?: AIProvider
  realtimeService?: RealtimeService
  redisService?: RedisService
  isShuttingDown?: () => boolean
  rateLimits?: RateLimiterOverrides & {
    searchMax?: number
    bookingCreateMax?: number
    verifyMax?: number
    paymentMax?: number
    reportMax?: number
    supportMax?: number
    aiMax?: number
    growthMax?: number
    adminMax?: number
  }
}

export interface CreatedAppBundle {
  app: Express
  redisService: RedisService
  bookingService: BookingService
  paymentService: PaymentService
  refundService: RefundService
  earningsService: OwnerEarningsAndRouteService
  webhookService: PaymentWebhookService
  reconciliationService: PaymentReconciliationService
  paymentProvider: PaymentGatewayProvider
  realtimeService: RealtimeService
  jwtService: JwtService
  auditService: AdminAuditService
  riskService: OperationalRiskService
  ownerManagementService: OwnerAndCustomerManagementService
  reviewsAndReportsService: ReviewsAndReportsService
  supportAndDisputesService: SupportAndDisputesService
  aiService: AIService
  aiUsageService: AIUsageService
  aiAssistantService: AIAssistantService
  couponService: CouponService
  referralService: ReferralService
  loyaltyService: LoyaltyService
  subscriptionService: SubscriptionService
  commissionService: CommissionService
  promotionService: PromotionService
  featuredListingService: FeaturedListingService
  campaignService: CampaignService
  growthAnalyticsService: GrowthAnalyticsService
  monetizationService: MonetizationService
}

export function createAppWithServices(options: CreateAppOptions = {}): CreatedAppBundle {
  const config = options.config ?? defaultEnv
  const prisma = options.prisma ?? defaultPrisma
  const isShuttingDown = options.isShuttingDown ?? (() => false)
  const redisService = options.redisService ?? new RedisService(config)
  const emailService =
    options.emailService ?? new EmailService(new NodemailerSmtpProvider(config), redisService)
  const uploadRootDir = path.resolve(process.cwd(), config.UPLOAD_DIR)
  const mediaStorage: MediaStorageProvider =
    options.mediaStorage ??
    (config.STORAGE_PROVIDER === 's3'
      ? new S3MediaStorageProvider({
          region: config.S3_REGION,
          bucket: config.S3_PUBLIC_BUCKET,
          publicCdnUrl: config.S3_PUBLIC_CDN_URL || undefined,
          endpoint: config.S3_ENDPOINT || undefined,
          accessKeyId: config.S3_ACCESS_KEY_ID || undefined,
          secretAccessKey: config.S3_SECRET_ACCESS_KEY || undefined,
          forcePathStyle: config.S3_FORCE_PATH_STYLE,
        })
      : new LocalDiskStorageProvider(uploadRootDir, '/uploads'))
  const privateDocRootDir = path.resolve(process.cwd(), config.PRIVATE_UPLOAD_DIR)
  const privateDocumentStorage: PrivateDocumentStorageProvider =
    options.privateDocumentStorage ??
    (config.STORAGE_PROVIDER === 's3'
      ? new S3PrivateDocumentStorageProvider({
          region: config.S3_REGION,
          bucket: config.S3_PRIVATE_BUCKET,
          signedUrlTtlSeconds: config.S3_SIGNED_URL_TTL_SECONDS,
          endpoint: config.S3_ENDPOINT || undefined,
          accessKeyId: config.S3_ACCESS_KEY_ID || undefined,
          secretAccessKey: config.S3_SECRET_ACCESS_KEY || undefined,
          forcePathStyle: config.S3_FORCE_PATH_STYLE,
        })
      : new LocalPrivateDiskStorageProvider(privateDocRootDir))
  const geocoder =
    options.geocoder ??
    new NominatimGeocodingProvider({
      baseUrl: config.NOMINATIM_BASE_URL,
      userAgent: config.NOMINATIM_USER_AGENT,
      enabled: config.GEOCODER_PROVIDER !== 'disabled',
    })

  const jwtService = new JwtService(config)
  const sessionService = new SessionService(prisma, config)
  const authService = new AuthService({
    prisma,
    config,
    emailService,
    jwtService,
    sessionService,
  })
  const authController = new AuthController({
    authService,
    sessionService,
    config,
  })

  const ownerListingsService = new OwnerListingsService({
    prisma,
    storage: mediaStorage,
    maxImageSizeBytes: config.MAX_IMAGE_SIZE_BYTES,
    maxImagesPerListing: config.MAX_IMAGES_PER_LISTING,
  })

  const parkingDiscoveryService = new ParkingDiscoveryService({
    prisma,
    geocoder,
  })

  const realtimeService =
    options.realtimeService ?? new RealtimeService({ prisma, jwtService, config, redis: redisService })
  const availabilityService = new AvailabilityService({ prisma, config })
  const pricingService = new BookingPricingService()
  const paymentProvider = options.paymentProvider ?? new RazorpayPaymentGatewayProvider(config)
  const qrService = new QrCredentialService(config)

  const earningsService = new OwnerEarningsAndRouteService({
    prisma,
    config,
    paymentProvider,
    emailService,
    realtimeService,
  })

  const refundService = new RefundService({
    prisma,
    config,
    paymentProvider,
    earningsService,
    emailService,
    realtimeService,
  })

  const paymentService = new PaymentService({
    prisma,
    config,
    paymentProvider,
    availabilityService,
    qrService,
    earningsService,
    refundService,
    emailService,
    realtimeService,
  })

  const webhookService = new PaymentWebhookService({
    prisma,
    config,
    paymentProvider,
    paymentService,
    refundService,
    emailService,
    realtimeService,
  })

  const reconciliationService = new PaymentReconciliationService({
    prisma,
    config,
    paymentProvider,
    paymentService,
    refundService,
    webhookService,
    emailService,
  })

  const bookingService = new BookingService({
    prisma,
    config,
    availability: availabilityService,
    pricing: pricingService,
    paymentProvider,
    qrService,
    emailService,
    realtimeService,
    refundService,
    earningsService,
  })

  // Phase 6 – Marketplace Trust & Operations Services
  const auditService = new AdminAuditService(prisma)
  const riskService = new OperationalRiskService({
    prisma,
    config,
    audit: auditService,
    emailService,
  })
  const ownerManagementService = new OwnerAndCustomerManagementService({
    prisma,
    config,
    privateStorage: privateDocumentStorage,
    audit: auditService,
    emailService,
    realtimeService,
  })
  const reviewsAndReportsService = new ReviewsAndReportsService({
    prisma,
    config,
    audit: auditService,
    riskService,
    emailService,
    realtimeService,
  })
  const supportAndDisputesService = new SupportAndDisputesService({
    prisma,
    config,
    privateStorage: privateDocumentStorage,
    refundService,
    audit: auditService,
    emailService,
    realtimeService,
  })

  // Phase 7 – AI & Smart Parking Services
  const aiProviderRegistry = new AIProviderRegistry(config, options.aiProvider)
  const aiGuardrailService = new AIGuardrailService()
  const aiPromptService = new AIPromptService()
  const aiUsageService = new AIUsageService({
    prisma,
    config,
    audit: auditService,
    redis: redisService,
  })
  const aiService = new AIService({
    config,
    registry: aiProviderRegistry,
    usage: aiUsageService,
    guardrails: aiGuardrailService,
  })
  const aiSearchService = new AIParkingSearchService({
    prisma,
    aiService,
    promptService: aiPromptService,
    discoveryService: parkingDiscoveryService,
    availabilityService,
    pricingService,
  })
  const aiRecommendationService = new AIRecommendationService({
    prisma,
    aiService,
    discoveryService: parkingDiscoveryService,
    availabilityService,
    pricingService,
  })
  const aiAssistantService = new AIAssistantService({
    prisma,
    aiService,
    promptService: aiPromptService,
    discoveryService: parkingDiscoveryService,
    pricingService,
    supportService: supportAndDisputesService,
  })
  const aiListingWriterService = new AIListingWriterService({
    aiService,
    promptService: aiPromptService,
  })
  const aiOwnerAnalyticsService = new AIOwnerAnalyticsService({
    prisma,
    aiService,
    promptService: aiPromptService,
  })
  const aiAdminAnalyticsService = new AIAdminAnalyticsService({
    prisma,
    aiService,
    promptService: aiPromptService,
    riskService,
    auditService,
  })
  const aiController = new AIController({
    aiService,
    usageService: aiUsageService,
    searchService: aiSearchService,
    recommendationService: aiRecommendationService,
    assistantService: aiAssistantService,
    listingWriterService: aiListingWriterService,
    ownerAnalyticsService: aiOwnerAnalyticsService,
    adminAnalyticsService: aiAdminAnalyticsService,
  })

  // Phase 8 – Growth & Monetization Services
  const couponService = new CouponService({
    prisma,
    audit: auditService,
    riskService,
  })
  const loyaltyService = new LoyaltyService({
    prisma,
    audit: auditService,
    emailService,
    realtimeService,
  })
  const referralService = new ReferralService({
    prisma,
    config,
    loyaltyService,
    audit: auditService,
    riskService,
    emailService,
    realtimeService,
  })
  const subscriptionService = new SubscriptionService({
    prisma,
    paymentProvider,
    audit: auditService,
    emailService,
    realtimeService,
  })
  const commissionService = new CommissionService({
    prisma,
    audit: auditService,
  })
  const promotionService = new PromotionService({
    prisma,
    audit: auditService,
  })
  const featuredListingService = new FeaturedListingService({
    prisma,
    paymentProvider,
    audit: auditService,
    realtimeService,
  })
  const campaignService = new CampaignService({
    prisma,
    audit: auditService,
    emailService,
    realtimeService,
  })
  const growthAnalyticsService = new GrowthAnalyticsService({ prisma })
  const monetizationService = new MonetizationService({
    coupons: couponService,
    promotions: promotionService,
    loyalty: loyaltyService,
    referrals: referralService,
  })

  // Connect Phase 8 monetization hooks into Phase 2–5 services
  authService.setReferralService(referralService)
  ownerListingsService.setSubscriptionService(subscriptionService)
  parkingDiscoveryService.setFeaturedListingService(featuredListingService)
  bookingService.setMonetizationService(monetizationService)
  paymentService.setMonetizationService(monetizationService)
  refundService.setMonetizationService(monetizationService)
  webhookService.setSubscriptionService(subscriptionService)

  const growthController = new GrowthController({
    prisma,
    config,
    pricingService,
    couponService,
    referralService,
    loyaltyService,
    subscriptionService,
    commissionService,
    promotionService,
    featuredService: featuredListingService,
    campaignService,
    analyticsService: growthAnalyticsService,
  })

  const authenticate = createAuthenticateMiddleware(jwtService)
  const optionalAuthenticate = createOptionalAuthenticateMiddleware(jwtService)
  const authorize = createAuthorizeMiddleware(prisma)
  const authorizeRoles = (roles: Parameters<typeof authorize>) => authorize(...roles)
  const csrfProtection = createCsrfProtectionMiddleware(config)
  const { otpIpLimiter, otpEmailLimiter } = createOtpRateLimiters(
    config,
    options.rateLimits,
    redisService,
  )
  const searchRateLimiter = createSearchRateLimiter(config, options.rateLimits, redisService)
  const bookingCreateRateLimiter = createBookingCreateRateLimiter(
    config,
    options.rateLimits,
    redisService,
  )
  const bookingVerifyRateLimiter = createBookingVerifyRateLimiter(
    config,
    options.rateLimits,
    redisService,
  )
  const paymentRateLimiter = createPaymentRateLimiter(config, options.rateLimits, redisService)
  const reportRateLimiter = createReportRateLimiter(config, options.rateLimits, redisService)
  const supportRateLimiter = createSupportRateLimiter(config, options.rateLimits, redisService)
  const aiRateLimiter = createAIRateLimiter(config, options.rateLimits, redisService)
  const growthRateLimiter = createGrowthRateLimiter(config, options.rateLimits, redisService)
  const adminRateLimiter = createAdminRateLimiter(config, options.rateLimits, redisService)

  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', config.TRUST_PROXY)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts:
        config.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: false }
          : false,
    }),
  )
  app.use(requestLogger)
  app.use(cors(createCorsOptions(config)))

  // CRITICAL SECURITY: Mount Razorpay raw-body webhook route BEFORE express.json()
  // so HMAC-SHA256 verification operates on exact unmodified raw request bytes.
  app.use('/api/v1/payments', createRazorpayWebhookRouter({ webhookService }))

  app.use(express.json({ limit: '256kb' }))
  app.use(cookieParser())

  // Serve ONLY local public listing images (/uploads) when STORAGE_PROVIDER=local.
  // In production (STORAGE_PROVIDER=s3), public media is delivered via S3/CloudFront
  // and private documents are NEVER exposed via express.static.
  if (config.STORAGE_PROVIDER === 'local') {
    app.use(
      '/uploads',
      express.static(mediaStorage.getRootDir(), {
        dotfiles: 'deny',
        index: false,
        maxAge: '1d',
        setHeaders: (res) => {
          res.setHeader('X-Content-Type-Options', 'nosniff')
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
        },
      }),
    )
  }

  // Liveness probes (fast process check — does not hit external dependencies)
  const livenessHandler: express.RequestHandler = (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'alive',
        brand: 'Parqorbit',
        service: 'parqorbit-backend',
      },
    })
  }
  app.get('/health', livenessHandler)
  app.get('/health/live', livenessHandler)

  // Readiness probe (returns 503 during shutdown or when critical dependencies fail)
  app.get('/health/ready', async (_req, res) => {
    if (isShuttingDown()) {
      res.status(503).json({
        success: false,
        data: {
          status: 'shutting_down',
          service: 'parqorbit-backend',
        },
      })
      return
    }

    let dbStatus: 'connected' | 'disconnected' = 'disconnected'
    try {
      await prisma.$queryRaw`SELECT 1`
      dbStatus = 'connected'
    } catch {
      dbStatus = 'disconnected'
    }

    const redisHealth = await redisService.ping()
    const redisReady = !redisHealth.enabled || redisHealth.status === 'connected'
    const isReady = dbStatus === 'connected' && redisReady

    res.status(isReady ? 200 : 503).json({
      success: isReady,
      data: {
        status: isReady ? 'ready' : 'not_ready',
        brand: 'Parqorbit',
        service: 'parqorbit-backend',
        database: dbStatus,
        redis: redisHealth.status,
      },
    })
  })

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      if (isShuttingDown()) {
        res.status(503).json({
          success: false,
          data: { status: 'shutting_down', brand: 'Parqorbit', service: 'parqorbit-backend' },
        })
        return
      }
      await prisma.$queryRaw`SELECT 1`
      const redisHealth = await redisService.ping()
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          brand: 'Parqorbit',
          service: 'parqorbit-backend',
          database: 'connected',
          redis: redisHealth.status,
          paymentsEnabled: paymentProvider.isEnabled(),
          aiEnabled: config.AI_ENABLED,
        },
      })
    } catch (error) {
      next(error)
    }
  })

  app.use(
    '/api/v1/auth',
    createAuthRouter({
      controller: authController,
      authenticate,
      csrfProtection,
      otpIpLimiter,
      otpEmailLimiter,
    }),
  )

  app.use('/api/v1/users', createUsersRouter({ prisma, authenticate, authorize }))
  app.use(
    '/api/v1/owners',
    createOwnersRouter({
      prisma,
      authenticate,
      authorize,
      ownerManagementService,
      reviewsAndReportsService,
      maxDocumentBytes: config.MAX_PRIVATE_DOCUMENT_BYTES,
    }),
  )
  app.use(
    '/api/v1/owners',
    createOwnerFinanceRouter({
      earningsService,
      authenticate,
      authorize: authorizeRoles,
    }),
  )
  app.use(
    '/api/v1/owners',
    createOwnerBookingsRouter({
      service: bookingService,
      authenticate,
      authorize,
      verifyRateLimiter: bookingVerifyRateLimiter,
    }),
  )
  app.use(
    '/api/v1/owners',
    createOwnerAIRouter({
      controller: aiController,
      authenticate,
      authorize,
      aiRateLimiter,
    }),
  )
  app.use(
    '/api/v1/owners',
    createOwnerGrowthRouter({
      controller: growthController,
      authenticate,
      authorize,
      growthRateLimiter,
    }),
  )
  app.use(
    '/api/v1/owners/parking-listings',
    createOwnerListingsRouter({
      service: ownerListingsService,
      authenticate,
      authorize,
      maxImageSizeBytes: config.MAX_IMAGE_SIZE_BYTES,
    }),
  )

  // Mount Phase 4 availability/quote routes BEFORE GET /:id in parking discovery router
  app.use(
    '/api/v1/parking',
    createParkingBookingPublicRouter({
      service: bookingService,
      searchRateLimiter,
      optionalAuthenticate,
    }),
  )
  app.use(
    '/api/v1/parking',
    createParkingDiscoveryRouter({
      service: parkingDiscoveryService,
      searchRateLimiter,
    }),
  )

  // Mount booking-scoped payment & dispute sub-routers BEFORE generic /bookings/:id
  app.use(
    '/api/v1/bookings',
    createBookingPaymentsSubRouter({
      paymentService,
      authenticate,
      authorize: authorizeRoles,
      paymentRateLimiter,
    }),
  )
  app.use(
    '/api/v1/bookings',
    createBookingDisputesSubRouter({
      service: supportAndDisputesService,
      authenticate,
      authorize,
      supportRateLimiter,
    }),
  )
  app.use(
    '/api/v1/bookings',
    createCustomerBookingsRouter({
      service: bookingService,
      authenticate,
      authorize,
      bookingCreateRateLimiter,
    }),
  )

  // Phase 5 Payment, Obligation & Refund routes
  app.use(
    '/api/v1/payments',
    createCustomerPaymentsRouter({
      paymentService,
      refundService,
      authenticate,
      authorize: authorizeRoles,
      paymentRateLimiter,
    }),
  )
  app.use(
    '/api/v1/payment-obligations',
    createPaymentObligationsRouter({
      paymentService,
      authenticate,
      authorize: authorizeRoles,
      paymentRateLimiter,
    }),
  )
  app.use(
    '/api/v1/refunds',
    createRefundsRouter({
      refundService,
      authenticate,
      authorize: authorizeRoles,
    }),
  )

  // Phase 6 Reviews, Reports, Support Tickets & Disputes routes
  app.use(
    '/api/v1/reviews',
    createReviewsRouter({
      service: reviewsAndReportsService,
      authenticate,
      authorize,
    }),
  )
  app.use(
    '/api/v1/reports',
    createReportsRouter({
      service: reviewsAndReportsService,
      authenticate,
      authorize,
      reportRateLimiter,
    }),
  )
  app.use(
    '/api/v1/support',
    createSupportRouter({
      service: supportAndDisputesService,
      authenticate,
      authorize,
      supportRateLimiter,
      maxDocumentBytes: config.MAX_PRIVATE_DOCUMENT_BYTES,
    }),
  )
  app.use(
    '/api/v1/disputes',
    createDisputesRouter({
      service: supportAndDisputesService,
      authenticate,
      authorize,
      supportRateLimiter,
      maxDocumentBytes: config.MAX_PRIVATE_DOCUMENT_BYTES,
    }),
  )

  // Phase 7 AI & Smart Parking routes
  app.use(
    '/api/v1/ai',
    createAIRouter({
      controller: aiController,
      authenticate,
      optionalAuthenticate,
      authorize,
      aiRateLimiter,
    }),
  )

  // Phase 8 Public & Customer Growth, Monetization, SEO & Notification Preference routes
  app.use(
    '/api/v1',
    createPublicAndCustomerGrowthRouter({
      controller: growthController,
      authenticate,
      optionalAuthenticate,
      authorize,
      growthRateLimiter,
    }),
  )

  // Admin routers
  app.use(
    '/api/v1/admin',
    createAdminGrowthRouter({
      controller: growthController,
      authenticate,
      authorize,
    }),
  )
  app.use(
    '/api/v1/admin',
    createAdminAIRouter({
      controller: aiController,
      authenticate,
      authorize,
    }),
  )
  app.use(
    '/api/v1/admin',
    createAdminTrustOpsRouter({
      ownerManagementService,
      reviewsAndReportsService,
      supportAndDisputesService,
      auditService,
      riskService,
      authenticate,
      authorize,
    }),
  )
  app.use(
    '/api/v1/admin',
    createAdminPaymentsRouter({
      paymentService,
      refundService,
      earningsService,
      reconciliationService,
      webhookService,
      authenticate,
      authorize: authorizeRoles,
    }),
  )
  app.use(
    '/api/v1/admin',
    createAdminBookingsRouter({
      service: bookingService,
      authenticate,
      authorize,
    }),
  )
  app.use(
    '/api/v1/admin',
    createAdminRouter({
      prisma,
      authenticate,
      authorize,
      config,
      auditService,
      emailService,
      realtimeService,
      adminRateLimiter,
    }),
  )

  app.use(notFoundHandler)
  app.use(errorHandler)

  return {
    app,
    redisService,
    bookingService,
    paymentService,
    refundService,
    earningsService,
    webhookService,
    reconciliationService,
    paymentProvider,
    realtimeService,
    jwtService,
    auditService,
    riskService,
    ownerManagementService,
    reviewsAndReportsService,
    supportAndDisputesService,
    aiService,
    aiUsageService,
    aiAssistantService,
    couponService,
    referralService,
    loyaltyService,
    subscriptionService,
    commissionService,
    promotionService,
    featuredListingService,
    campaignService,
    growthAnalyticsService,
    monetizationService,
  }
}

export function createApp(options: CreateAppOptions = {}): Express {
  return createAppWithServices(options).app
}
