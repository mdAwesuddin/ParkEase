import http from 'node:http'
import { createAppWithServices } from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { seedParkingAmenities } from './modules/parking/amenities.catalog.js'
import { logger } from './utils/logger.js'

const {
  app,
  bookingService,
  webhookService,
  reconciliationService,
  realtimeService,
  aiAssistantService,
  loyaltyService,
  subscriptionService,
  featuredListingService,
} = createAppWithServices({ config: env, prisma })

const httpServer = http.createServer(app)
realtimeService.attach(httpServer)

// Ensure built-in structured amenities exist even on freshly migrated databases
seedParkingAmenities(prisma).catch((error) => {
  logger.error('Failed to ensure default parking amenities on startup', {
    errorMessage: error instanceof Error ? error.message : 'Unknown error',
  })
})

// Periodic reservation-hold expiration sweeper (unref'd so clean shutdown is never blocked)
const holdSweepTimer = setInterval(() => {
  bookingService
    .expireStaleHolds()
    .then((count) => {
      if (count > 0) {
        logger.info('Expired stale reservation holds', { count })
      }
    })
    .catch((error) => {
      logger.error('Failed to sweep stale reservation holds', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
    })
}, env.BOOKING_HOLD_SWEEP_INTERVAL_MS)
holdSweepTimer.unref()

// Phase 5: Durable webhook inbox retry processor
const webhookWorkerTimer = setInterval(() => {
  webhookService
    .processPendingWebhooks()
    .then((count) => {
      if (count > 0) {
        logger.info('Processed queued Razorpay webhook events', { count })
      }
    })
    .catch((error) => {
      logger.error('Failed to process queued Razorpay webhooks', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
    })
}, env.WEBHOOK_WORKER_INTERVAL_MS)
webhookWorkerTimer.unref()

// Phase 5: Bounded scheduled payment/refund/transfer reconciliation sweeper
const reconciliationTimer = setInterval(() => {
  reconciliationService
    .runScheduledReconciliation()
    .then((summary) => {
      if (
        summary.paymentsChecked > 0 ||
        summary.refundsChecked > 0 ||
        summary.settlementsChecked > 0
      ) {
        logger.info('Scheduled payment reconciliation completed', summary)
      }
    })
    .catch((error) => {
      logger.error('Scheduled payment reconciliation failed', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
    })
}, env.PAYMENT_RECONCILE_INTERVAL_MS)
reconciliationTimer.unref()

// Phase 7: Retention cleanup for expired AI assistant conversations (hourly)
const aiConversationRetentionTimer = setInterval(() => {
  aiAssistantService
    .purgeExpiredConversations()
    .then((count) => {
      if (count > 0) {
        logger.info('Purged expired AI conversations per retention policy', { count })
      }
    })
    .catch((error) => {
      logger.error('Failed to purge expired AI conversations', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
    })
}, 60 * 60 * 1000)
aiConversationRetentionTimer.unref()

// Phase 8: Growth & Monetization lifecycle sweeper (loyalty expiry, subscription trials/grace, featured listings)
const growthSweepTimer = setInterval(() => {
  Promise.allSettled([
    loyaltyService.expireDuePoints(),
    subscriptionService.sweepExpiredSubscriptions(),
    featuredListingService.expireElapsedFeaturedListings(),
  ]).catch((error) => {
    logger.error('Failed to run Phase 8 growth lifecycle sweep', {
      errorMessage: error instanceof Error ? error.message : 'Unknown error',
    })
  })
}, env.GROWTH_SWEEP_INTERVAL_MS)
growthSweepTimer.unref()

httpServer.listen(env.PORT, '127.0.0.1', () => {
  logger.info('Parqorbit backend server listening', {
    port: env.PORT,
    env: env.NODE_ENV,
    paymentsEnabled: env.PAYMENTS_ENABLED,
    paymentsMode: env.RAZORPAY_MODE,
    routeEnabled: env.RAZORPAY_ROUTE_ENABLED,
    aiEnabled: env.AI_ENABLED,
    aiProvider: env.AI_ENABLED ? env.AI_PROVIDER : 'disabled',
  })
})

async function shutdown(signal: string) {
  logger.info('Shutting down Parqorbit backend server', { signal })
  clearInterval(holdSweepTimer)
  clearInterval(webhookWorkerTimer)
  clearInterval(reconciliationTimer)
  clearInterval(aiConversationRetentionTimer)
  clearInterval(growthSweepTimer)
  await realtimeService.close()
  httpServer.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
