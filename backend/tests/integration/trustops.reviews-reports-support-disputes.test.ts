import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
import { BookingStatus, PaymentPolicy, PaymentStatus, VehicleType } from '@prisma/client'
import { FakeRazorpayProvider } from '../fakeRazorpayProvider.js'
import {
  InMemoryEmailProvider,
  SAMPLE_PDF_BUFFER,
  SAMPLE_PNG_BUFFER,
  authenticateViaOtp,
  createTestHarness,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

async function seedApprovedListingAndCompletedBooking(params: {
  ownerId: string
  customerId: string
  status?: BookingStatus
}) {
  const listing = await prisma.parkingListing.create({
    data: {
      ownerId: params.ownerId,
      title: 'Koramangala Tech Park Deck',
      slug: `koramangala-deck-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      description: 'Secure covered multi-level parking.',
      category: 'COVERED_GARAGE',
      addressLine1: '80 Feet Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      postalCode: '560034',
      latitude: 12.9352,
      longitude: 77.6245,
      status: 'APPROVED',
      paymentPolicy: PaymentPolicy.UPFRONT,
      publishedAt: new Date(),
    },
  })

  const booking = await prisma.booking.create({
    data: {
      bookingReference: `PQ-P6-${Math.floor(100000 + Math.random() * 899999)}`,
      listingId: listing.id,
      customerId: params.customerId,
      vehicleType: VehicleType.SEDAN,
      vehiclePlateNumber: 'KA01AB1234',
      startTime: new Date(Date.now() - 3 * 60 * 60 * 1000),
      endTime: new Date(Date.now() - 1 * 60 * 60 * 1000),
      durationMinutes: 120,
      status: params.status ?? BookingStatus.COMPLETED,
      paymentPolicy: PaymentPolicy.UPFRONT,
      selectedPaymentMode: PaymentPolicy.UPFRONT,
      paymentStatus: PaymentStatus.PAID,
      currency: 'INR',
      baseAmountPaise: 20000,
      totalAmountPaise: 20000,
      finalAmountPaise: 20000,
      pricingSnapshotJson: { hourlyRatePaise: 10000 },
    },
  })

  return { listing, booking }
}

describe('Phase 6 Integration — Reviews, Reports, Support Tickets, Disputes & Risk Monitoring', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('enforces verified review eligibility, owner response isolation, admin moderation, and marketplace reports + risk flags', async () => {
    await seedAdminUser(prisma, 'admin@parkease.local')
    const emailProvider = new InMemoryEmailProvider()
    const { app } = createTestHarness({
      prisma,
      emailProvider,
      configOverrides: { RISK_REPORT_THRESHOLD: '2' },
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'rev-owner@parqorbit.local', 'OWNER')
    const otherOwner = await authenticateViaOtp(app, emailProvider, 'other-owner@parqorbit.local', 'OWNER')
    const customer = await authenticateViaOtp(app, emailProvider, 'rev-cust@parqorbit.local', 'CUSTOMER')
    const otherCustomer = await authenticateViaOtp(app, emailProvider, 'other-cust@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const { listing, booking: completedBooking } = await seedApprovedListingAndCompletedBooking({
      ownerId: owner.userId,
      customerId: customer.userId,
      status: BookingStatus.COMPLETED,
    })
    const { booking: cancelledBooking } = await seedApprovedListingAndCompletedBooking({
      ownerId: owner.userId,
      customerId: customer.userId,
      status: BookingStatus.CANCELLED,
    })

    // Cannot review cancelled booking
    const badStatusReview = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        bookingId: cancelledBooking.id,
        rating: 1,
        comment: 'Trying to review a cancelled booking.',
      })
    expect(badStatusReview.status).toBe(409)
    expect(badStatusReview.body.error.code).toBe('REVIEW_NOT_ELIGIBLE')

    // Another customer cannot review someone else's booking
    const stolenReview = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${otherCustomer.accessToken}`)
      .send({
        bookingId: completedBooking.id,
        rating: 5,
        comment: 'Not my booking.',
      })
    expect(stolenReview.status).toBe(403)

    // Eligible customer creates review -> updates listing averageRating & reviewCount
    const createReview = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        bookingId: completedBooking.id,
        rating: 5,
        title: 'Clean & well-lit',
        comment: 'Smooth QR gate check-in and helpful security guard.',
      })
    expect(createReview.status).toBe(201)
    const reviewId = createReview.body.data.review.id as string

    // Duplicate review rejected
    const dupReview = await request(app)
      .post('/api/v1/reviews')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        bookingId: completedBooking.id,
        rating: 4,
        comment: 'Duplicate attempt.',
      })
    expect(dupReview.status).toBe(409)
    expect(dupReview.body.error.code).toBe('DUPLICATE_REVIEW')

    // Public listing review query returns real summary
    const pubReviews = await request(app).get(`/api/v1/reviews?listingId=${listing.id}`)
    expect(pubReviews.status).toBe(200)
    expect(pubReviews.body.data.ratingSummary.reviewCount).toBe(1)
    expect(pubReviews.body.data.ratingSummary.averageRating).toBe(5)

    // Other owner cannot respond; actual listing owner can respond once
    const wrongOwnerResp = await request(app)
      .post(`/api/v1/reviews/${reviewId}/response`)
      .set('Authorization', `Bearer ${otherOwner.accessToken}`)
      .send({ body: 'Unauthorized owner reply' })
    expect(wrongOwnerResp.status).toBe(403)

    const ownerResp = await request(app)
      .post(`/api/v1/reviews/${reviewId}/response`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ body: 'Thank you for parking with us!' })
    expect(ownerResp.status).toBe(201)

    // Customer & OtherCustomer submit reports -> triggers operational risk flag at threshold 2
    const report1 = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        targetType: 'LISTING',
        targetId: listing.id,
        category: 'MISLEADING_PRICING',
        description: 'Posted sign showed a different rate.',
      })
    expect(report1.status).toBe(201)

    // Duplicate report by same user blocked
    const dupReport = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        targetType: 'LISTING',
        targetId: listing.id,
        category: 'MISLEADING_PRICING',
      })
    expect(dupReport.status).toBe(409)

    const report2 = await request(app)
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${otherCustomer.accessToken}`)
      .send({
        targetType: 'LISTING',
        targetId: listing.id,
        category: 'INCORRECT_LISTING_INFO',
        description: 'Entrance pin is on the adjacent lane.',
      })
    expect(report2.status).toBe(201)

    // Risk flag generated (advisory only — owner NOT auto-suspended!)
    const flagsRes = await request(app)
      .get('/api/v1/admin/operational-risk-flags')
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(flagsRes.status).toBe(200)
    expect(flagsRes.body.data.flags.length).toBeGreaterThanOrEqual(1)

    // Admin hides review -> listing rating summary recalculates to 0
    const modRes = await request(app)
      .post(`/api/v1/admin/reviews/${reviewId}/moderate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        targetPart: 'REVIEW',
        status: 'HIDDEN',
        reason: 'Temporarily hidden during pricing verification.',
      })
    expect(modRes.status).toBe(200)

    const pubAfterHide = await request(app).get(`/api/v1/reviews?listingId=${listing.id}`)
    expect(pubAfterHide.body.data.ratingSummary.reviewCount).toBe(0)
  })

  it('enforces support ticket ownership, hidden internal notes, private attachments, and booking dispute resolution via Phase 5 RefundService', async () => {
    await seedAdminUser(prisma, 'admin@parkease.local')
    const fakeRazorpay = new FakeRazorpayProvider()
    const emailProvider = new InMemoryEmailProvider()
    const { app } = createTestHarness({
      prisma,
      emailProvider,
      paymentProvider: fakeRazorpay,
      configOverrides: {
        PAYMENTS_ENABLED: 'true',
        RAZORPAY_MODE: 'test',
        RAZORPAY_KEY_ID: 'rzp_test_phase6key001',
        RAZORPAY_KEY_SECRET: 'test-razorpay-key-secret-123456',
        RAZORPAY_WEBHOOK_SECRET: 'test-razorpay-webhook-secret-999',
      },
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'sup-owner@parqorbit.local', 'OWNER')
    const customer = await authenticateViaOtp(app, emailProvider, 'sup-cust@parqorbit.local', 'CUSTOMER')
    const intruder = await authenticateViaOtp(app, emailProvider, 'intruder@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const { booking } = await seedApprovedListingAndCompletedBooking({
      ownerId: owner.userId,
      customerId: customer.userId,
      status: BookingStatus.COMPLETED,
    })

    // Seed a captured PaymentRecord (and mirror it in FakeRazorpayProvider) so dispute resolution can invoke real Phase 5 RefundService
    const order = await fakeRazorpay.createOrder({
      amountPaise: 20000,
      currency: 'INR',
      receipt: `rcpt-p6-${booking.bookingReference}`,
      notes: { bookingRef: booking.bookingReference },
    })
    const seededPayment = fakeRazorpay.seedPayment({
      id: 'pay_TestPhase6001',
      orderId: order.id,
      amount: 20000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'test@upi',
      feePaise: 400,
      taxPaise: 72,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })
    const paymentRecord = await prisma.paymentRecord.create({
      data: {
        bookingId: booking.id,
        customerId: customer.userId,
        provider: 'RAZORPAY',
        purpose: 'UPFRONT_BOOKING',
        attemptStatus: 'CAPTURED',
        status: PaymentStatus.PAID,
        amountPaise: 20000,
        currency: 'INR',
        razorpayOrderId: order.id,
        razorpayPaymentId: seededPayment.id,
        razorpaySignatureVerified: true,
        capturedAt: new Date(),
      },
    })

    // 1. Support ticket creation, attachment ownership, and internal note isolation
    const ticketRes = await request(app)
      .post('/api/v1/support/tickets')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        category: 'BOOKING_ISSUE',
        priority: 'HIGH',
        subject: 'Gate barrier took 20 minutes',
        description: 'Had to wait outside the basement entry barrier for 20 minutes.',
        bookingId: booking.id,
      })
    expect(ticketRes.status).toBe(201)
    const ticketId = ticketRes.body.data.ticket.id as string

    // Intruder cannot read customer's ticket
    const intruderTicket = await request(app)
      .get(`/api/v1/support/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${intruder.accessToken}`)
    expect(intruderTicket.status).toBe(403)

    // Upload private attachment
    const attRes = await request(app)
      .post(`/api/v1/support/tickets/${ticketId}/attachments`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .attach('file', SAMPLE_PNG_BUFFER, 'gate-photo.png')
    expect(attRes.status).toBe(201)
    const attachmentId = attRes.body.data.attachment.id as string

    const intruderDownload = await request(app)
      .get(`/api/v1/support/attachments/${attachmentId}`)
      .set('Authorization', `Bearer ${intruder.accessToken}`)
    expect(intruderDownload.status).toBe(403)

    // Admin adds an INTERNAL NOTE + a public reply
    const internalRes = await request(app)
      .post(`/api/v1/admin/support/tickets/${ticketId}/reply`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ body: 'SECRET INTERNAL FRAUD CHECK NOTE', isInternalNote: true })
    expect(internalRes.status).toBe(201)

    const publicReplyRes = await request(app)
      .post(`/api/v1/admin/support/tickets/${ticketId}/reply`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ body: 'We are looking into the gate delay.', isInternalNote: false })
    expect(publicReplyRes.status).toBe(201)

    // Customer must NEVER see the internal note!
    const customerTicketView = await request(app)
      .get(`/api/v1/support/tickets/${ticketId}`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
    expect(customerTicketView.status).toBe(200)
    const bodies = (customerTicketView.body.data.ticket.messages as Array<{ body: string }>).map(
      (m) => m.body,
    )
    expect(bodies).toContain('We are looking into the gate delay.')
    expect(bodies).not.toContain('SECRET INTERNAL FRAUD CHECK NOTE')

    // Admin resolves ticket
    const resolveTicketRes = await request(app)
      .post(`/api/v1/admin/support/tickets/${ticketId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ status: 'RESOLVED', resolutionSummary: 'Issue escalated to facility operations.' })
    expect(resolveTicketRes.status).toBe(200)

    // 2. Booking dispute creation, evidence upload, and resolution with Phase 5 partial refund
    const disputeRes = await request(app)
      .post(`/api/v1/bookings/${booking.id}/disputes`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        reason: 'INCORRECT_CHARGES',
        description: 'Barrier malfunction delayed exit by 20 minutes.',
      })
    expect(disputeRes.status).toBe(201)
    const disputeId = disputeRes.body.data.dispute.id as string

    const evRes = await request(app)
      .post(`/api/v1/disputes/${disputeId}/evidence`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .field('caption', 'Exit receipt PDF')
      .attach('file', SAMPLE_PDF_BUFFER, 'receipt.pdf')
    expect(evRes.status).toBe(201)
    const evidenceId = evRes.body.data.evidence.id as string

    const intruderEvidence = await request(app)
      .get(`/api/v1/disputes/evidence/${evidenceId}`)
      .set('Authorization', `Bearer ${intruder.accessToken}`)
    expect(intruderEvidence.status).toBe(403)

    // Admin resolves dispute AND triggers authorized ₹50 (5000 paise) partial refund via Phase 5 RefundService
    const resolveDisputeRes = await request(app)
      .post(`/api/v1/admin/disputes/${disputeId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        status: 'RESOLVED',
        resolutionOutcome: 'PARTIAL_REFUND_INITIATED',
        resolutionSummary: 'Approved ₹50 partial refund for verified gate delay.',
        triggerRefundPaymentId: paymentRecord.id,
        refundAmountPaise: 5000,
      })
    expect(resolveDisputeRes.status).toBe(200)
    expect(resolveDisputeRes.body.data.dispute.status).toBe('RESOLVED')
    expect(resolveDisputeRes.body.data.dispute.linkedRefundId).toBeTruthy()
    expect(resolveDisputeRes.body.data.refund.amountPaise).toBe(5000)

    // Admin Overview reflects all Phase 6 operational groups cleanly
    const overviewRes = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(overviewRes.status).toBe(200)
    expect(overviewRes.body.data.summary.customers.total).toBeGreaterThanOrEqual(2)
    expect(overviewRes.body.data.summary.owners.total).toBeGreaterThanOrEqual(1)
    expect(overviewRes.body.data.summary.trustAndOperations).toBeDefined()
  })
})
