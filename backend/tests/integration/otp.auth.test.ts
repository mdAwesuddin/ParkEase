import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { NodemailerSmtpProvider } from '../../src/modules/email/email.provider.js'
import {
  createTestConfig,
  createTestHarness,
  createTestPrisma,
  FailingEmailProvider,
  InMemoryEmailProvider,
  resetDatabase,
} from '../helpers.js'

const prisma = createTestPrisma()

describe('Integration — Email OTP Security & Delivery', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('rejects invalid email addresses with 400 VALIDATION_ERROR', async () => {
    const { app } = createTestHarness({ prisma })
    const res = await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'not-an-email', intendedRole: 'CUSTOMER' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('VALIDATION_ERROR')
  })

  it('delivers OTP email via SMTP/Mailpit without exposing OTP in API response', async () => {
    const config = createTestConfig()
    const smtpProvider = new NodemailerSmtpProvider(config)
    const { app } = createTestHarness({ prisma, emailProvider: smtpProvider })

    const recipient = 'mailpit-e2e@parkease.local'
    const res = await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: recipient, intendedRole: 'CUSTOMER' })

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(JSON.stringify(res.body)).not.toMatch(/\b\d{6}\b/)

    // Verify Mailpit actually received the email
    const mailpitRes = await fetch('http://127.0.0.1:8025/api/v1/messages')
    expect(mailpitRes.ok).toBe(true)
    const payload = (await mailpitRes.json()) as {
      messages: Array<{ To: Array<{ Address: string }>; Subject: string }>
    }
    const found = payload.messages.some((m) =>
      m.To.some((addr) => addr.Address.toLowerCase() === recipient),
    )
    expect(found).toBe(true)
  })

  it('returns safe 503 EMAIL_DELIVERY_FAILED and invalidates challenge when SMTP fails', async () => {
    const { app } = createTestHarness({ prisma, emailProvider: new FailingEmailProvider() })
    const res = await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'smtp-fail@example.com', intendedRole: 'CUSTOMER' })

    expect(res.status).toBe(503)
    expect(res.body.error.code).toBe('EMAIL_DELIVERY_FAILED')
    expect(JSON.stringify(res.body)).not.toMatch(/\b\d{6}\b/)

    const challenge = await prisma.otpChallenge.findFirst({
      where: { normalizedEmail: 'smtp-fail@example.com' },
    })
    expect(challenge?.invalidatedAt).not.toBeNull()
  })

  it('enforces invalid OTP errors, 5-attempt lockout, and rejects valid OTP after lock', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'lockout@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const validOtp = provider.getLastOtpFor('lockout@example.com')
    const wrongOtp = validOtp === '000000' ? '999999' : '000000'

    for (let attempt = 1; attempt <= 4; attempt++) {
      const r = await request(app)
        .post('/api/v1/auth/email/verify-otp')
        .send({ email: 'lockout@example.com', otp: wrongOtp, intendedRole: 'CUSTOMER' })
      expect(r.status).toBe(400)
      expect(r.body.error.code).toBe('INVALID_OTP')
      expect(r.body.error.details.remainingAttempts).toBe(5 - attempt)
    }

    // 5th wrong attempt triggers lockout
    const fifth = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'lockout@example.com', otp: wrongOtp, intendedRole: 'CUSTOMER' })
    expect(fifth.status).toBe(429)
    expect(fifth.body.error.code).toBe('OTP_MAX_ATTEMPTS')

    // Even the real OTP must now be rejected
    const afterLock = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'lockout@example.com', otp: validOtp, intendedRole: 'CUSTOMER' })
    expect(afterLock.status).toBe(429)
    expect(afterLock.body.error.code).toBe('OTP_MAX_ATTEMPTS')
  })

  it('rejects expired OTP challenges with OTP_EXPIRED', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'expired@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const otp = provider.getLastOtpFor('expired@example.com')

    await prisma.otpChallenge.updateMany({
      where: { normalizedEmail: 'expired@example.com' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })

    const res = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'expired@example.com', otp, intendedRole: 'CUSTOMER' })

    expect(res.status).toBe(400)
    expect(res.body.error.code).toBe('OTP_EXPIRED')
  })

  it('enforces resend cooldown and invalidates previous OTP when a new one is issued', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'cooldown@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const firstOtp = provider.getLastOtpFor('cooldown@example.com')

    // Immediate resend blocked by 60s cooldown
    const tooSoon = await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'cooldown@example.com', intendedRole: 'CUSTOMER' })
    expect(tooSoon.status).toBe(429)
    expect(tooSoon.body.error.code).toBe('OTP_COOLDOWN')

    // Simulate cooldown elapsed
    await prisma.otpChallenge.updateMany({
      where: { normalizedEmail: 'cooldown@example.com' },
      data: { resendAvailableAt: new Date(Date.now() - 1000) },
    })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'cooldown@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const secondOtp = provider.getLastOtpFor('cooldown@example.com')

    // First OTP is now invalidated (if different from second)
    if (firstOtp !== secondOtp) {
      const oldVerify = await request(app)
        .post('/api/v1/auth/email/verify-otp')
        .send({ email: 'cooldown@example.com', otp: firstOtp, intendedRole: 'CUSTOMER' })
      expect(oldVerify.status).toBe(400)
    }

    // Second OTP succeeds
    const newVerify = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'cooldown@example.com', otp: secondOtp, intendedRole: 'CUSTOMER' })
    expect(newVerify.status).toBe(200)

    // Replay of consumed OTP fails
    const replay = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'cooldown@example.com', otp: secondOtp, intendedRole: 'CUSTOMER' })
    expect(replay.status).toBe(400)
    expect(replay.body.error.code).toBe('INVALID_OTP')
  })

  it('prevents concurrent OTP verification requests from consuming the same OTP twice', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'race@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const otp = provider.getLastOtpFor('race@example.com')

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post('/api/v1/auth/email/verify-otp')
          .send({ email: 'race@example.com', otp, intendedRole: 'CUSTOMER' }),
      ),
    )

    const successes = results.filter((r) => r.status === 200)
    const failures = results.filter((r) => r.status !== 200)

    expect(successes).toHaveLength(1)
    expect(failures).toHaveLength(4)
  })

  it('enforces dual IP and normalized-email rate limiting', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({
      prisma,
      emailProvider: provider,
      rateLimits: { windowMs: 60_000, ipMax: 100, emailMax: 2 },
    })

    await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'LIMIT@Example.com', otp: '111111', intendedRole: 'CUSTOMER' })
      .expect(400)

    await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: 'limit@example.com', otp: '222222', intendedRole: 'CUSTOMER' })
      .expect(400)

    const third = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email: '  Limit@Example.com ', otp: '333333', intendedRole: 'CUSTOMER' })
    expect(third.status).toBe(429)
    expect(third.body.error.code).toBe('RATE_LIMITED')
  })
})
