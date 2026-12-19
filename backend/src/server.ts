import http from 'node:http'
import { createAppWithServices } from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { DistributedJobRunner } from './modules/infra/jobRunner.service.js'
import { seedParkingAmenities } from './modules/parking/amenities.catalog.js'
import { logger } from './utils/logger.js'

let shuttingDown = false

const {
  app,
  redisService,
  bookingService,
  webhookService,
  reconciliationService,
  realtimeService,
  aiAssistantService,
  loyaltyService,
  subscriptionService,
  featuredListingService,
} = createAppWithServices({
  config: env,
  prisma,
  isShuttingDown: () => shuttingDown,
})

const httpServer = http.createServer(app)
httpServer.keepAliveTimeout = 65_000
httpServer.headersTimeout = 66_000
realtimeService.attach(httpServer)

const jobRunner = new DistributedJobRunner({ redis: redisService })

function registerBackgroundJobs(): void {
  if (!env.WORKERS_ENABLED) {
    logger.info('Background worker loops disabled via WORKERS_ENABLED=false')
    return
  }

  jobRunner.register({
    name: 'booking-hold-expiration',
    intervalMs: env.BOOKING_HOLD_SWEEP_INTERVAL_MS,
    handler: async () => {
      const count = await bookingService.expireStaleHolds()
      if (count > 0) {
        logger.info('Expired stale reservation holds', { count })
      }
    },
  })

  jobRunner.register({
    name: 'razorpay-webhook-processor',
    intervalMs: env.WEBHOOK_WORKER_INTERVAL_MS,
    handler: async () => {
      const count = await webhookService.processPendingWebhooks()
      if (count > 0) {
        logger.info('Processed queued Razorpay webhook events', { count })
      }
    },
  })

  jobRunner.register({
    name: 'payment-reconciliation',
    intervalMs: env.PAYMENT_RECONCILE_INTERVAL_MS,
    handler: async () => {
      const summary = await reconciliationService.runScheduledReconciliation()
      if (
        summary.paymentsChecked > 0 ||
        summary.refundsChecked > 0 ||
        summary.settlementsChecked > 0
      ) {
        logger.info('Scheduled payment reconciliation completed', summary)
      }
    },
  })

  jobRunner.register({
    name: 'ai-conversation-retention',
    intervalMs: 60 * 60 * 1000,
    handler: async () => {
      const count = await aiAssistantService.purgeExpiredConversations()
      if (count > 0) {
        logger.info('Purged expired AI conversations per retention policy', { count })
      }
    },
  })

  jobRunner.register({
    name: 'growth-lifecycle-sweep',
    intervalMs: env.GROWTH_SWEEP_INTERVAL_MS,
    handler: async () => {
      await Promise.allSettled([
        loyaltyService.expireDuePoints(),
        subscriptionService.sweepExpiredSubscriptions(),
        featuredListingService.expireElapsedFeaturedListings(),
      ])
    },
  })

  logger.info('Registered distributed background jobs', {
    jobs: jobRunner.getTelemetry().map((j) => j.name),
  })
}

async function bootstrap(): Promise<void> {
  if (redisService.isEnabled()) {
    const connected = await redisService.connect()
    if (connected) {
      await realtimeService.attachRedisAdapter()
    }
  }

  if (env.NODE_ENV === 'production') {
    logger.warn(
      'Private document malware scanner is currently using NoopDocumentScanner; attach an external AV scanner adapter for regulated production workloads.',
    )
  }

  // Ensure built-in structured amenities exist even on freshly migrated databases
  seedParkingAmenities(prisma).catch((error) => {
    logger.error('Failed to ensure default parking amenities on startup', {
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
    })
  })

  registerBackgroundJobs()

  httpServer.listen(env.PORT, env.HOST, () => {
    logger.info('Parqorbit backend server listening', {
      host: env.HOST,
      port: env.PORT,
      appEnv: env.APP_ENV,
      nodeEnv: env.NODE_ENV,
      storageProvider: env.STORAGE_PROVIDER,
      redisEnabled: redisService.isEnabled(),
      redisConnected: redisService.isConnected(),
      socketAdapter: realtimeService.getAdapterMode(),
      workersEnabled: env.WORKERS_ENABLED,
      paymentsEnabled: env.PAYMENTS_ENABLED,
      aiEnabled: env.AI_ENABLED,
    })
  })
}

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (shuttingDown) {
    return
  }
  shuttingDown = true
  logger.info('Initiating graceful shutdown of Parqorbit backend', { signal })

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing process exit', {
      timeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    })
    process.exit(1)
  }, env.SHUTDOWN_TIMEOUT_MS)
  forceExitTimer.unref()

  try {
    await jobRunner.stopAndDrain(Math.floor(env.SHUTDOWN_TIMEOUT_MS / 2))
    await realtimeService.close()

    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve())
      if (typeof httpServer.closeIdleConnections === 'function') {
        httpServer.closeIdleConnections()
      }
    })

    await redisService.close()
    await prisma.$disconnect()
    clearTimeout(forceExitTimer)
    logger.info('Parqorbit backend shutdown completed cleanly', { signal })
    process.exit(exitCode)
  } catch (error) {
    logger.error('Error encountered during graceful shutdown', {
      signal,
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
    })
    clearTimeout(forceExitTimer)
    process.exit(1)
  }
}

process.on('SIGINT', () => void shutdown('SIGINT', 0))
process.on('SIGTERM', () => void shutdown('SIGTERM', 0))

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', {
    errorMessage: reason instanceof Error ? reason.message : String(reason),
  })
})

process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception — terminating process safely', {
    errorName: error.name,
    errorMessage: error.message,
  })
  void shutdown('uncaughtException', 1)
})

void bootstrap().catch((error) => {
  logger.error('Fatal startup error', {
    errorMessage: error instanceof Error ? error.message : 'Unknown startup error',
  })
  process.exit(1)
})
