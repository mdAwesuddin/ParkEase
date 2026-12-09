import fs from 'node:fs/promises'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { LocalDiskStorageProvider } from '../../src/modules/media/media.storage.js'
import { FakeRazorpayProvider } from '../fakeRazorpayProvider.js'
import {
  InMemoryEmailProvider,
  SAMPLE_PNG_BUFFER,
  authenticateViaOtp,
  createTempUploadDir,
  createTestHarness,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

async function createApprovedListing(
  app: ReturnType<typeof createTestHarness>['app'],
  ownerToken: string,
  adminToken: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const created = await request(app)
    .post('/api/v1/owners/parking-listings')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      title: 'Koramangala Payment Hub',
      description: 'Covered urban parking facility supporting Razorpay Checkout.',
      category: 'COVERED_GARAGE',
      addressLine1: '80 Feet Road, Koramangala',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      postalCode: '560034',
      latitude: 12.9352,
      longitude: 77.6245,
      currency: 'INR',
      paymentPolicy: 'UPFRONT',
      acceptingBookings: true,
      bufferMinutes: 0,
      gracePeriodMinutes: 15,
      overtimeMultiplier: 1.5,
      freeCancellationMinutes: 60,
      capacities: [{ vehicleType: 'SEDAN', totalCapacity: 1 }],
      pricing: [{ vehicleType: null, hourlyRate: 80, dailyRate: 500, minDurationMinutes: 60, currency: 'INR' }],
      amenityCodes: ['COVERED_PARKING', 'CCTV'],
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        dayOfWeek: d,
        isClosed: false,
        is24Hours: true,
      })),
      ...overrides,
    })
    .expect(201)

  const id = created.body.data.listing.id as string
  await request(app)
    .post(`/api/v1/owners/parking-listings/${id}/images`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
    .expect(201)
  await request(app)
    .post(`/api/v1/owners/parking-listings/${id}/submit`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .expect(200)
  await request(app)
    .post(`/api/v1/admin/parking-listings/${id}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(200)
  return id
}

describe('Phase 5 Integration — Razorpay Order Creation, Checkout Verification, Hold Expiry & Policies', () => {
  let uploadDir = ''

  beforeEach(async () => {
    await resetDatabase(prisma)
    await seedAdminUser(prisma, 'admin@parkease.local')
    uploadDir = await createTempUploadDir()
  })

  afterAll(async () => {
    if (uploadDir) await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => {})
    await prisma.$disconnect()
  })

  it('completes UPFRONT order creation, rejects tampering/authorized-only, confirms only on captured, and reuses orders safely', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, autoCapture: false })
    const { app } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'pay-owner@parqorbit.local', 'OWNER')
    const cust1 = await authenticateViaOtp(app, emailProvider, 'pay-c1@parqorbit.local', 'CUSTOMER')
    const cust2 = await authenticateViaOtp(app, emailProvider, 'pay-c2@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const listingId = await createApprovedListing(app, owner.accessToken, admin.accessToken, {
      paymentPolicy: 'UPFRONT',
    })

    // Public config never exposes secrets
    const cfgRes = await request(app).get('/api/v1/payments/config').expect(200)
    expect(cfgRes.body.data.paymentsEnabled).toBe(true)
    expect(cfgRes.body.data.keyId).toBe(fakeRz.keyId)
    expect(JSON.stringify(cfgRes.body)).not.toContain(fakeRz.keySecret)
    expect(JSON.stringify(cfgRes.body)).not.toContain(fakeRz.webhookSecret)

    const baseNow = Date.now()
    const startTime = new Date(baseNow + 2 * 60 * 60_000).toISOString()
    const endTime = new Date(baseNow + 4 * 60 * 60_000).toISOString()

    const bookRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'KA01RZ1001',
        startTime,
        endTime,
      })
      .expect(201)
    const bookingId = bookRes.body.data.booking.id as string
    expect(bookRes.body.data.booking.status).toBe('PENDING_PAYMENT')

    // Wrong customer cannot create order for another user's booking
    await request(app)
      .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .expect(403)

    // Gateway timeout maps to 504 PAYMENT_ORDER_FAILED
    fakeRz.failNextOrderWithTimeout = true
    await request(app)
      .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(504)

    // Valid order creation (2h * ₹80 = 16000 paise)
    const orderRes1 = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(201)
    const orderId = orderRes1.body.data.checkout.orderId as string
    const paymentRecordId = orderRes1.body.data.paymentRecordId as string
    expect(orderRes1.body.data.checkout.amountPaise).toBe(16000)
    expect(orderRes1.body.data.reused).toBe(false)

    // Duplicate click reuses the same active Razorpay order
    const orderRes2 = await request(app)
      .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(200)
    expect(orderRes2.body.data.reused).toBe(true)
    expect(orderRes2.body.data.checkout.orderId).toBe(orderId)

    // Invalid Checkout signature rejected
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_Forged001',
        razorpaySignature: '0000000000000000000000000000000000000000000000000000000000000000',
      })
      .expect(400)

    // Amount mismatch rejected
    const payMismatch = 'pay_Mismatch001'
    fakeRz.seedPayment({
      id: payMismatch,
      orderId,
      amount: 10000, // tampered amount
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 320,
      taxPaise: 58,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payMismatch,
        razorpaySignature: fakeRz.signCheckout(orderId, payMismatch),
      })
      .expect(400)

    // Currency mismatch rejected
    const payCurrency = 'pay_Usd001'
    fakeRz.seedPayment({
      id: payCurrency,
      orderId,
      amount: 16000,
      currency: 'USD',
      status: 'captured',
      captured: true,
      method: 'card',
      methodDetail: 'Visa credit',
      feePaise: 0,
      taxPaise: 0,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })
    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payCurrency,
        razorpaySignature: fakeRz.signCheckout(orderId, payCurrency),
      })
      .expect(400)

    // Authorized-only payment MUST NOT confirm the booking!
    const payAuth = 'pay_AuthOnly001'
    fakeRz.seedPayment({
      id: payAuth,
      orderId,
      amount: 16000,
      currency: 'INR',
      status: 'authorized',
      captured: false,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: null,
      taxPaise: null,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })
    const authVerify = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payAuth,
        razorpaySignature: fakeRz.signCheckout(orderId, payAuth),
      })
      .expect(200)
    expect(authVerify.body.data.captured).toBe(false)
    expect(authVerify.body.data.payment.attemptStatus).toBe('AUTHORIZED')

    const stillPending = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(200)
    expect(stillPending.body.data.booking.status).toBe('PENDING_PAYMENT')

    // Now provider captures payment -> verification confirms booking, converts hold, issues QR, creates earnings ledger!
    fakeRz.seedPayment({
      ...fakeRz.payments.get(payAuth)!,
      status: 'captured',
      captured: true,
      feePaise: 320,
      taxPaise: 58,
    })

    const capturedVerify = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        paymentRecordId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payAuth,
        razorpaySignature: fakeRz.signCheckout(orderId, payAuth),
      })
      .expect(200)
    expect(capturedVerify.body.data.captured).toBe(true)
    expect(capturedVerify.body.data.payment.attemptStatus).toBe('CAPTURED')

    // Replay of the same callback is idempotent
    const replay = await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        bookingId,
        razorpayOrderId: orderId,
        razorpayPaymentId: payAuth,
        razorpaySignature: fakeRz.signCheckout(orderId, payAuth),
      })
      .expect(200)
    expect(replay.body.data.replayed).toBe(true)

    // Verify booking is CONFIRMED, hold CONVERTED, QR active, and zero QR tokens leaked in emails!
    const confirmedBooking = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(200)
    expect(confirmedBooking.body.data.booking.status).toBe('CONFIRMED')
    expect(confirmedBooking.body.data.booking.paymentStatus).toBe('PAID')
    expect(confirmedBooking.body.data.booking.reservationHold.status).toBe('CONVERTED')

    const qrRes = await request(app)
      .get(`/api/v1/bookings/${bookingId}/qr`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(200)
    expect(qrRes.body.data.credential.qrToken).toMatch(/^pq1\./)

    for (const msg of emailProvider.sent) {
      expect(msg.text).not.toContain('pq1.')
      expect(msg.html).not.toContain('pq1.')
    }
  })

  it('revalidates capacity if payment captures after hold expiry and auto-refunds if capacity is exhausted', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, autoCapture: true })
    const { app, paymentService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'exp-owner@parqorbit.local', 'OWNER')
    const cust1 = await authenticateViaOtp(app, emailProvider, 'exp-c1@parqorbit.local', 'CUSTOMER')
    const cust2 = await authenticateViaOtp(app, emailProvider, 'exp-c2@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    // Capacity = 1 SEDAN bay
    const listingId = await createApprovedListing(app, owner.accessToken, admin.accessToken, {
      paymentPolicy: 'UPFRONT',
      capacities: [{ vehicleType: 'SEDAN', totalCapacity: 1 }],
    })

    const startTime = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    const endTime = new Date(Date.now() + 4 * 60 * 60_000).toISOString()

    // cust1 books & creates Razorpay order
    const b1 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ listingId, vehicleType: 'SEDAN', vehiclePlateNumber: 'KA01EX1111', startTime, endTime })
      .expect(201)
    const booking1Id = b1.body.data.booking.id as string

    const ord1 = await request(app)
      .post(`/api/v1/bookings/${booking1Id}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(201)
    const order1Id = ord1.body.data.checkout.orderId as string
    const payment1RecordId = ord1.body.data.paymentRecordId as string

    // Hold expires -> cust2 books & takes the only bay!
    const past = new Date(Date.now() - 60_000)
    await prisma.booking.update({ where: { id: booking1Id }, data: { holdExpiresAt: past } })
    await prisma.reservationHold.update({ where: { bookingId: booking1Id }, data: { expiresAt: past } })

    // Trying to create a new order after hold expiry fails with 409 HOLD_EXPIRED
    await request(app)
      .post(`/api/v1/bookings/${booking1Id}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(409)

    // cust2 takes the single slot
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .send({ listingId, vehicleType: 'SEDAN', vehiclePlateNumber: 'KA01EX2222', startTime, endTime })
      .expect(201)

    // Delayed capture arrives for cust1! Must NOT overbook; must create exception + initiate auto full refund!
    const latePay = fakeRz.seedPayment({
      id: 'pay_LateCapture001',
      orderId: order1Id,
      amount: 16000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 320,
      taxPaise: 58,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })

    const finalized = await paymentService.finalizeCapturedPayment({
      paymentRecordId: payment1RecordId,
      remotePayment: latePay,
      source: 'WEBHOOK',
    })

    expect(finalized.unfulfillableCapacity).toBe(true)
    expect(finalized.exceptionRefundInitiated).toBe(true)

    const b1After = await prisma.booking.findUniqueOrThrow({ where: { id: booking1Id } })
    expect(b1After.status).toBe('EXPIRED')
    expect(b1After.paymentStatus).toBe('REFUND_PENDING')

    const refunds = await prisma.paymentRefund.findMany({ where: { bookingId: booking1Id } })
    expect(refunds).toHaveLength(1)
    expect(refunds[0]?.reasonCategory).toBe('UNFULFILLABLE_EXPIRED_HOLD')
    expect(refunds[0]?.amountPaise).toBe(16000)
    expect(refunds[0]?.status).toBe('PENDING')
  })

  it('supports AFTER_PARKING checkout obligation payment and BOTH upfront + overtime balance payment', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, autoCapture: true })
    const { app, bookingService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'both-owner@parqorbit.local', 'OWNER')
    const cust = await authenticateViaOtp(app, emailProvider, 'both-cust@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const listingId = await createApprovedListing(app, owner.accessToken, admin.accessToken, {
      paymentPolicy: 'BOTH',
      capacities: [{ vehicleType: 'SEDAN', totalCapacity: 3 }],
      pricing: [{ vehicleType: null, hourlyRate: 80, dailyRate: 500, minDurationMinutes: 60, currency: 'INR' }],
    })

    // Part A: AFTER_PARKING selection -> check-in -> check-out -> Pay Now obligation
    const now = new Date()
    const startA = new Date(now.getTime() + 5 * 60_000)
    const endA = new Date(startA.getTime() + 120 * 60_000)

    const bookA = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'KA01AF1001',
        startTime: startA.toISOString(),
        endTime: endA.toISOString(),
        paymentMode: 'AFTER_PARKING',
      })
      .expect(201)
    const bookingAId = bookA.body.data.booking.id as string
    const obligationAId = bookA.body.data.booking.paymentObligation.id as string

    await bookingService.checkInBooking(owner.userId, bookingAId, {}, startA)
    await bookingService.checkOutBooking(owner.userId, bookingAId, {}, endA)

    const ordA = await request(app)
      .post(`/api/v1/payment-obligations/${obligationAId}/razorpay/order`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(201)
    const orderAId = ordA.body.data.checkout.orderId as string
    expect(ordA.body.data.checkout.amountPaise).toBe(16000)

    const payAId = 'pay_AfterParking001'
    fakeRz.seedPayment({
      id: payAId,
      orderId: orderAId,
      amount: 16000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 320,
      taxPaise: 58,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })

    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        bookingId: bookingAId,
        razorpayOrderId: orderAId,
        razorpayPaymentId: payAId,
        razorpaySignature: fakeRz.signCheckout(orderAId, payAId),
      })
      .expect(200)

    // Duplicate collection blocked with 409 OBLIGATION_ALREADY_PAID
    await request(app)
      .post(`/api/v1/payment-obligations/${obligationAId}/razorpay/order`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(409)

    // Part B: BOTH with UPFRONT selection -> pay ₹160 -> park overtime (+30m beyond 15m grace = +₹60) -> pay ₹60 overtime obligation!
    const bookB = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'KA01UP2002',
        startTime: startA.toISOString(),
        endTime: endA.toISOString(),
        paymentMode: 'UPFRONT',
      })
      .expect(201)
    const bookingBId = bookB.body.data.booking.id as string
    const obligationBId = bookB.body.data.booking.paymentObligation.id as string

    const ordB1 = await request(app)
      .post(`/api/v1/bookings/${bookingBId}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(201)
    const orderB1Id = ordB1.body.data.checkout.orderId as string
    const payB1Id = 'pay_UpfrontBoth001'
    fakeRz.seedPayment({
      id: payB1Id,
      orderId: orderB1Id,
      amount: 16000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'card',
      methodDetail: 'Visa credit',
      feePaise: 320,
      taxPaise: 58,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })

    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        bookingId: bookingBId,
        razorpayOrderId: orderB1Id,
        razorpayPaymentId: payB1Id,
        razorpaySignature: fakeRz.signCheckout(orderB1Id, payB1Id),
      })
      .expect(200)

    await bookingService.checkInBooking(owner.userId, bookingBId, {}, startA)
    // Checkout 165m after check-in: 120m booked + 15m grace + 30m overtime -> overtime = 30/60 * 8000 * 1.5 = 6000 paise (₹60)
    const checkoutB = await bookingService.checkOutBooking(
      owner.userId,
      bookingBId,
      {},
      new Date(startA.getTime() + 165 * 60_000),
    )
    expect(checkoutB.checkoutSummary.overtimeMinutes).toBe(30)
    expect(checkoutB.checkoutSummary.overtimeAmountPaise).toBe(6000)
    expect(checkoutB.booking.paymentStatus).toBe('PARTIALLY_PAID')
    expect(checkoutB.booking.paymentObligation?.dueAmountPaise).toBe(6000)

    // Customer pays the remaining ₹60 overtime obligation via Razorpay!
    const ordB2 = await request(app)
      .post(`/api/v1/payment-obligations/${obligationBId}/razorpay/order`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(201)
    expect(ordB2.body.data.checkout.amountPaise).toBe(6000)

    const orderB2Id = ordB2.body.data.checkout.orderId as string
    const payB2Id = 'pay_Overtime001'
    fakeRz.seedPayment({
      id: payB2Id,
      orderId: orderB2Id,
      amount: 6000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 120,
      taxPaise: 22,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })

    await request(app)
      .post('/api/v1/payments/razorpay/verify')
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .send({
        bookingId: bookingBId,
        razorpayOrderId: orderB2Id,
        razorpayPaymentId: payB2Id,
        razorpaySignature: fakeRz.signCheckout(orderB2Id, payB2Id),
      })
      .expect(200)

    const finalB = await request(app)
      .get(`/api/v1/bookings/${bookingBId}`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(200)
    expect(finalB.body.data.booking.paymentStatus).toBe('PAID')
    expect(finalB.body.data.booking.paymentObligation.dueAmountPaise).toBe(0)
  })
})
