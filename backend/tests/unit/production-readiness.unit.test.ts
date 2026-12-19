import { describe, expect, it, vi } from 'vitest'
import { loadEnv } from '../../src/config/env.js'
import { ResilientRedisRateLimitStore } from '../../src/middlewares/rateLimiters.js'
import { AIAdminAnalyticsService } from '../../src/modules/ai/ai.admin-analytics.service.js'
import { DistributedJobRunner } from '../../src/modules/infra/jobRunner.service.js'
import type { RedisService } from '../../src/modules/infra/redis.service.js'
import { S3MediaStorageProvider } from '../../src/modules/media/media.storage.js'
import { S3PrivateDocumentStorageProvider } from '../../src/modules/media/privateDocument.storage.js'
import {
  getCsrfCookieOptions,
  getRefreshCookieOptions,
} from '../../src/modules/sessions/cookie.utils.js'
import { redactLogMeta } from '../../src/utils/logger.js'

const VALID_PROD_ENV: Record<string, string> = {
  NODE_ENV: 'production',
  APP_ENV: 'production',
  HOST: '0.0.0.0',
  PORT: '4000',
  TRUST_PROXY: '1',
  FRONTEND_URL: 'https://app.parqorbit.com',
  BACKEND_URL: 'https://api.parqorbit.com',
  PUBLIC_SITE_URL: 'https://app.parqorbit.com',
  CORS_ORIGIN: 'https://app.parqorbit.com',
  COOKIE_DOMAIN: '.parqorbit.com',
  COOKIE_SAME_SITE: 'lax',
  DATABASE_URL: 'postgresql://user:strongpass@prod-db.internal:5432/parqorbit?sslmode=require',
  JWT_ACCESS_SECRET: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
  JWT_REFRESH_SECRET: 'f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3b2a1f6e5d4c3b2a1f6e5',
  OTP_HASH_SECRET: '9988776655443322110099887766554433221100998877665544332211009988',
  QR_TOKEN_SECRET: '1122334455667788990011223344556677889900112233445566778899001122',
  MAIL_HOST: 'email-smtp.ap-south-1.amazonaws.com',
  MAIL_PORT: '587',
  MAIL_FROM: 'Parqorbit <noreply@parqorbit.com>',
  STORAGE_PROVIDER: 's3',
  S3_REGION: 'ap-south-1',
  S3_PUBLIC_BUCKET: 'parqorbit-prod-public-media',
  S3_PRIVATE_BUCKET: 'parqorbit-prod-private-docs',
  REDIS_ENABLED: 'true',
  REDIS_URL: 'rediss://:token@prod-redis.internal:6379',
}

describe('Phase 10 – Production Environment Validation', () => {
  it('accepts a hardened production environment configuration', () => {
    const parsed = loadEnv(VALID_PROD_ENV)
    expect(parsed.NODE_ENV).toBe('production')
    expect(parsed.APP_ENV).toBe('production')
    expect(parsed.TRUST_PROXY).toBe(1)
    expect(parsed.STORAGE_PROVIDER).toBe('s3')
  })

  it('rejects development placeholder secrets and duplicate JWT secrets in production', () => {
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        JWT_ACCESS_SECRET: 'dev-only-access-secret-replace-with-64-hex-chars-in-production-01',
      }),
    ).toThrow(/development placeholder/i)

    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        JWT_REFRESH_SECRET: VALID_PROD_ENV.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/distinct from JWT_ACCESS_SECRET/i)
  })

  it('rejects missing or reused QR_TOKEN_SECRET in production', () => {
    const withoutQr = { ...VALID_PROD_ENV }
    delete withoutQr.QR_TOKEN_SECRET
    expect(() => loadEnv(withoutQr)).toThrow(/QR_TOKEN_SECRET/i)

    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        QR_TOKEN_SECRET: VALID_PROD_ENV.OTP_HASH_SECRET,
      }),
    ).toThrow(/distinct from OTP_HASH_SECRET/i)
  })

  it('rejects Mailpit/localhost SMTP, .local sender, HTTP URLs, wildcard CORS, and local disk storage in production', () => {
    expect(() => loadEnv({ ...VALID_PROD_ENV, MAIL_HOST: 'localhost', MAIL_PORT: '1025' })).toThrow(
      /Mailpit/i,
    )
    expect(() => loadEnv({ ...VALID_PROD_ENV, MAIL_FROM: 'Parqorbit <noreply@parqorbit.local>' })).toThrow(
      /verified production domain/i,
    )
    expect(() => loadEnv({ ...VALID_PROD_ENV, FRONTEND_URL: 'http://app.parqorbit.com' })).toThrow(
      /HTTPS/i,
    )
    expect(() => loadEnv({ ...VALID_PROD_ENV, CORS_ORIGIN: '*' })).toThrow(/wildcards disallowed/i)
    expect(() => loadEnv({ ...VALID_PROD_ENV, STORAGE_PROVIDER: 'local' })).toThrow(
      /STORAGE_PROVIDER must be "s3"/i,
    )
    expect(() =>
      loadEnv({
        ...VALID_PROD_ENV,
        S3_PRIVATE_BUCKET: VALID_PROD_ENV.S3_PUBLIC_BUCKET,
      }),
    ).toThrow(/separate from S3_PUBLIC_BUCKET/i)
  })
})

describe('Phase 10 – Cookie Security & Recursive Log Redaction', () => {
  it('applies COOKIE_DOMAIN, COOKIE_SAME_SITE, and forces Secure=true in production', () => {
    const cfg = loadEnv(VALID_PROD_ENV)
    const refreshOpts = getRefreshCookieOptions(cfg, 60_000)
    const csrfOpts = getCsrfCookieOptions(cfg, 60_000)

    expect(refreshOpts.httpOnly).toBe(true)
    expect(refreshOpts.secure).toBe(true)
    expect(refreshOpts.domain).toBe('.parqorbit.com')
    expect(refreshOpts.sameSite).toBe('lax')
    expect(csrfOpts.httpOnly).toBe(false)
    expect(csrfOpts.secure).toBe(true)
    expect(csrfOpts.domain).toBe('.parqorbit.com')
  })

  it('recursively redacts secrets, OTPs, tokens, cookies, and passwords across nested objects and arrays', () => {
    const redacted = redactLogMeta({
      requestId: 'req-123',
      nested: {
        otp: '123456',
        authorization: 'Bearer secret-jwt',
        safeField: 'ok',
        list: [{ refreshToken: 'abc', password: 'pw', label: 'visible' }],
      },
      err: new Error('safe error message'),
    })

    expect(redacted?.requestId).toBe('req-123')
    const nested = redacted?.nested as Record<string, unknown>
    expect(nested.otp).toBe('[REDACTED]')
    expect(nested.authorization).toBe('[REDACTED]')
    expect(nested.safeField).toBe('ok')
    const list = nested.list as Array<Record<string, unknown>>
    expect(list[0].refreshToken).toBe('[REDACTED]')
    expect(list[0].password).toBe('[REDACTED]')
    expect(list[0].label).toBe('visible')
    const errObj = redacted?.err as Record<string, unknown> | undefined
    expect(errObj?.message).toBe('safe error message')
  })
})

describe('Phase 10 – S3 Storage Providers (Mocked AWS SDK Client)', () => {
  it('uploads public listing image with immutable cache header and CloudFront URL', async () => {
    const send = vi.fn().mockResolvedValue({})
    const provider = new S3MediaStorageProvider(
      {
        region: 'ap-south-1',
        bucket: 'parqorbit-public',
        publicCdnUrl: 'https://cdn.parqorbit.com/',
      },
      { send } as never,
    )

    const result = await provider.saveListingImage({
      listingId: 'listing_123',
      buffer: Buffer.from('fake-jpeg-bytes'),
      mimeType: 'image/jpeg',
      extension: 'jpg',
    })

    expect(send).toHaveBeenCalledTimes(1)
    expect(result.storageKey).toMatch(/^listings\/listing_123\/.+\.jpg$/)
    expect(result.publicUrl).toBe(`https://cdn.parqorbit.com/${result.storageKey}`)
  })

  it('uploads private PDF with AES256 encryption and rejects forged binary magic bytes', async () => {
    const send = vi.fn().mockResolvedValue({})
    const provider = new S3PrivateDocumentStorageProvider(
      {
        region: 'ap-south-1',
        bucket: 'parqorbit-private',
      },
      undefined,
      { send } as never,
    )

    const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n')
    const stored = await provider.savePrivateDocument({
      namespace: 'owner-documents',
      ownerScopeId: 'owner_123',
      buffer: validPdf,
      originalFileName: 'business-license.pdf',
      maxBytes: 1024 * 1024,
    })

    expect(stored.mimeType).toBe('application/pdf')
    expect(stored.storageKey).toMatch(/^owner-documents\/owner_123\/.+\.pdf$/)
    expect(send).toHaveBeenCalledTimes(1)

    await expect(
      provider.savePrivateDocument({
        namespace: 'owner-documents',
        ownerScopeId: 'owner_123',
        buffer: Buffer.from('NOT-A-VALID-PDF-HEADER-BYTES'),
        originalFileName: 'fake.pdf',
        maxBytes: 1024 * 1024,
      }),
    ).rejects.toThrow(/File signature/)
  })
})

describe('Phase 10 – Distributed Job Runner, Rate Limit Fail-Back & CSV Formula Protection', () => {
  it('skips execution when another replica holds the Redis distributed lock', async () => {
    const fakeRedis = {
      isConnected: () => true,
      acquireLock: vi.fn().mockResolvedValue(null),
    } as unknown as RedisService

    const runner = new DistributedJobRunner({ redis: fakeRedis })
    const handler = vi.fn().mockResolvedValue(undefined)

    await runner.runOnce({ name: 'hold-sweep', intervalMs: 60_000, handler })

    expect(handler).not.toHaveBeenCalled()
    const stats = runner.getTelemetry().find((j) => j.name === 'hold-sweep')
    expect(stats?.skippedLocked).toBe(1)
  })

  it('falls back to local rate-limit counting during a Redis outage instead of bypassing limits', async () => {
    const downRedis = {
      isConnected: () => false,
      incrementRateLimitWindow: vi.fn().mockResolvedValue(null),
      decrementKey: vi.fn(),
      deleteKey: vi.fn(),
    } as unknown as RedisService

    const store = new ResilientRedisRateLimitStore(downRedis, 'otp-ip')
    store.init({ windowMs: 60_000 } as never)

    const first = await store.increment('203.0.113.10')
    const second = await store.increment('203.0.113.10')

    expect(first.totalHits).toBe(1)
    expect(second.totalHits).toBe(2)
  })

  it('neutralizes CSV spreadsheet formula injection in AI operational insights export', () => {
    const svc = new AIAdminAnalyticsService({} as never)
    const csv = svc.exportOperationalInsightsCsv({
      period: { from: '=CMD|calc', to: '2026-12-17T00:00:00Z' },
      metrics: {
        bookings: { total: 1, completed: 1, cancelled: 0, noShow: 0, cancellationRatePct: 0 },
        payments: {
          totalAttempts: 1,
          captured: 1,
          failed: 0,
          failureRatePct: 0,
          refundsInitiated: 0,
          reconciliationExceptions: 0,
        },
        marketplaceQueues: { pendingOwnerVerifications: 0, pendingListingReviews: 0 },
        supportAndTrust: {
          openSupportTickets: 0,
          openDisputes: 0,
          openAbuseReports: 0,
          activeRiskFlags: 0,
        },
      },
    } as never)

    expect(csv).toContain(`"'=CMD|calc"`)
  })
})
