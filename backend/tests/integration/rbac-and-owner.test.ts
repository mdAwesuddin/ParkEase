import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  createTestHarness,
  createTestPrisma,
  InMemoryEmailProvider,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

async function loginAs(
  app: ReturnType<typeof createTestHarness>['app'],
  provider: InMemoryEmailProvider,
  email: string,
  role: 'CUSTOMER' | 'OWNER' | 'ADMIN',
): Promise<{ accessToken: string; userId: string }> {
  if (role === 'ADMIN') {
    await request(app).post('/api/v1/auth/admin/email/request-otp').send({ email }).expect(200)
    const res = await request(app)
      .post('/api/v1/auth/admin/email/verify-otp')
      .send({ email, otp: provider.getLastOtpFor(email) })
      .expect(200)
    return { accessToken: res.body.data.accessToken, userId: res.body.data.user.id }
  }

  await request(app)
    .post('/api/v1/auth/email/request-otp')
    .send({ email, intendedRole: role })
    .expect(200)

  const res = await request(app)
    .post('/api/v1/auth/email/verify-otp')
    .send({ email, otp: provider.getLastOtpFor(email), intendedRole: role })
    .expect(200)

  return { accessToken: res.body.data.accessToken, userId: res.body.data.user.id }
}

describe('Integration — RBAC Authorization & Owner Profile Verification', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('enforces CUSTOMER, OWNER, and ADMIN role boundaries accurately', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })
    await seedAdminUser(prisma, 'admin@parkease.local')

    // Unauthenticated users receive 401 on all protected endpoints
    await request(app).get('/api/v1/users/profile').expect(401)
    await request(app).get('/api/v1/owners/profile').expect(401)
    await request(app).get('/api/v1/admin/overview').expect(401)

    const customer = await loginAs(app, provider, 'cust@example.com', 'CUSTOMER')
    const owner = await loginAs(app, provider, 'own@example.com', 'OWNER')
    const admin = await loginAs(app, provider, 'admin@parkease.local', 'ADMIN')

    // Customer allowed on customer route, forbidden on owner & admin routes
    await request(app)
      .get('/api/v1/users/profile')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(200)
    await request(app)
      .get('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403)
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .expect(403)

    // Owner allowed on owner route, forbidden on admin route
    await request(app)
      .get('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(403)

    // Admin allowed on admin overview
    const adminRes = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(adminRes.body.data.rbacVerified).toBe(true)
  })

  it('handles owner profile onboarding (INCOMPLETE -> PENDING_REVIEW), blocks self-approval, and allows admin status updates', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })
    await seedAdminUser(prisma, 'admin@parkease.local')

    const owner = await loginAs(app, provider, 'lot.partner@example.com', 'OWNER')
    const admin = await loginAs(app, provider, 'admin@parkease.local', 'ADMIN')

    // Initial profile is INCOMPLETE
    const initial = await request(app)
      .get('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(initial.body.data.ownerProfile.ownerVerificationStatus).toBe('INCOMPLETE')

    // Self-approval attempt rejected by strict Zod validation
    await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ownerVerificationStatus: 'APPROVED' })
      .expect(400)

    // Submitting for review without displayName/businessName rejected
    await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ submitForReview: true })
      .expect(400)

    // Valid onboarding update + submission transitions INCOMPLETE -> PENDING_REVIEW
    const submitted = await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        displayName: 'Maya Patel',
        businessName: 'Mercer Deck Operations LLC',
        submitForReview: true,
      })
      .expect(200)

    expect(submitted.body.data.ownerProfile.displayName).toBe('Maya Patel')
    expect(submitted.body.data.ownerProfile.businessName).toBe('Mercer Deck Operations LLC')
    expect(submitted.body.data.ownerProfile.ownerVerificationStatus).toBe('PENDING_REVIEW')

    // Owner cannot call admin verification endpoint
    await request(app)
      .patch(`/api/v1/admin/owners/${owner.userId}/verification`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ownerVerificationStatus: 'APPROVED' })
      .expect(403)

    // Authorized ADMIN approves owner verification status
    const approved = await request(app)
      .patch(`/api/v1/admin/owners/${owner.userId}/verification`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ownerVerificationStatus: 'APPROVED' })
      .expect(200)

    expect(approved.body.data.ownerProfile.ownerVerificationStatus).toBe('APPROVED')
  })
})
