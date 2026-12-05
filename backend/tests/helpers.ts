import { AccountStatus, PrismaClient, Role } from '@prisma/client'
import type { Response as SupertestResponse } from 'supertest'
import { createApp } from '../src/app.js'
import { loadEnv, type AppEnv } from '../src/config/env.js'
import type { RateLimiterOverrides } from '../src/middlewares/rateLimiters.js'
import type { EmailMessage, EmailProvider } from '../src/modules/email/email.provider.js'
import { EmailService } from '../src/modules/email/email.service.js'
import { CSRF_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../src/modules/sessions/cookie.utils.js'

export const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test?schema=public'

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

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: TEST_DB_URL } },
  })
}

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.refreshToken.deleteMany()
  await prisma.otpChallenge.deleteMany()
  await prisma.ownerProfile.deleteMany()
  await prisma.customerProfile.deleteMany()
  await prisma.userRole.deleteMany()
  await prisma.user.deleteMany()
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

export function createTestHarness(options: {
  prisma: PrismaClient
  configOverrides?: Partial<NodeJS.ProcessEnv>
  emailProvider?: EmailProvider
  rateLimits?: RateLimiterOverrides
}) {
  const config = createTestConfig(options.configOverrides)
  const provider = options.emailProvider ?? new InMemoryEmailProvider()
  const emailService = new EmailService(provider)
  const app = createApp({
    config,
    prisma: options.prisma,
    emailService,
    rateLimits: options.rateLimits ?? { ipMax: 200, emailMax: 100 },
  })

  return { app, config, provider }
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
