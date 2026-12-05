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

describe('Integration — Customer, Owner, Multi-Role & Admin Auth', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('auto-registers a new customer, normalizes email, and avoids duplicate users on relogin', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: '  Alex.Driver@Example.com ', intendedRole: 'CUSTOMER' })
      .expect(200)

    const firstVerify = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'Alex.Driver@Example.com',
        otp: provider.getLastOtpFor('alex.driver@example.com'),
        intendedRole: 'CUSTOMER',
      })
      .expect(200)

    expect(firstVerify.body.data.isNewUser).toBe(true)
    expect(firstVerify.body.data.user.roles).toEqual(['CUSTOMER'])
    expect(firstVerify.body.data.user.customerProfile).not.toBeNull()
    expect(firstVerify.body.data.user.ownerProfile).toBeNull()

    // Login again with different casing
    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'alex.driver@example.com', intendedRole: 'CUSTOMER' })
      .expect(200)

    const secondVerify = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'alex.driver@example.com',
        otp: provider.getLastOtpFor('alex.driver@example.com'),
        intendedRole: 'CUSTOMER',
      })
      .expect(200)

    expect(secondVerify.body.data.isNewUser).toBe(false)
    expect(secondVerify.body.data.user.id).toBe(firstVerify.body.data.user.id)

    const userCount = await prisma.user.count()
    const profileCount = await prisma.customerProfile.count()
    expect(userCount).toBe(1)
    expect(profileCount).toBe(1)
  })

  it('supports a single User becoming both CUSTOMER and OWNER with separate profiles', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })
    const email = 'dual.role@example.com'

    // Step 1: Sign up as CUSTOMER
    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email, intendedRole: 'CUSTOMER' })
      .expect(200)

    const custRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({ email, otp: provider.getLastOtpFor(email), intendedRole: 'CUSTOMER' })
      .expect(200)

    const userId = custRes.body.data.user.id

    // Step 2: Sign in via OWNER flow with same email
    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'DUAL.ROLE@example.com', intendedRole: 'OWNER' })
      .expect(200)

    const ownerRes = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'DUAL.ROLE@example.com',
        otp: provider.getLastOtpFor(email),
        intendedRole: 'OWNER',
      })
      .expect(200)

    expect(ownerRes.body.data.isNewUser).toBe(false)
    expect(ownerRes.body.data.user.id).toBe(userId)
    expect(ownerRes.body.data.user.roles).toEqual(expect.arrayContaining(['CUSTOMER', 'OWNER']))
    expect(ownerRes.body.data.user.customerProfile).not.toBeNull()
    expect(ownerRes.body.data.user.ownerProfile).not.toBeNull()
    expect(ownerRes.body.data.user.ownerProfile.ownerVerificationStatus).toBe('INCOMPLETE')

    expect(await prisma.user.count()).toBe(1)
    expect(await prisma.userRole.count()).toBe(2)
    expect(await prisma.customerProfile.count()).toBe(1)
    expect(await prisma.ownerProfile.count()).toBe(1)
  })

  it('creates new owner account with OwnerProfile(INCOMPLETE) on direct owner login', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'garage.owner@example.com', intendedRole: 'OWNER' })
      .expect(200)

    const res = await request(app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'garage.owner@example.com',
        otp: provider.getLastOtpFor('garage.owner@example.com'),
        intendedRole: 'OWNER',
      })
      .expect(200)

    expect(res.body.data.user.roles).toEqual(['OWNER'])
    expect(res.body.data.user.ownerProfile.ownerVerificationStatus).toBe('INCOMPLETE')
    expect(res.body.data.user.customerProfile).toBeNull()
  })

  it('rejects ADMIN role on public OTP endpoints and authenticates only pre-provisioned ADMINs on admin routes', async () => {
    const provider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider: provider })

    // Public endpoint must reject ADMIN
    await request(app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'attacker@example.com', intendedRole: 'ADMIN' })
      .expect(400)

    // Non-admin on dedicated admin endpoint receives generic 200 without any email dispatched
    const nonAdminReq = await request(app)
      .post('/api/v1/auth/admin/email/request-otp')
      .send({ email: 'attacker@example.com' })
      .expect(200)

    expect(nonAdminReq.body.success).toBe(true)
    expect(provider.sent).toHaveLength(0)

    await request(app)
      .post('/api/v1/auth/admin/email/verify-otp')
      .send({ email: 'attacker@example.com', otp: '123456' })
      .expect(400)

    expect(await prisma.user.count()).toBe(0)

    // Seed pre-provisioned ADMIN account
    await seedAdminUser(prisma, 'admin@parkease.local')

    await request(app)
      .post('/api/v1/auth/admin/email/request-otp')
      .send({ email: 'admin@parkease.local' })
      .expect(200)

    expect(provider.sent).toHaveLength(1)
    const adminOtp = provider.getLastOtpFor('admin@parkease.local')

    const adminVerify = await request(app)
      .post('/api/v1/auth/admin/email/verify-otp')
      .send({ email: 'admin@parkease.local', otp: adminOtp })
      .expect(200)

    expect(adminVerify.body.data.activeRole).toBe('ADMIN')
    expect(adminVerify.body.data.user.roles).toEqual(['ADMIN'])
  })
})
