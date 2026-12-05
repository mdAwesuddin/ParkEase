import { createApp } from './app.js'
import { env } from './config/env.js'
import { prisma } from './config/prisma.js'
import { logger } from './utils/logger.js'

const app = createApp({ config: env, prisma })

const server = app.listen(env.PORT, '127.0.0.1', () => {
  logger.info('ParkEase backend server listening', {
    port: env.PORT,
    env: env.NODE_ENV,
  })
})

async function shutdown(signal: string) {
  logger.info('Shutting down backend server', { signal })
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
