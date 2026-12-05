import http from 'node:http'
import { createAppWithServices } from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { seedParkingAmenities } from './modules/parking/amenities.catalog.js'
import { logger } from './utils/logger.js'

const { app, bookingService, realtimeService } = createAppWithServices({ config: env, prisma })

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

httpServer.listen(env.PORT, '127.0.0.1', () => {
  logger.info('Parqorbit backend server listening', {
    port: env.PORT,
    env: env.NODE_ENV,
  })
})

async function shutdown(signal: string) {
  logger.info('Shutting down Parqorbit backend server', { signal })
  clearInterval(holdSweepTimer)
  await realtimeService.close()
  httpServer.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
