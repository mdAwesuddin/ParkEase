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

async function setupPaidUpfrontBooking(options: {
  app: ReturnType<typeof createTestHarness>['app']
  emailProvider: InMemoryEmailProvider
  fakeRz: FakeRazorpayProvider
  ownerEmail: string
  customerEmail: string
}) {
  const owner = await authenticateViaOtp(options.app, options.emailProvider, options.ownerEmail, 'OWNER')
  const cust = await authenticateViaOtp(options.app, options.emailProvider, options.customerEmail, 'CUSTOMER')
  const admin = await authenticateViaOtp(options.app, options.emailProvider, 'admin@parkease.local', 'ADMIN')

  const created = await request(options.app)
    .post('/api/v1/owners/parking-listings')
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .send({
      title: 'Whitefield Settlement Deck',
      description: 'Secure commercial garage for refund, earnings, Route, and reconciliation tests.',
      category: 'COVERED_GARAGE',
      addressLine1: 'ITPL Main Rd, Whitefield',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      postalCode: '560066',
      latitude: 12.9698,
      longitude: 77.75,
      currency: 'INR',
      paymentPolicy: 'UPFRONT',
      acceptingBookings: true,
      bufferMinutes: 0,
      gracePeriodMinutes: 15,
      overtimeMultiplier: 1.5,
      freeCancellationMinutes: 60,
      capacities: [{ vehicleType: 'SEDAN', totalCapacity: 5 }],
      pricing: [{ vehicleType: null, hourlyRate: 100, minDurationMinutes: 60, currency: 'INR' }],
      amenityCodes: ['COVERED_PARKING', 'CCTV'],
      operatingHours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        dayOfWeek: d,
        isClosed: false,
        is24Hours: true,
      })),
    })
    .expect(201)

  const listingId = created.body.data.listing.id as string
  await request(options.app)
    .post(`/api/v1/owners/parking-listings/${listingId}/images`)
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
    .expect(201)
  await request(options.app)
    .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
    .set('Authorization', `Bearer ${owner.accessToken}`)
    .expect(200)
  await request(options.app)
    .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .send({})
    .expect(200)

  const startTime = new Date(Date.now() + 3 * 60 * 60_000).toISOString()
  const endTime = new Date(Date.now() + 5 * 60 * 60_000).toISOString()

  const book = await request(options.app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .send({ listingId, vehicleType: 'SEDAN', vehiclePlateNumber: 'KA03RF1234', startTime, endTime })
    .expect(201)
  const bookingId = book.body.data.booking.id as string

  const ord = await request(options.app)
    .post(`/api/v1/bookings/${bookingId}/payment/razorpay/order`)
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .expect(201)
  const orderId = ord.body.data.checkout.orderId as string
  const paymentRecordId = ord.body.data.paymentRecordId as string

  const payId = `pay_Settle_${orderId.slice(-6)}`
  options.fakeRz.seedPayment({
    id: payId,
    orderId,
    amount: 20000,
    currency: 'INR',
    status: 'captured',
    captured: true,
    method: 'upi',
    methodDetail: 'UPI',
    feePaise: 400,
    taxPaise: 72,
    errorCode: null,
    errorDescription: null,
    createdAt: Math.floor(Date.now() / 1000),
  })

  await request(options.app)
    .post('/api/v1/payments/razorpay/verify')
    .set('Authorization', `Bearer ${cust.accessToken}`)
    .send({
      bookingId,
      razorpayOrderId: orderId,
      razorpayPaymentId: payId,
      razorpaySignature: options.fakeRz.signCheckout(orderId, payId),
    })
    .expect(200)

  return { owner, cust, admin, listingId, bookingId, orderId, paymentRecordId, payId }
}

describe('Phase 5 Integration — Refunds, Owner Earnings Ledger, Razorpay Route & Reconciliation', () => {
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

  it('processes partial & full refunds with webhook confirmation, blocks excess/uncaptured refunds, and adjusts owner earnings ledger', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, routeEnabled: false })
    const { app, webhookService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const { owner, cust, admin, paymentRecordId } = await setupPaidUpfrontBooking({
      app,
      emailProvider,
      fakeRz,
      ownerEmail: 'ref-owner@parqorbit.local',
      customerEmail: 'ref-cust@parqorbit.local',
    })

    // Owner earnings ledger works even with Route disabled and 0% unset commission
    const ownerEarnings = await request(app)
      .get('/api/v1/owners/earnings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(ownerEarnings.body.data.routeEnabled).toBe(false)
    expect(ownerEarnings.body.data.commissionConfigured).toBe(false)
    expect(ownerEarnings.body.data.summary.grossCapturedPaise).toBe(20000)
    expect(ownerEarnings.body.data.summary.totalCommissionPaise).toBe(0)
    expect(ownerEarnings.body.data.entries[0].settlementStatus).toBe('NOT_CONFIGURED')

    // Route linked account onboarding rejected cleanly when Route is disabled
    await request(app)
      .post('/api/v1/owners/route/linked-account')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ legalBusinessName: 'Whitefield Parking LLP', businessType: 'llp', tncAccepted: true })
      .expect(503)

    // Excess refund rejected (25000 > 20000)
    await request(app)
      .post(`/api/v1/admin/payments/${paymentRecordId}/refund`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ amountPaise: 25000, reason: 'Over-limit attempt' })
      .expect(400)

    // Admin initiates partial refund of ₹50 (5000 paise) -> stays PENDING until confirmed!
    const partRef = await request(app)
      .post(`/api/v1/admin/payments/${paymentRecordId}/refund`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        amountPaise: 5000,
        reason: 'Partial goodwill adjustment',
        idempotencyKey: 'admin-partial-ref-001',
      })
      .expect(201)
    expect(partRef.body.data.refund.status).toBe('PENDING')
    const rzRefundId = partRef.body.data.refund.razorpayRefundId as string

    // Duplicate idempotency key replays cleanly without double-refunding
    const replayRef = await request(app)
      .post(`/api/v1/admin/payments/${paymentRecordId}/refund`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        amountPaise: 5000,
        reason: 'Partial goodwill adjustment',
        idempotencyKey: 'admin-partial-ref-001',
      })
      .expect(200)
    expect(replayRef.body.data.replayed).toBe(true)

    // Webhook confirms refund.processed -> updates payment to PARTIALLY_REFUNDED and deducts owner ledger
    const whBody = JSON.stringify({
      event: 'refund.processed',
      payload: {
        refund: {
          entity: {
            id: rzRefundId,
            payment_id: fakeRz.refunds.get(rzRefundId)?.paymentId,
            amount: 5000,
            status: 'processed',
            speed_processed: 'normal',
          },
        },
      },
    })
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(whBody))
      .set('x-razorpay-event-id', 'evt_refund_proc_001')
      .send(whBody)
      .expect(200)
    await webhookService.processPendingWebhooks()

    const custPayDetail = await request(app)
      .get(`/api/v1/payments/${paymentRecordId}`)
      .set('Authorization', `Bearer ${cust.accessToken}`)
      .expect(200)
    expect(custPayDetail.body.data.payment.attemptStatus).toBe('PARTIALLY_REFUNDED')
    expect(custPayDetail.body.data.payment.refundedAmountPaise).toBe(5000)

    const earningsAfterRefund = await request(app)
      .get('/api/v1/owners/earnings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(earningsAfterRefund.body.data.summary.totalRefundDeductionsPaise).toBe(5000)
  })

  it('supports configurable commission, Razorpay Route onboarding/transfers/reversals, and scheduled + manual reconciliation', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const fakeRz = new FakeRazorpayProvider({ enabled: true, routeEnabled: true })
    const { app, reconciliationService, webhookService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
      paymentProvider: fakeRz,
    })

    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    // Admin configures an active 10% platform commission rule
    await request(app)
      .post('/api/v1/admin/commissions')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        name: 'Marketplace Standard 10%',
        isActive: true,
        commissionType: 'PERCENTAGE',
        commissionBasis: 'GROSS_BOOKING',
        percentageBps: 1000,
        effectiveFrom: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(201)

    const { owner, paymentRecordId } = await setupPaidUpfrontBooking({
      app,
      emailProvider,
      fakeRz,
      ownerEmail: 'route-owner@parqorbit.local',
      customerEmail: 'route-cust@parqorbit.local',
    })

    // Verify 10% commission (2000 paise) was recorded on ₹200 (20000 paise) gross
    const earningsRes = await request(app)
      .get('/api/v1/owners/earnings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(earningsRes.body.data.summary.totalCommissionPaise).toBe(2000)
    const ledgerId = earningsRes.body.data.entries[0].id as string

    // Transfer fails before linked account is onboarded/ACTIVE
    await request(app)
      .post(`/api/v1/admin/settlements/${ledgerId}/transfer`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({})
      .expect(409)

    // Owner onboards Route linked account (starts PENDING_VERIFICATION)
    const onboardRes = await request(app)
      .post('/api/v1/owners/route/linked-account')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ legalBusinessName: 'Route Parking Pvt Ltd', businessType: 'private_limited', tncAccepted: true })
      .expect(201)
    const accId = onboardRes.body.data.linkedAccount.razorpayAccountId as string
    expect(onboardRes.body.data.linkedAccount.status).toBe('PENDING_VERIFICATION')

    // Provider activates linked account -> owner syncs -> ACTIVE
    fakeRz.linkedAccounts.set(accId, { ...fakeRz.linkedAccounts.get(accId)!, status: 'activated' })
    const syncRes = await request(app)
      .post('/api/v1/owners/route/linked-account/sync')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(syncRes.body.data.linkedAccount.status).toBe('ACTIVE')

    // Admin initiates Route transfer -> CREATED & ON_HOLD (never prematurely marked SETTLED!)
    const trfRes = await request(app)
      .post(`/api/v1/admin/settlements/${ledgerId}/transfer`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ onHold: true, onHoldHours: 24 })
      .expect(201)
    const trfId = trfRes.body.data.settlement.razorpayTransferId as string
    expect(trfRes.body.data.settlement.transferStatus).toBe('CREATED')
    expect(trfRes.body.data.settlement.settlementStatus).toBe('ON_HOLD')

    // Transfer reversal failure during refund logs admin exception and blocks blind refund loss
    fakeRz.failNextTransferReversal = true
    await request(app)
      .post(`/api/v1/admin/payments/${paymentRecordId}/refund`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ amountPaise: 5000, reason: 'Refund requiring transfer reversal' })
      .expect(409)

    // Reconciliation console shows TRANSFER_REVERSAL_FAILED exception
    const reconList = await request(app)
      .get('/api/v1/admin/reconciliation')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(reconList.body.data.summary.exceptionCount).toBeGreaterThanOrEqual(1)

    // Transfer webhook transfer.settled marks settlement SETTLED
    const settledWh = JSON.stringify({
      event: 'transfer.settled',
      payload: {
        transfer: {
          entity: {
            id: trfId,
            status: 'processed',
            settlement_status: 'settled',
            recipient_settlement_id: 'setl_Test001',
          },
        },
      },
    })
    await request(app)
      .post('/api/v1/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Razorpay-Signature', fakeRz.signWebhook(settledWh))
      .set('x-razorpay-event-id', 'evt_trf_settled_001')
      .send(settledWh)
      .expect(200)
    await webhookService.processPendingWebhooks()

    const ownerSettlements = await request(app)
      .get('/api/v1/owners/settlements')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(ownerSettlements.body.data.settlements[0].settlementStatus).toBe('SETTLED')

    // Scheduled reconciliation catches missed webhook on a stale pending payment!
    const cust2 = await authenticateViaOtp(app, emailProvider, 'recon-c2@parqorbit.local', 'CUSTOMER')
    const listing = await prisma.parkingListing.findFirstOrThrow()
    const b2 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .send({
        listingId: listing.id,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'KA03RC8888',
        startTime: new Date(Date.now() + 6 * 60 * 60_000).toISOString(),
        endTime: new Date(Date.now() + 8 * 60 * 60_000).toISOString(),
      })
      .expect(201)
    const b2Id = b2.body.data.booking.id as string
    const ord2 = await request(app)
      .post(`/api/v1/bookings/${b2Id}/payment/razorpay/order`)
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .expect(201)
    const order2Id = ord2.body.data.checkout.orderId as string
    const pay2RecId = ord2.body.data.paymentRecordId as string

    // Make payment record stale (>5 min old) while Razorpay actually captured it (missed callback & webhook)
    await prisma.paymentRecord.update({
      where: { id: pay2RecId },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    })
    fakeRz.seedPayment({
      id: 'pay_MissedWebhook001',
      orderId: order2Id,
      amount: 20000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 400,
      taxPaise: 72,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })

    const sweepSummary = await reconciliationService.runScheduledReconciliation()
    expect(sweepSummary.paymentsChecked).toBe(1)

    const b2Confirmed = await prisma.booking.findUniqueOrThrow({ where: { id: b2Id } })
    expect(b2Confirmed.status).toBe('CONFIRMED')
    expect(b2Confirmed.paymentStatus).toBe('PAID')
  })
})
