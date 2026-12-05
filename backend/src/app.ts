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
  createOtpRateLimiters,
  createSearchRateLimiter,
  type RateLimiterOverrides,
} from './middlewares/rateLimiters.js'
import { requestLogger } from './middlewares/requestLogger.js'
import { createAdminRouter } from './modules/admin/admin.routes.js'
import { AuthController } from './modules/auth/auth.controller.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { AuthService } from './modules/auth/auth.service.js'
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
import { JwtService } from './modules/sessions/jwt.service.js'
import { SessionService } from './modules/sessions/session.service.js'
import { createUsersRouter } from './modules/users/users.routes.js'

export interface CreateAppOptions {
  config?: AppEnv
  prisma?: PrismaClient
  emailService?: EmailService
  mediaStorage?: MediaStorageProvider
  geocoder?: GeocodingProvider
  rateLimits?: RateLimiterOverrides & { searchMax?: number }
}

export function createApp(options: CreateAppOptions = {}): Express {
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

  const authenticate = createAuthenticateMiddleware(jwtService)
  const authorize = createAuthorizeMiddleware(prisma)
  const csrfProtection = createCsrfProtectionMiddleware(config)
  const { otpIpLimiter, otpEmailLimiter } = createOtpRateLimiters(config, options.rateLimits)
  const searchRateLimiter = createSearchRateLimiter(config, options.rateLimits)

  const app = express()
  app.disable('x-powered-by')
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  )
  app.use(requestLogger)
  app.use(cors(createCorsOptions(config)))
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
          service: 'parkease-backend',
          database: 'connected',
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
    '/api/v1/owners/parking-listings',
    createOwnerListingsRouter({
      service: ownerListingsService,
      authenticate,
      authorize,
      maxImageSizeBytes: config.MAX_IMAGE_SIZE_BYTES,
    }),
  )
  app.use(
    '/api/v1/parking',
    createParkingDiscoveryRouter({
      service: parkingDiscoveryService,
      searchRateLimiter,
    }),
  )
  app.use('/api/v1/admin', createAdminRouter({ prisma, authenticate, authorize }))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
