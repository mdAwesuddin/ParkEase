import {
  BookingStatus,
  CouponRestorationPolicy,
  CouponStatus,
  DiscountType,
  ListingStatus,
  PaymentPolicy,
  PaymentStatus,
  Role,
  VehicleType,
} from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createAppWithServices } from '../../src/app.js'
import { EmailService } from '../../src/modules/email/email.service.js'
import { FakeRazorpayProvider } from '../fakeRazorpayProvider.js'
import {
  InMemoryEmailProvider,
  authenticateViaOtp,
  createTestConfig,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()
let emailProvider: InMemoryEmailProvider
let fakeRazorpay: FakeRazorpayProvider
let bundle: ReturnType<typeof createAppWithServices>

async function createApprovedListingForOwner(ownerId: string, city = 'Hyderabad') {
  const listing = await prisma.parkingListing.create({
    data: {
      ownerId,
      title: `Garage ${city} ${Date.now()}`,
      slug: `garage-${city.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      description: 'Secure multi-level covered parking facility with 24/7 entry.',
      category: 'COVERED_GARAGE',
      addressLine1: '100 HITEC Main Road',
      city,
      state: 'Telangana',
      country: 'India',
      postalCode: '500081',
      latitude: 17.4483,
      longitude: 78.3915,
      currency: 'INR',
      paymentPolicy: PaymentPolicy.AFTER_PARKING,
      acceptingBookings: true,
      status: ListingStatus.APPROVED,
      publishedAt: new Date(),
      capacities: {
        create: [{ vehicleType: VehicleType.SEDAN, totalCapacity: 10 }],
      },
      pricing: {
        create: [
          {
            vehicleType: VehicleType.SEDAN,
            hourlyRate: 100, // ₹100/hr = 10000 paise/hr
            minDurationMinutes: 60,
            currency: 'INR',
          },
        ],
      },
      operatingHours: {
        create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          isClosed: false,
          is24Hours: true,
        })),
      },
    },
  })
  await prisma.$executeRaw`
    UPDATE "parking_listings"
    SET "location" = ST_SetSRID(ST_MakePoint(78.3915, 17.4483), 4326)::geography
    WHERE "id" = ${listing.id}::uuid
  `
  return listing
}

function futureWindow(offsetHours = 2, durationHours = 2) {
  const start = new Date(Date.now() + offsetHours * 3600_000)
  start.setMinutes(0, 0, 0)
  const end = new Date(start.getTime() + durationHours * 3600_000)
  return { startTime: start.toISOString(), endTime: end.toISOString() }
}

describe('Phase 8 Integration — Coupons, Referrals & Loyalty Program', () => {
  beforeAll(async () => {
    emailProvider = new InMemoryEmailProvider()
    fakeRazorpay = new FakeRazorpayProvider({ enabled: true })

    bundle = createAppWithServices({
      config: createTestConfig({
        PAYMENTS_ENABLED: 'true',
        RAZORPAY_KEY_ID: fakeRazorpay.keyId,
        RAZORPAY_KEY_SECRET: fakeRazorpay.keySecret,
        RAZORPAY_WEBHOOK_SECRET: fakeRazorpay.webhookSecret,
      }),
      prisma,
      emailService: new EmailService(emailProvider),
      paymentProvider: fakeRazorpay,
      rateLimits: {
        ipMax: 500,
        emailMax: 500,
        searchMax: 500,
        paymentMax: 500,
        growthMax: 500,
      },
    })
  })

  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('validates coupons authoritatively, enforces eligibility/expiry/limits/concurrency, and restores on cancel', async () => {
    const admin = await seedAdminUser(prisma, 'admin-p8@parqorbit.test')
    const adminAuth = await authenticateViaOtp(bundle.app, emailProvider, admin.email, Role.ADMIN)
    const ownerAuth = await authenticateViaOtp(bundle.app, emailProvider, 'owner-c@parqorbit.test', Role.OWNER)
    const cust1 = await authenticateViaOtp(bundle.app, emailProvider, 'cust1-c@parqorbit.test', Role.CUSTOMER)
    const cust2 = await authenticateViaOtp(bundle.app, emailProvider, 'cust2-c@parqorbit.test', Role.CUSTOMER)

    const listing = await createApprovedListingForOwner(ownerAuth.userId, 'Hyderabad')
    const otherListing = await createApprovedListingForOwner(ownerAuth.userId, 'Bengaluru')
    const now = Date.now()

    // Non-admin cannot create coupon (RBAC check)
    const forbiddenRes = await request(bundle.app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        code: 'HACK100',
        name: 'Unauthorized',
        discountType: DiscountType.PERCENTAGE,
        discountValue: 5000,
        startsAt: new Date(now - 3600_000).toISOString(),
        expiresAt: new Date(now + 86400_000).toISOString(),
      })
    expect(forbiddenRes.status).toBe(403)

    // Create 1-use listing-scoped 25% coupon with ₹40 cap (4000 paise) and ₹150 min order
    const createCouponRes = await request(bundle.app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'HYD25',
        name: 'Hyderabad 25% Off',
        discountType: DiscountType.PERCENTAGE,
        discountValue: 2500, // 25%
        minBookingValuePaise: 15000,
        maxDiscountPaise: 4000,
        startsAt: new Date(now - 3600_000).toISOString(),
        expiresAt: new Date(now + 86400_000).toISOString(),
        totalRedemptionLimit: 1,
        perCustomerLimit: 1,
        eligibleListingIds: [listing.id],
        restorationPolicy: CouponRestorationPolicy.RESTORE_ON_CANCEL,
        status: CouponStatus.ACTIVE,
      })
    expect(createCouponRes.status).toBe(201)

    // Create expired & future coupons
    await request(bundle.app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'EXPIRED10',
        name: 'Expired',
        discountType: DiscountType.FIXED,
        discountValue: 1000,
        startsAt: new Date(now - 7200_000).toISOString(),
        expiresAt: new Date(now - 3600_000).toISOString(),
        status: CouponStatus.ACTIVE,
      })
    await request(bundle.app)
      .post('/api/v1/admin/coupons')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'FUTURE10',
        name: 'Future',
        discountType: DiscountType.FIXED,
        discountValue: 1000,
        startsAt: new Date(now + 3600_000).toISOString(),
        expiresAt: new Date(now + 86400_000).toISOString(),
        status: CouponStatus.ACTIVE,
      })

    const w2h = futureWindow(3, 2) // 2 hrs * ₹100 = ₹200 (20000 paise)
    const w1h = futureWindow(3, 1) // 1 hr * ₹100 = ₹100 (10000 paise -> below min ₹150)

    // Expired & future rejected
    const expRes = await request(bundle.app)
      .post('/api/v1/coupons/validate')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ code: 'EXPIRED10', listingId: listing.id, vehicleType: 'SEDAN', ...w2h })
    expect(expRes.status).toBe(400)
    expect(expRes.body.error.code).toBe('COUPON_EXPIRED')

    const futRes = await request(bundle.app)
      .post('/api/v1/coupons/validate')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ code: 'FUTURE10', listingId: listing.id, vehicleType: 'SEDAN', ...w2h })
    expect(futRes.status).toBe(400)
    expect(futRes.body.error.code).toBe('COUPON_NOT_STARTED')

    // Below min booking value rejected
    const minRes = await request(bundle.app)
      .post('/api/v1/coupons/validate')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ code: 'HYD25', listingId: listing.id, vehicleType: 'SEDAN', ...w1h })
    expect(minRes.status).toBe(400)
    expect(minRes.body.error.code).toBe('COUPON_INELIGIBLE')

    // Wrong listing rejected
    const wrongListingRes = await request(bundle.app)
      .post('/api/v1/coupons/validate')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ code: 'HYD25', listingId: otherListing.id, vehicleType: 'SEDAN', ...w2h })
    expect(wrongListingRes.status).toBe(400)

    // Valid quote computes authoritative ₹40 max cap discount (25% of ₹200 = ₹50 capped to ₹40 -> ₹160 total)
    const quoteRes = await request(bundle.app)
      .post(`/api/v1/parking/${listing.id}/quote`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ vehicleType: 'SEDAN', ...w2h, couponCode: 'HYD25' })
    expect(quoteRes.status).toBe(200)
    expect(quoteRes.body.data.quote.discountPaise).toBe(4000)
    expect(quoteRes.body.data.quote.totalAmountPaise).toBe(16000)

    // Concurrency test: 2 customers simultaneously redeem totalRedemptionLimit=1 coupon
    const [b1, b2] = await Promise.all([
      request(bundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${cust1.accessToken}`)
        .send({
          listingId: listing.id,
          vehicleType: 'SEDAN',
          vehiclePlateNumber: 'TS09AB1111',
          ...w2h,
          couponCode: 'HYD25',
        }),
      request(bundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${cust2.accessToken}`)
        .send({
          listingId: listing.id,
          vehicleType: 'SEDAN',
          vehiclePlateNumber: 'TS09AB2222',
          ...w2h,
          couponCode: 'HYD25',
        }),
    ])

    const statuses = [b1.status, b2.status].sort()
    expect(statuses).toEqual([201, 409])
    const winner = b1.status === 201 ? { res: b1, token: cust1.accessToken } : { res: b2, token: cust2.accessToken }
    expect(winner.res.body.data.booking.pricing.discountPaise).toBe(4000)
    expect(winner.res.body.data.booking.pricing.totalAmountPaise).toBe(16000)

    // Cancel winning booking -> RESTORE_ON_CANCEL restores coupon redemption count back to 0!
    const cancelRes = await request(bundle.app)
      .post(`/api/v1/bookings/${winner.res.body.data.booking.id}/cancel`)
      .set('Authorization', `Bearer ${winner.token}`)
      .send({ reason: 'Plans changed' })
    expect(cancelRes.status).toBe(200)

    const couponAfterCancel = await prisma.coupon.findUniqueOrThrow({ where: { code: 'HYD25' } })
    expect(couponAfterCancel.currentRedemptions).toBe(0)
  })

  it('runs complete referral attribution, self-referral blocking, qualifying booking rewards, and loyalty earn/redeem/reverse/expire', async () => {
    const admin = await seedAdminUser(prisma, 'admin-loy@parqorbit.test')
    const adminAuth = await authenticateViaOtp(bundle.app, emailProvider, admin.email, Role.ADMIN)
    const ownerAuth = await authenticateViaOtp(bundle.app, emailProvider, 'owner-loy@parqorbit.test', Role.OWNER)
    const referrer = await authenticateViaOtp(bundle.app, emailProvider, 'referrer@parqorbit.test', Role.CUSTOMER)
    const listing = await createApprovedListingForOwner(ownerAuth.userId, 'Hyderabad')

    // Admin activates Referral & Loyalty programs (default is INACTIVE)
    const refCfgRes = await request(bundle.app)
      .patch('/api/v1/admin/referrals/config')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        isActive: true,
        referrerRewardValue: 150,
        referredRewardValue: 100,
        minQualifyingBookingPaise: 10000,
        qualifyingBookingStatus: 'COMPLETED',
        requirePaidBooking: true,
      })
    expect(refCfgRes.status).toBe(200)

    const loyCfgRes = await request(bundle.app)
      .patch('/api/v1/admin/loyalty/config')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        isActive: true,
        pointsPer100Inr: 50, // 50 pts per ₹100
        pointRedemptionValuePaise: 100, // 1 pt = ₹1 (100 paise)
        minPointsToRedeem: 20,
        maxRedemptionPctBps: 5000, // max 50%
        pointsExpiryDays: 180,
      })
    expect(loyCfgRes.status).toBe(200)

    // Referrer gets personal code
    const myRefRes = await request(bundle.app)
      .get('/api/v1/referrals/me')
      .set('Authorization', `Bearer ${referrer.accessToken}`)
    expect(myRefRes.status).toBe(200)
    const refCode: string = myRefRes.body.data.referralCode
    expect(refCode).toMatch(/^PQ/)

    // Self-referral validation must fail
    const selfVal = await request(bundle.app)
      .post('/api/v1/referrals/validate')
      .set('Authorization', `Bearer ${referrer.accessToken}`)
      .send({ code: refCode })
    expect(selfVal.status).toBe(400)
    expect(selfVal.body.error.code).toBe('REFERRAL_SELF_FORBIDDEN')

    // New customer registers with referralCode via OTP
    await request(bundle.app)
      .post('/api/v1/auth/email/request-otp')
      .send({ email: 'invited@parqorbit.test', intendedRole: 'CUSTOMER' })
    const invitedOtp = emailProvider.getLastOtpFor('invited@parqorbit.test')
    const invitedVerify = await request(bundle.app)
      .post('/api/v1/auth/email/verify-otp')
      .send({
        email: 'invited@parqorbit.test',
        otp: invitedOtp,
        intendedRole: 'CUSTOMER',
        referralCode: refCode,
      })
    expect(invitedVerify.status).toBe(200)
    const invitedToken: string = invitedVerify.body.data.accessToken
    const invitedUserId: string = invitedVerify.body.data.user.id

    // Bare account signup MUST NOT award points yet!
    const loyBefore = await request(bundle.app)
      .get('/api/v1/loyalty/me')
      .set('Authorization', `Bearer ${invitedToken}`)
    expect(loyBefore.body.data.account.pointsBalance).toBe(0)

    // Invited customer creates booking (₹200 = 20000 paise)
    const w = futureWindow(4, 2)
    const bRes = await request(bundle.app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${invitedToken}`)
      .send({
        listingId: listing.id,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'TS09RF1234',
        ...w,
      })
    expect(bRes.status).toBe(201)
    const bookingId: string = bRes.body.data.booking.id

    // Mark booking COMPLETED + PAID (simulating completed paid session)
    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAID },
    })

    // Trigger post-booking rewards TWICE to verify idempotency (zero duplicate points!)
    await bundle.monetizationService.handleBookingCompletedOrPaid(bookingId)
    await bundle.monetizationService.handleBookingCompletedOrPaid(bookingId)

    // Referrer got 150 pts; invited got 100 referral pts + 100 earn pts (₹200 * 50/₹100) = 200 pts!
    const referrerLoy = await request(bundle.app)
      .get('/api/v1/loyalty/me')
      .set('Authorization', `Bearer ${referrer.accessToken}`)
    expect(referrerLoy.body.data.account.pointsBalance).toBe(150)

    const invitedLoy = await request(bundle.app)
      .get('/api/v1/loyalty/me')
      .set('Authorization', `Bearer ${invitedToken}`)
    expect(invitedLoy.body.data.account.pointsBalance).toBe(200)

    // Invited redeems 50 pts (₹50 discount) on next ₹200 booking
    const w2 = futureWindow(8, 2)
    const redeemBook = await request(bundle.app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${invitedToken}`)
      .send({
        listingId: listing.id,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'TS09RF5678',
        ...w2,
        loyaltyPointsToRedeem: 50,
      })
    expect(redeemBook.status).toBe(201)
    expect(redeemBook.body.data.booking.pricing.discountPaise).toBe(5000)
    expect(redeemBook.body.data.booking.pricing.totalAmountPaise).toBe(15000)

    // Balance dropped to 150 pts; cancelling booking restores the 50 redeemed pts back to 200!
    const balAfterRedeem = await prisma.loyaltyAccount.findUniqueOrThrow({
      where: { customerId: invitedUserId },
    })
    expect(balAfterRedeem.pointsBalance).toBe(150)

    await request(bundle.app)
      .post(`/api/v1/bookings/${redeemBook.body.data.booking.id}/cancel`)
      .set('Authorization', `Bearer ${invitedToken}`)
      .send({ reason: 'Cancel redeemed booking' })

    const balAfterCancel = await prisma.loyaltyAccount.findUniqueOrThrow({
      where: { customerId: invitedUserId },
    })
    expect(balAfterCancel.pointsBalance).toBe(200)

    // Full refund on first booking reverses earned loyalty points AND referral rewards!
    await bundle.monetizationService.handleBookingRefunded(bookingId, true)
    const refAfterRefund = await prisma.loyaltyAccount.findUniqueOrThrow({
      where: { customerId: referrer.userId },
    })
    expect(refAfterRefund.pointsBalance).toBe(0)

    // Test points expiry processor
    await prisma.loyaltyTransaction.create({
      data: {
        accountId: refAfterRefund.id,
        customerId: referrer.userId,
        type: 'EARN',
        pointsDelta: 40,
        balanceAfter: 40,
        idempotencyKey: 'test-expired-lot-1',
        description: 'Expiring points lot',
        expiresAt: new Date(Date.now() - 1000),
      },
    })
    await prisma.loyaltyAccount.update({
      where: { id: refAfterRefund.id },
      data: { pointsBalance: 40 },
    })
    const expirySummary = await bundle.loyaltyService.expireDuePoints()
    expect(expirySummary.expiredCount).toBe(1)
    const refAfterExpire = await prisma.loyaltyAccount.findUniqueOrThrow({
      where: { customerId: referrer.userId },
    })
    expect(refAfterExpire.pointsBalance).toBe(0)
  })
})
