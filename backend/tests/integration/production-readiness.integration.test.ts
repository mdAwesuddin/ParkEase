import http from 'node:http'
import { AccountStatus, Role } from '@prisma/client'
import { io as createSocketClient } from 'socket.io-client'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAppWithServices } from '../../src/app.js'
import { loadEnv } from '../../src/config/env.js'
import { RedisService } from '../../src/modules/infra/redis.service.js'
import { createTestConfig, createTestPrisma, resetDatabase } from '../helpers.js'

const LOCAL_REDIS_URL =
  process.env.TEST_REDIS_URL || 'redis://:parqorbit_dev_redis@127.0.0.1:6379'

describe('Phase 10 – Redis, Health Probes, Security Headers & Socket.IO Hardening', () => {
  const testPrisma = createTestPrisma()
  let redisService: RedisService
  let redisAvailable = false
  let shuttingDown = false

  beforeAll(async () => {
    await resetDatabase(testPrisma)
    const baseCfg = createTestConfig()
    const redisCfg = loadEnv({
      ...process.env,
      NODE_ENV: 'test',
      APP_ENV: 'test',
      DATABASE_URL: baseCfg.DATABASE_URL,
      JWT_ACCESS_SECRET: baseCfg.JWT_ACCESS_SECRET,
      JWT_REFRESH_SECRET: baseCfg.JWT_REFRESH_SECRET,
      OTP_HASH_SECRET: baseCfg.OTP_HASH_SECRET,
      REDIS_ENABLED: 'true',
      REDIS_URL: LOCAL_REDIS_URL,
      REDIS_KEY_PREFIX: 'parqorbit:test:',
    })
    redisService = new RedisService(redisCfg)
    redisAvailable = await redisService.connect()
  })

  afterAll(async () => {
    if (redisService) {
      await redisService.close()
    }
    await resetDatabase(testPrisma)
    await testPrisma.$disconnect()
  })

  it('connects to local Redis, enforces mutual exclusion on distributed locks, and increments rate-limit windows', async () => {
    if (!redisAvailable) {
      throw new Error(`Local Redis not reachable at ${LOCAL_REDIS_URL}; start docker compose redis.`)
    }

    const health = await redisService.ping()
    expect(health.status).toBe('connected')

    const lockA = await redisService.acquireLock('test-exclusive-job', 10_000)
    expect(lockA).not.toBeNull()

    const lockB = await redisService.acquireLock('test-exclusive-job', 10_000)
    expect(lockB).toBeNull()

    const released = await lockA!.release()
    expect(released).toBe(true)

    const lockC = await redisService.acquireLock('test-exclusive-job', 10_000)
    expect(lockC).not.toBeNull()
    await lockC!.release()

    const win1 = await redisService.incrementRateLimitWindow('integration-key', 30_000)
    const win2 = await redisService.incrementRateLimitWindow('integration-key', 30_000)
    expect(win1?.totalHits).toBe(1)
    expect(win2?.totalHits).toBe(2)
    await redisService.deleteKey('integration-key')
  })

  it('exposes /health/live, /health/ready (with 503 during shutdown), X-Request-Id, CORS 403, and cached XML sitemap', async () => {
    shuttingDown = false
    const config = createTestConfig()
    const { app } = createAppWithServices({
      config,
      prisma: testPrisma,
      redisService,
      isShuttingDown: () => shuttingDown,
    })

    const liveRes = await request(app).get('/health/live')
    expect(liveRes.status).toBe(200)
    expect(liveRes.body.data.status).toBe('alive')
    expect(liveRes.headers['x-request-id']).toBeTruthy()

    const readyRes = await request(app).get('/health/ready')
    expect(readyRes.status).toBe(200)
    expect(readyRes.body.data.status).toBe('ready')
    expect(readyRes.body.data.database).toBe('connected')
    expect(readyRes.body.data.redis).toBe('connected')

    // Flip shutdown state -> readiness probe MUST return 503 immediately
    shuttingDown = true
    const drainingRes = await request(app).get('/health/ready')
    expect(drainingRes.status).toBe(503)
    expect(drainingRes.body.data.status).toBe('shutting_down')
    shuttingDown = false

    // Disallowed CORS origin returns typed 403 FORBIDDEN
    const corsRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil-untrusted-site.example')
    expect(corsRes.status).toBe(403)
    expect(corsRes.body.error.code).toBe('FORBIDDEN')

    // Sitemap returns Cache-Control and XML header
    const sitemapRes = await request(app).get('/api/v1/seo/sitemap.xml')
    expect(sitemapRes.status).toBe(200)
    expect(sitemapRes.headers['content-type']).toContain('application/xml')
    expect(sitemapRes.headers['cache-control']).toContain('max-age=3600')
  })

  it('enforces live database accountStatus on Socket.IO handshake and rejects suspended users even with a signed JWT', async () => {
    const config = createTestConfig()
    const { app, realtimeService, jwtService } = createAppWithServices({
      config,
      prisma: testPrisma,
      redisService,
    })

    const server = http.createServer(app)
    realtimeService.attach(server)
    await realtimeService.attachRedisAdapter()
    expect(realtimeService.getAdapterMode()).toBe('redis')

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
    const address = server.address() as { port: number }
    const baseUrl = `http://127.0.0.1:${address.port}`

    const suspendedUser = await testPrisma.user.create({
      data: {
        email: 'suspended-socket@test.parqorbit.dev',
        normalizedEmail: 'suspended-socket@test.parqorbit.dev',
        emailVerified: true,
        accountStatus: AccountStatus.SUSPENDED,
        roles: { create: [{ role: Role.CUSTOMER }] },
      },
    })
    const activeUser = await testPrisma.user.create({
      data: {
        email: 'active-socket@test.parqorbit.dev',
        normalizedEmail: 'active-socket@test.parqorbit.dev',
        emailVerified: true,
        accountStatus: AccountStatus.ACTIVE,
        roles: { create: [{ role: Role.CUSTOMER }] },
      },
    })

    const suspendedToken = jwtService.signAccessToken(suspendedUser.id, [Role.CUSTOMER]).token
    const activeToken = jwtService.signAccessToken(activeUser.id, [Role.CUSTOMER]).token

    // Suspended user handshake MUST be rejected
    const suspendedErr = await new Promise<string>((resolve) => {
      const client = createSocketClient(baseUrl, {
        auth: { token: suspendedToken },
        transports: ['websocket'],
        reconnection: false,
      })
      client.on('connect_error', (err) => {
        client.close()
        resolve(err.message)
      })
      client.on('connect', () => {
        client.close()
        resolve('UNEXPECTED_CONNECT')
      })
    })
    expect(suspendedErr).toBe('ACCOUNT_INACTIVE')

    // Active user handshake succeeds, then disconnectUserSockets terminates it
    const activeDisconnected = await new Promise<boolean>((resolve) => {
      const client = createSocketClient(baseUrl, {
        auth: { token: activeToken },
        transports: ['websocket'],
        reconnection: false,
      })
      client.on('connect', () => {
        realtimeService.disconnectUserSockets(activeUser.id)
      })
      client.on('disconnect', () => {
        client.close()
        resolve(true)
      })
      client.on('connect_error', () => {
        client.close()
        resolve(false)
      })
    })
    expect(activeDisconnected).toBe(true)

    await realtimeService.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })
})
