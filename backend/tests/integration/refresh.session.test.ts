import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { CSRF_HEADER_NAME } from '../../src/modules/sessions/cookie.utils.js'
import {
  createTestHarness,
  createTestPrisma,
  extractAuthCookies,
  InMemoryEmailProvider,
  resetDatabase,
} from '../helpers.js'

const prisma = createTestPrisma()

describe('Integration — JWT, Refresh Rotation, Reuse Detection, CSRF & Logout', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('rejects invalid and expired access JWTs on GET /api/v1/auth/me', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({
      prisma,
      emailProvider: provider,
      configOverrides: { JWT_ACCESS_EXPIRES_IN: '1s' },
    })

    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401)

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'jwt-expiry@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const loginRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'jwt-expiry@example.com',
        otp: provider.getLastOtpFor('jwt-expiry@example.com'),
        intendedRole: 'CUSTOMER',
      })
      .expect(200)

    const accessToken = loginRes.body.data.accessToken as string
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200)

    await new Promise((r) => setTimeout(r, 1150))

    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401)

    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED')
  })

  it('rotates refresh tokens, enforces CSRF, and revokes entire family on token reuse', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'rotate@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const loginRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'rotate@example.com',
        otp: provider.getLastOtpFor('rotate@example.com'),
        intendedRole: 'CUSTOMER',
      })
      .expect(200)

    const cookies1 = extractAuthCookies(loginRes)
    expect(cookies1.refreshToken).toBeTruthy()
    expect(cookies1.csrfToken).toBeTruthy()

    // Missing CSRF header must be blocked
    const noCsrf = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies1.cookieHeader)
      .expect(403)
    expect(noCsrf.body.error.code).toBe('CSRF_INVALID')

    // Valid refresh rotates cookie and returns new access token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies1.cookieHeader)
      .set(CSRF_HEADER_NAME, cookies1.csrfToken!)
      .expect(200)

    const cookies2 = extractAuthCookies(refreshRes)
    expect(cookies2.refreshToken).toBeTruthy()
    expect(cookies2.refreshToken).not.toBe(cookies1.refreshToken)

    // Replaying the old (already rotated) refresh token triggers reuse detection & revokes family!
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies1.cookieHeader)
      .set(CSRF_HEADER_NAME, cookies1.csrfToken!)
      .expect(401)
    expect(replayRes.body.error.code).toBe('REFRESH_TOKEN_REUSE_DETECTED')

    // Even the newer token in the same family must now be revoked
    const afterReuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies2.cookieHeader)
      .set(CSRF_HEADER_NAME, cookies2.csrfToken!)
      .expect(401)
    expect(afterReuse.body.error.code).toBe('REFRESH_TOKEN_REUSE_DETECTED')
  })

  it('revokes refresh session on logout and blocks subsequent refresh', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'logout@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const loginRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'logout@example.com',
        otp: provider.getLastOtpFor('logout@example.com'),
        intendedRole: 'CUSTOMER',
      })
      .expect(200)

    const cookies = extractAuthCookies(loginRes)

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookies.cookieHeader)
      .set(CSRF_HEADER_NAME, cookies.csrfToken!)
      .expect(200)

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies.cookieHeader)
      .set(CSRF_HEADER_NAME, cookies.csrfToken!)
      .expect(401)
  })
})
