import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { AccountStatus, PrismaClient, Role } from '@prisma/client'
import request, { type Response as SupertestResponse } from 'supertest'
import type { Express } from 'express'
import { createAppWithServices } from '../src/app.js'
import { loadEnv, type AppEnv } from '../src/config/env.js'
import type { RateLimiterOverrides } from '../src/middlewares/rateLimiters.js'
import type { EmailMessage, EmailProvider } from '../src/modules/email/email.provider.js'
import { EmailService } from '../src/modules/email/email.service.js'
import type { GeocodingProvider, GeocodingResult } from '../src/modules/geocoding/geocoding.provider.js'
import { LocalDiskStorageProvider, type MediaStorageProvider } from '../src/modules/media/media.storage.js'
import { seedParkingAmenities } from '../src/modules/parking/amenities.catalog.js'
import { CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../src/modules/sessions/cookie.utils.js'

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test?schema=public'

// Valid 1x1 PNG binary buffer (passes magic-byte validation)
export const SAMPLE_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
)

// Valid minimal JPEG binary header buffer (passes magic-byte validation)
export const SAMPLE_JPEG_BUFFER = Buffer.from(
  'ffd8ffe000104a46494600010101004800480000ffdb0043000302020302020303030304030304050805050404050a070706080c0a0c0c0b0a0b0b0d0e12100d0e110e0b0b1016101113141515150c0f171816141812141514ffd9',
  'hex',
)

export function createTestConfig(overrides: Partial<NodeJS.ProcessEnv> = {}): AppEnv {
  return loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: TEST_DB_URL,
    JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-characters-long-0001',
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-characters-long-0002',
    JWT_REFRESH_EXPIRES_IN: '7d',
    OTP_HASH_SECRET: 'test-otp-hmac-secret-minimum-32-characters-long-0003',
    OTP_LENGTH: '6',
    OTP_EXPIRY_MINUTES: '10',
    OTP_MAX_ATTEMPTS: '5',
    OTP_RESEND_COOLDOWN_SECONDS: '60',
    CORS_ORIGIN: 'http://localhost:5173',
    GEOCODER_PROVIDER: 'disabled',
    ...overrides,
  })
}

export class InMemoryEmailProvider implements EmailProvider {
  public readonly sent: EmailMessage[] = []

  async sendMail(message: EmailMessage): Promise<{ messageId: string }> {
    this.sent.push(message)
    return { messageId: `test-msg-${this.sent.length}` }
  }

  getLastOtpFor(email: string): string {
    const normalized = email.trim().toLowerCase()
    let match: EmailMessage | undefined
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      if (this.sent[i]?.to.trim().toLowerCase() === normalized) {
        match = this.sent[i]
        break
      }
    }
    if (!match) {
      throw new Error(`No email captured for ${email}`)
    }
    const otpMatch = /\b(\d{6})\b/.exec(match.text)
    if (!otpMatch) {
      throw new Error(`No 6-digit OTP found in email for ${email}`)
    }
    return otpMatch[1]
  }
}

export class FailingEmailProvider implements EmailProvider {
  async sendMail(): Promise<{ messageId: string }> {
    throw new Error('SMTP connection refused')
  }
}

export class StubGeocodingProvider implements GeocodingProvider {
  private readonly map: Record<string, GeocodingResult[]>

  constructor(map: Record<string, GeocodingResult[]> = {}) {
    this.map = map
  }

  async searchDestination(query: string): Promise<GeocodingResult[]> {
    const key = query.trim().toLowerCase()
    return this.map[key] ?? []
  }
}

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: TEST_DB_URL } },
  })
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.paymentAuditLog.deleteMany()
  await prisma.paymentReconciliationRecord.deleteMany()
  await prisma.ownerSettlement.deleteMany()
  await prisma.ownerEarningsLedger.deleteMany()
  await prisma.ownerLinkedAccount.deleteMany()
  await prisma.platformCommissionConfig.deleteMany()
  await prisma.paymentRefund.deleteMany()
  await prisma.paymentWebhookEvent.deleteMany()
  await prisma.bookingStatusHistory.deleteMany()
  await prisma.paymentObligation.deleteMany()
  await prisma.paymentRecord.deleteMany()
  await prisma.parkingSession.deleteMany()
  await prisma.bookingAccessCredential.deleteMany()
  await prisma.bookingIdempotencyRecord.deleteMany()
  await prisma.reservationHold.deleteMany()
  await prisma.booking.deleteMany()
  await prisma.listingApprovalHistory.deleteMany()
  await prisma.listingAmenity.deleteMany()
  await prisma.parkingOperatingHours.deleteMany()
  await prisma.parkingPricing.deleteMany()
  await prisma.parkingImage.deleteMany()
  await prisma.parkingCapacity.deleteMany()
  await prisma.parkingListing.deleteMany()
  await prisma.refreshToken.deleteMany()
  await prisma.otpChallenge.deleteMany()
  await prisma.ownerProfile.deleteMany()
  await prisma.customerProfile.deleteMany()
  await prisma.userRole.deleteMany()
  await prisma.user.deleteMany()
  await seedParkingAmenities(prisma)
}

export async function seedAdminUser(
  prisma: PrismaClient,
  email = 'admin@parkease.local',
) {
  const normalized = email.trim().toLowerCase()
  return prisma.user.create({
    data: {
      email,
      normalizedEmail: normalized,
      emailVerified: true,
      accountStatus: AccountStatus.ACTIVE,
      roles: {
        create: { role: Role.ADMIN },
      },
    },
    include: { roles: true },
  })
}

export async function createTempUploadDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'parkease-uploads-'))
}

export function createTestHarness(options: {
  prisma: PrismaClient
  configOverrides?: Partial<NodeJS.ProcessEnv>
  emailProvider?: EmailProvider
  mediaStorage?: MediaStorageProvider
  geocoder?: GeocodingProvider
  paymentProvider?: import('../src/modules/bookings/payment.provider.js').PaymentGatewayProvider
  rateLimits?: RateLimiterOverrides & { searchMax?: number; verifyMax?: number; paymentMax?: number }
}) {
  const config = createTestConfig(options.configOverrides)
  const provider = options.emailProvider ?? new InMemoryEmailProvider()
  const emailService = new EmailService(provider)
  const mediaStorage =
    options.mediaStorage ??
    new LocalDiskStorageProvider(path.join(os.tmpdir(), 'parkease-test-uploads'), '/uploads')
  const bundle = createAppWithServices({
    config,
    prisma: options.prisma,
    emailService,
    mediaStorage,
    geocoder: options.geocoder ?? new StubGeocodingProvider(),
    paymentProvider: options.paymentProvider,
    rateLimits: options.rateLimits ?? {
      ipMax: 200,
      emailMax: 100,
      searchMax: 500,
      verifyMax: 500,
      paymentMax: 500,
    },
  })

  return {
    app: bundle.app,
    bookingService: bundle.bookingService,
    paymentService: bundle.paymentService,
    refundService: bundle.refundService,
    earningsService: bundle.earningsService,
    webhookService: bundle.webhookService,
    reconciliationService: bundle.reconciliationService,
    paymentProvider: bundle.paymentProvider,
    realtimeService: bundle.realtimeService,
    jwtService: bundle.jwtService,
    config,
    provider,
    mediaStorage,
  }
}

export async function authenticateViaOtp(
  app: Express,
  emailProvider: InMemoryEmailProvider,
  email: string,
  role: 'CUSTOMER' | 'OWNER' | 'ADMIN',
): Promise<{ accessToken: string; userId: string }> {
  if (role === 'ADMIN') {
    await request(app).post('/api/v1/auth/admin/email/request-otp').send({ email }).expect(200)
    const otp = emailProvider.getLastOtpFor(email)
    const verify = await request(app)
      .post('/api/v1/auth/admin/email/verify-otp')
      .send({ email, otp })
      .expect(200)
    return {
      accessToken: verify.body.data.accessToken as string,
      userId: verify.body.data.user.id as string,
    }
  }

  await request(app)
    .post('/api/v1/auth/email/request-otp')
    .send({ email, intendedRole: role })
    .expect(200)
  const otp = emailProvider.getLastOtpFor(email)
  const verify = await request(app)
    .post('/api/v1/auth/email/verify-otp')
    .send({ email, otp, intendedRole: role })
    .expect(200)

  return {
    accessToken: verify.body.data.accessToken as string,
    userId: verify.body.data.user.id as string,
  }
}

export function extractAuthCookies(res: SupertestResponse): {
  cookieHeader: string
  refreshToken: string | undefined
  csrfToken: string | undefined
} {
  const rawSetCookie = res.headers['set-cookie']
  const list = Array.isArray(rawSetCookie) ? rawSetCookie : rawSetCookie ? [rawSetCookie] : []
  const map = new Map<string, string>()

  for (const item of list) {
    const firstPart = item.split(';')[0] ?? ''
    const eqIdx = firstPart.indexOf('=')
    if (eqIdx > 0) {
      const key = firstPart.slice(0, eqIdx).trim()
      const val = firstPart.slice(eqIdx + 1).trim()
      map.set(key, val)
    }
  }

  const refreshToken = map.get(REFRESH_COOKIE_NAME)
  const csrfToken = map.get(CSRF_COOKIE_NAME)
  const pairs: string[] = []
  if (refreshToken) pairs.push(`${REFRESH_COOKIE_NAME}=${refreshToken}`)
  if (csrfToken) pairs.push(`${CSRF_COOKIE_NAME}=${csrfToken}`)

  return {
    cookieHeader: pairs.join('; '),
    refreshToken,
    csrfToken,
  }
}
