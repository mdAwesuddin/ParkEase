import path from 'node:path'
import type { PrismaClient } from '@prisma/client'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import { createCorsOptions } from './config/cors.js'
import { env as defaultEnv, type AppEnv } from './config/env.js'
import { prisma as defaultPrisma } from './config/prisma.js'
import { createAuthenticateMiddleware } from './middlewares/authenticate.js'
import { createAuthorizeMiddleware } from './middlewares/authorize.js'
import { createCsrfProtectionMiddleware } from './middlewares/csrfProtection.js'
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js'
import {
  createBookingVerifyRateLimiter,
  createOtpRateLimiters,
  createPaymentRateLimiter,
  createSearchRateLimiter,
  type RateLimiterOverrides,
} from './middlewares/rateLimiters.js'
import { requestLogger } from './middlewares/requestLogger.js'
import { createAdminRouter } from './modules/admin/admin.routes.js'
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
import {
  LocalDiskStorageProvider,
  type MediaStorageProvider,
} from './modules/media/media.storage.js'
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
import { createUsersRouter } from './modules/users/users.routes.js'

export interface CreateAppOptions {
  config?: AppEnv
  prisma?: PrismaClient
  emailService?: EmailService
  mediaStorage?: MediaStorageProvider
  geocoder?: GeocodingProvider
  paymentProvider?: PaymentGatewayProvider
  realtimeService?: RealtimeService
  rateLimits?: RateLimiterOverrides & { searchMax?: number; verifyMax?: number; paymentMax?: number }
}

export interface CreatedAppBundle {
  app: Express
  bookingService: BookingService
  paymentService: PaymentService
  refundService: RefundService
  earningsService: OwnerEarningsAndRouteService
  webhookService: PaymentWebhookService
  reconciliationService: PaymentReconciliationService
  paymentProvider: PaymentGatewayProvider
  realtimeService: RealtimeService
  jwtService: JwtService
}

export function createAppWithServices(options: CreateAppOptions = {}): CreatedAppBundle {
  const config = options.config ?? defaultEnv
  const prisma = options.prisma ?? defaultPrisma
  const emailService = options.emailService ?? new EmailService(new NodemailerSmtpProvider(config))
  const uploadRootDir = path.resolve(process.cwd(), config.UPLOAD_DIR)
  const mediaStorage = options.mediaStorage ?? new LocalDiskStorageProvider(uploadRootDir, '/uploads')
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
    options.realtimeService ?? new RealtimeService({ prisma, jwtService, config })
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

  const authenticate = createAuthenticateMiddleware(jwtService)
  const authorize = createAuthorizeMiddleware(prisma)
  const authorizeRoles = (roles: Parameters<typeof authorize>) => authorize(...roles)
  const csrfProtection = createCsrfProtectionMiddleware(config)
  const { otpIpLimiter, otpEmailLimiter } = createOtpRateLimiters(config, options.rateLimits)
  const searchRateLimiter = createSearchRateLimiter(config, options.rateLimits)
  const bookingVerifyRateLimiter = createBookingVerifyRateLimiter(config, options.rateLimits)
  const paymentRateLimiter = createPaymentRateLimiter(config, options.rateLimits)

  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )
  app.use(requestLogger)
  app.use(cors(createCorsOptions(config)))

  // CRITICAL SECURITY: Mount Razorpay raw-body webhook route BEFORE express.json()
  // so HMAC-SHA256 verification operates on exact unmodified raw request bytes.
  app.use('/api/v1/payments', createRazorpayWebhookRouter({ webhookService }))

  app.use(express.json({ limit: '256kb' }))
  app.use(cookieParser())

  // Serve locally stored listing images safely with strict content-type sniffing protection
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

  app.get('/api/v1/health', async (_req, res, next) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          brand: 'Parqorbit',
          service: 'parqorbit-backend',
          database: 'connected',
          paymentsEnabled: paymentProvider.isEnabled(),
          paymentsMode: paymentProvider.getMode(),
          routeEnabled: paymentProvider.isRouteEnabled(),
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
  app.use('/api/v1/owners', createOwnersRouter({ prisma, authenticate, authorize }))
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
    }),
  )
  app.use(
    '/api/v1/parking',
    createParkingDiscoveryRouter({
      service: parkingDiscoveryService,
      searchRateLimiter,
    }),
  )

  // Mount booking-scoped payment order & payment history routes BEFORE generic /bookings/:id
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
    createCustomerBookingsRouter({
      service: bookingService,
      authenticate,
      authorize,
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
  app.use('/api/v1/admin', createAdminRouter({ prisma, authenticate, authorize }))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return {
    app,
    bookingService,
    paymentService,
    refundService,
    earningsService,
    webhookService,
    reconciliationService,
    paymentProvider,
    realtimeService,
    jwtService,
  }
}

export function createApp(options: CreateAppOptions = {}): Express {
  return createAppWithServices(options).app
}
