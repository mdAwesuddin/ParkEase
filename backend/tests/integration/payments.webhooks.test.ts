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

async function createUpfrontBookingOrder(
  app: ReturnType<typeof createTestHarness>['app'],
  emailProvider: InMemoryEmailProvider,
) {
  const owner = await authenticateViaOtp(app, emailProvider, 'wh-owner@parqorbit.local', 'OWNER')
  const cust = await authenticateViaOtp(app, emailProvider, 'wh-cust@parqorbit.local', 'CUSTOMER')
  const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

  const created = await request(app)
    .post('/api/v1/owners/parking-listings')
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .send({
      title: 'HSR Webhook Plaza',
      description: 'Multi-level covered parking plaza for webhook verification tests.',
      category: 'COVERED_GARAGE',
      addressLine1: '27th Main, HSR Layout',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      postalCode: '560102',
      latitude: 12.9121,
      longitude: 77.6446,
      currency: 'INR',
      paymentPolicy: 'UPFRONT',
      acceptingBookings: true,
      bufferMinutes: 0,
      gracePeriodMinutes: 15,
      overtimeMultiplier: 1.5,
      freeCancellationMinutes: 60,
      capacities: [{ vehicleType: 'SEDAN', totalCapacity: 3 }],
      pricing: [{ vehicleType: null, hourlyRate: 100, minDurationMinutes: 60, currency: 'INR' }],
      amenityCodes: ['COVERED_PARKING'],
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        dayOfWeek: d,
        isClosed: false,
        is24Hours: true,
      })),
    })
    .expect(201)

  const listingId = created.body.data.listing.id as string
  await request(app)
    .post(`/api/v1/owners/parking-listings/${listingId}/images`)
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
    .expect(201)
  await request(app)
    .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .expect(200)
  await request(app)
    .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
    .expect(200)

  const startTime = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
  const endTime = new Date(Date.now() + 4 * 60 * 60_000).toISOString()

  const book = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .send({ listingId, vehicleType: 'SEDAN', vehiclePlateNumber: 'KA01WH9999', startTime, endTime })
    .expect(201)
  const bookingId = book.body.data.booking.id as string

  const ord = await request(app)
    .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .expect(201)

  return {
    owner,
    cust,
    admin,
    bookingId,
    orderId: ord.body.data.checkout.orderId as string,
    paymentRecordId: ord.body.data.paymentRecordId as string,
  }
}

describe('Phase 5 Integration — Razorpay Raw-Body Webhooks, Deduplication, Out-of-Order & Retry Recovery', () => {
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

  it('enforces raw-body HMAC signature, deduplicates by event ID, and handles out-of-order failed/captured & non-regression safely', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, autoCapture: true })
    const { app, webhookService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const { cust, admin, bookingId, orderId, paymentRecordId } = await createUpfrontBookingOrder(
      app,
      emailProvider,
    )

    const payId = 'pay_WebhookFlow001'
    const rawFailedBody = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: payId,
            order_id: orderId,
            amount: 20000,
            currency: 'INR',
            status: 'failed',
            error_description: 'UPI collect timed out',
          },
        },
      },
    })

    // Missing signature -> 400
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .send(rawFailedBody)
      .expect(400)

    // Invalid signature -> 401
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', 'invalid_signature_value')
      .set('x-razorpay-event-id', 'evt_bad_001')
      .send(rawFailedBody)
      .expect(401)

    // Valid signature on modified payload -> 401
    const sigForOriginal = fakeRz.signWebhook(rawFailedBody)
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sigForOriginal)
      .set('x-razorpay-event-id', 'evt_tampered_001')
      .send(`${rawFailedBody} `)
      .expect(401)

    // 1. Valid payment.failed arrives first
    const failWh = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sigForOriginal)
      .set('x-razorpay-event-id', 'evt_fail_001')
      .send(rawFailedBody)
      .expect(200)
    expect(failWh.body.data.accepted).toBe(true)
    expect(failWh.body.data.duplicate).toBe(false)

    // Duplicate delivery of evt_fail_001 -> deduplicated
    const dupFailWh = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', sigForOriginal)
      .set('x-razorpay-event-id', 'evt_fail_001')
      .send(rawFailedBody)
      .expect(200)
    expect(dupFailWh.body.data.duplicate).toBe(true)

    await webhookService.processPendingWebhooks()
    const afterFail = await prisma.paymentRecord.findUniqueOrThrow({ where: { id: paymentRecordId } })
    expect(afterFail.attemptStatus).toBe('FAILED')

    // 2. Out-of-order: payment.authorized arrives without capture -> booking STILL NOT confirmed!
    fakeRz.seedPayment({
      id: payId,
      orderId,
      amount: 20000,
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

    const rawAuthBody = JSON.stringify({
      event: 'payment.authorized',
      payload: { payment: { entity: { id: payId, order_id: orderId, amount: 20000, currency: 'INR', status: 'authorized' } } },
    })
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(rawAuthBody))
      .set('x-razorpay-event-id', 'evt_auth_002')
      .send(rawAuthBody)
      .expect(200)

    await webhookService.processPendingWebhooks()
    const bookingAfterAuth = await prisma.booking.findUniqueOrThrow({ where: { id: bookingId } })
    expect(bookingAfterAuth.status).toBe('PENDING_PAYMENT')

    // 3. payment.captured arrives, temporarily fails on provider fetch -> worker retries and succeeds!
    fakeRz.seedPayment({
      ...fakeRz.payments.get(payId)!,
      status: 'captured',
      captured: true,
      feePaise: 400,
      taxPaise: 72,
    })
    fakeRz.failNextFetchPayment = true

    const rawCapBody = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: payId, order_id: orderId, amount: 20000, currency: 'INR', status: 'captured' } } },
    })
    const capRes = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(rawCapBody))
      .set('x-razorpay-event-id', 'evt_cap_003')
      .send(rawCapBody)
      .expect(200)
    const capWebhookId = capRes.body.data.webhookEventId as string

    // Wait briefly for setImmediate attempt (which hits failNextFetchPayment), then admin manual retry recovers it!
    await new Promise((r) => setTimeout(r, 150))
    const retryRes = await request(app)
      .post(`/api/v1/admin/webhooks/${capWebhookId}/retry`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(retryRes.body.data.webhook.status).toBe('PROCESSED')

    const bookingConfirmed = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(200)
    expect(bookingConfirmed.body.data.booking.status).toBe('CONFIRMED')
    expect(bookingConfirmed.body.data.booking.paymentStatus).toBe('PAID')

    // 4. Late payment.failed arrives AFTER capture -> MUST NOT regress CAPTURED to FAILED!
    const lateFailBody = JSON.stringify({
      event: 'payment.failed',
      payload: { payment: { entity: { id: payId, order_id: orderId, amount: 20000, currency: 'INR', status: 'failed' } } },
    })
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(lateFailBody))
      .set('x-razorpay-event-id', 'evt_late_fail_004')
      .send(lateFailBody)
      .expect(200)
    await webhookService.processPendingWebhooks()

    const stillCaptured = await prisma.paymentRecord.findUniqueOrThrow({ where: { id: paymentRecordId } })
    expect(stillCaptured.attemptStatus).toBe('CAPTURED')

    // 5. Unknown webhook event safely marked IGNORED
    const unknownBody = JSON.stringify({ event: 'virtual_account.credited', payload: {} })
    const unkRes = await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(unknownBody))
      .set('x-razorpay-event-id', 'evt_unknown_005')
      .send(unknownBody)
      .expect(200)
    await new Promise((r) => setTimeout(r, 100))
    await webhookService.processPendingWebhooks()
    const unkRow = await prisma.paymentWebhookEvent.findUniqueOrThrow({
      where: { id: unkRes.body.data.webhookEventId },
    })
    expect(unkRow.status).toBe('IGNORED')
  })
})
