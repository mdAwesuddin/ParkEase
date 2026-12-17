import {
  BillingInterval,
  DiscountType,
  FeaturedPlacementType,
  ListingStatus,
  PaymentAttemptStatus,
  PaymentPolicy,
  PaymentProviderType,
  PaymentStatus,
  RefundReasonCategory,
  RefundStatus,
  Role,
  SubscriptionStatus,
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

async function seedListing(ownerId: string, opts: { city?: string; status?: ListingStatus; title?: string } = {}) {
  const city = opts.city ?? 'Hyderabad'
  const status = opts.status ?? ListingStatus.APPROVED
  const listing = await prisma.parkingListing.create({
    data: {
      ownerId,
      title: opts.title ?? `Facility ${city} ${Math.random().toString(36).slice(2, 6)}`,
      slug: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      description: 'Verified covered garage with EV bays and 24x7 security.',
      category: 'COVERED_GARAGE',
      addressLine1: '42 Financial District Rd',
      city,
      state: 'Telangana',
      country: 'India',
      postalCode: '500032',
      latitude: 17.4239,
      longitude: 78.3489,
      currency: 'INR',
      paymentPolicy: PaymentPolicy.UPFRONT,
      acceptingBookings: true,
      status,
      publishedAt: status === ListingStatus.APPROVED ? new Date() : null,
      capacities: { create: [{ vehicleType: VehicleType.SEDAN, totalCapacity: 5 }] },
      pricing: {
        create: [{ vehicleType: VehicleType.SEDAN, hourlyRate: 100, minDurationMinutes: 60, currency: 'INR' }],
      },
      operatingHours: {
        create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, isClosed: false, is24Hours: true })),
      },
    },
  })
  await prisma.$executeRaw`
    UPDATE "parking_listings"
    SET "location" = ST_SetSRID(ST_MakePoint(78.3489, 17.4239), 4326)::geography
    WHERE "id" = ${listing.id}::uuid
  `
  return listing
}

describe('Phase 8 Integration — Subscriptions, Commissions, Featured Listings, Campaigns, Analytics & SEO', () => {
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
    fakeRazorpay.orders.clear()
    fakeRazorpay.payments.clear()
    fakeRazorpay.subscriptions.clear()
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('enforces subscription payment verification, webhook renewal/failure/dedupe, maxActiveListings entitlement, and non-destructive expiry', async () => {
    const admin = await seedAdminUser(prisma, 'admin-sub@parqorbit.test')
    const adminAuth = await authenticateViaOtp(bundle.app, emailProvider, admin.email, Role.ADMIN)
    const ownerAuth = await authenticateViaOtp(bundle.app, emailProvider, 'owner-sub@parqorbit.test', Role.OWNER)

    // Admin creates a Paid Growth plan with Razorpay plan ID & maxActiveListings=1
    const planRes = await request(bundle.app)
      .post('/api/v1/admin/subscriptions/plans')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'GROWTH_TEST',
        name: 'Growth Test Plan',
        monthlyPricePaise: 99900,
        annualPricePaise: 999900,
        currency: 'INR',
        trialDays: 0,
        gracePeriodDays: 7,
        maxActiveListings: 1,
        promotionsAllowed: true,
        maxActivePromotions: 2,
        featuredListingSlots: 1,
        razorpayMonthlyPlanId: 'plan_TestMonthly01',
        isActive: true,
      })
    expect(planRes.status).toBe(201)
    const planId: string = planRes.body.data.plan.id

    // Owner initiates paid checkout -> subscription starts in PAST_DUE (NEVER ACTIVE without payment!)
    const checkoutRes = await request(bundle.app)
      .post('/api/v1/owners/subscription/checkout')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({ planId, billingInterval: BillingInterval.MONTHLY })
    expect(checkoutRes.status).toBe(201)
    expect(checkoutRes.body.data.requiresPayment).toBe(true)
    expect(checkoutRes.body.data.subscription.status).toBe(SubscriptionStatus.PAST_DUE)

    const subscriptionId: string = checkoutRes.body.data.subscription.id
    const rzpSubId: string = checkoutRes.body.data.checkout.razorpaySubscriptionId

    // Forged callback signature MUST be rejected (400)
    const forgedVerify = await request(bundle.app)
      .post('/api/v1/owners/subscription/verify')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({
        subscriptionId,
        razorpaySubscriptionId: rzpSubId,
        razorpayPaymentId: 'pay_Forged001',
        razorpaySignature: 'a'.repeat(64),
      })
    expect(forgedVerify.status).toBe(400)
    expect(forgedVerify.body.error.code).toBe('PAYMENT_SIGNATURE_INVALID')

    // Seed captured payment at FakeRazorpay & verify with authentic HMAC signature
    fakeRazorpay.seedPayment({
      id: 'pay_SubReal001',
      orderId: null,
      amount: 99900,
      currency: 'INR',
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
    const validSig = fakeRazorpay.signSubscriptionCheckout('pay_SubReal001', rzpSubId)

    const verifyRes = await request(bundle.app)
      .post('/api/v1/owners/subscription/verify')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({
        subscriptionId,
        razorpaySubscriptionId: rzpSubId,
        razorpayPaymentId: 'pay_SubReal001',
        razorpaySignature: validSig,
      })
    expect(verifyRes.status).toBe(200)
    expect(verifyRes.body.data.subscription.status).toBe(SubscriptionStatus.ACTIVE)

    // Entitlement enforcement: owner already has 1 APPROVED listing -> submitting 2nd listing MUST fail (403)
    const existingApproved = await seedListing(ownerAuth.userId, { status: ListingStatus.APPROVED })
    const secondDraft = await seedListing(ownerAuth.userId, { status: ListingStatus.DRAFT })
    const submitSecondRes = await request(bundle.app)
      .post(`/api/v1/owners/parking-listings/${secondDraft.id}/submit`)
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
    expect(submitSecondRes.status).toBe(403)
    expect(submitSecondRes.body.error.code).toBe('SUBSCRIPTION_ENTITLEMENT_EXCEEDED')

    // Razorpay recurring webhook: subscription.charged + duplicate webhook deduplication
    const chargedPayload = JSON.stringify({
      event: 'subscription.charged',
      payload: {
        subscription: { entity: { id: rzpSubId, status: 'active' } },
        payment: { entity: { id: 'pay_Renew001', amount: 99900, currency: 'INR', status: 'captured' } },
      },
    })
    const webhookSig = fakeRazorpay.signWebhook(chargedPayload)

    const wh1 = await request(bundle.app)
      .post('/api/v1/payments/razorpay/subscription-webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .set('x-razorpay-event-id', 'evt_sub_charged_001')
      .send(chargedPayload)
    expect(wh1.status).toBe(200)
    await bundle.webhookService.processPendingWebhooks()

    // Duplicate delivery with same event-id must be deduplicated cleanly
    const wh2 = await request(bundle.app)
      .post('/api/v1/payments/razorpay/subscription-webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', webhookSig)
      .set('x-razorpay-event-id', 'evt_sub_charged_001')
      .send(chargedPayload)
    expect(wh2.status).toBe(200)
    expect(wh2.body.data.duplicate).toBe(true)

    const renewalPayments = await prisma.subscriptionPayment.findMany({
      where: { razorpayPaymentId: 'pay_Renew001' },
    })
    expect(renewalPayments).toHaveLength(1)

    // Failed renewal webhook moves subscription to PAST_DUE with grace period
    const failedPayload = JSON.stringify({
      event: 'invoice.payment_failed',
      payload: {
        invoice: { entity: { id: 'inv_Fail001', subscription_id: rzpSubId, status: 'expired' } },
        payment: { entity: { id: 'pay_Fail001', amount: 99900, error_description: 'Card declined' } },
      },
    })
    const failSig = fakeRazorpay.signWebhook(failedPayload)
    const whFail = await request(bundle.app)
      .post('/api/v1/payments/razorpay/subscription-webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', failSig)
      .set('x-razorpay-event-id', 'evt_sub_fail_001')
      .send(failedPayload)
    expect(whFail.status).toBe(200)
    await bundle.webhookService.processPendingWebhooks()

    const pastDueSub = await prisma.ownerSubscription.findUniqueOrThrow({ where: { id: subscriptionId } })
    expect(pastDueSub.status).toBe(SubscriptionStatus.PAST_DUE)
    expect(pastDueSub.gracePeriodEndsAt).not.toBeNull()

    // Expire grace period -> sweepExpiredSubscriptions sets EXPIRED without deleting existing listing!
    await prisma.ownerSubscription.update({
      where: { id: subscriptionId },
      data: { gracePeriodEndsAt: new Date(Date.now() - 1000) },
    })
    const sweep = await bundle.subscriptionService.sweepExpiredSubscriptions()
    expect(sweep.expiredGrace).toBe(1)

    const stillExists = await prisma.parkingListing.findUnique({ where: { id: existingApproved.id } })
    expect(stillExists?.status).toBe(ListingStatus.APPROVED)
  })

  it('verifies featured listing eligibility, sponsored disclosure, suspension exclusion, scoped commissions, growth analytics accuracy & SEO', async () => {
    const admin = await seedAdminUser(prisma, 'admin-bi@parqorbit.test')
    const adminAuth = await authenticateViaOtp(bundle.app, emailProvider, admin.email, Role.ADMIN)
    const ownerAuth = await authenticateViaOtp(bundle.app, emailProvider, 'owner-bi@parqorbit.test', Role.OWNER)
    const custAuth = await authenticateViaOtp(bundle.app, emailProvider, 'cust-bi@parqorbit.test', Role.CUSTOMER)

    const approvedListing = await seedListing(ownerAuth.userId, {
      city: 'Hyderabad',
      status: ListingStatus.APPROVED,
      title: 'Featured Gachibowli Hub',
    })
    const draftListing = await seedListing(ownerAuth.userId, {
      city: 'Hyderabad',
      status: ListingStatus.DRAFT,
      title: 'Draft Unapproved Lot',
    })

    // Admin creates featured package (₹500 = 50000 paise)
    const pkgRes = await request(bundle.app)
      .post('/api/v1/admin/featured-packages')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        code: 'SPOTLIGHT_7D',
        name: '7-Day Search Spotlight',
        placementType: FeaturedPlacementType.SPONSORED_SLOT,
        durationDays: 7,
        pricePaise: 50000,
        currency: 'INR',
        boostPriority: 50,
        isActive: true,
      })
    expect(pkgRes.status).toBe(201)
    const packageId: string = pkgRes.body.data.package.id

    // Draft listing CANNOT be featured (400)
    const draftFeatRes = await request(bundle.app)
      .post('/api/v1/owners/featured-listings')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({ listingId: draftListing.id, packageId })
    expect(draftFeatRes.status).toBe(400)
    expect(draftFeatRes.body.error.code).toBe('FEATURED_LISTING_INELIGIBLE')

    // Approved listing creates Razorpay order & verifies payment -> ACTIVE
    const featRes = await request(bundle.app)
      .post('/api/v1/owners/featured-listings')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({ listingId: approvedListing.id, packageId })
    expect(featRes.status).toBe(201)
    const flId: string = featRes.body.data.featuredListing.id
    const orderId: string = featRes.body.data.checkout.razorpayOrderId

    fakeRazorpay.seedPayment({
      id: 'pay_Feat001',
      orderId,
      amount: 50000,
      currency: 'INR',
      status: 'captured',
      captured: true,
      method: 'upi',
      methodDetail: 'UPI',
      feePaise: 0,
      taxPaise: 0,
      errorCode: null,
      errorDescription: null,
      createdAt: Math.floor(Date.now() / 1000),
    })
    const featSig = fakeRazorpay.signCheckout(orderId, 'pay_Feat001')

    const verifyFeatRes = await request(bundle.app)
      .post('/api/v1/owners/featured-listings/verify')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({
        featuredListingId: flId,
        razorpayOrderId: orderId,
        razorpayPaymentId: 'pay_Feat001',
        razorpaySignature: featSig,
      })
    expect(verifyFeatRes.status).toBe(200)
    expect(verifyFeatRes.body.data.featuredListing.status).toBe('ACTIVE')

    // Duplicate active placement rejected (409)
    const dupFeatRes = await request(bundle.app)
      .post('/api/v1/owners/featured-listings')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({ listingId: approvedListing.id, packageId })
    expect(dupFeatRes.status).toBe(409)

    // Public search returns transparent sponsorship disclosure
    const searchRes = await request(bundle.app).get('/api/v1/parking/search?city=Hyderabad')
    expect(searchRes.status).toBe(200)
    expect(searchRes.body.data.listings).toHaveLength(1)
    expect(searchRes.body.data.listings[0].sponsorship.isSponsored).toBe(true)
    expect(searchRes.body.data.listings[0].sponsorship.badgeLabel).toBe('Sponsored')

    // SEO city & sitemap endpoints return real approved listings only, and 404 for empty cities
    const seoCitiesRes = await request(bundle.app).get('/api/v1/seo/cities')
    expect(seoCitiesRes.status).toBe(200)
    expect(seoCitiesRes.body.data.cities[0].slug).toBe('hyderabad')

    const seoHydRes = await request(bundle.app).get('/api/v1/seo/cities/hyderabad')
    expect(seoHydRes.status).toBe(200)
    expect(seoHydRes.body.data.approvedListingsCount).toBe(1)

    const seoEmptyRes = await request(bundle.app).get('/api/v1/seo/cities/nonexistent-city')
    expect(seoEmptyRes.status).toBe(404)

    const sitemapRes = await request(bundle.app).get('/api/v1/seo/sitemap.xml')
    expect(sitemapRes.status).toBe(200)
    expect(sitemapRes.text).toContain('/parking-in/hyderabad')

    // Suspending the listing MUST immediately exclude it from search even though FeaturedListing is ACTIVE!
    await prisma.parkingListing.update({
      where: { id: approvedListing.id },
      data: { status: ListingStatus.SUSPENDED },
    })
    const searchAfterSuspend = await request(bundle.app).get('/api/v1/parking/search?city=Hyderabad')
    expect(searchAfterSuspend.body.data.listings).toHaveLength(0)

    // Scoped Commission check: default unset rate is 0% until admin configures a rule
    const commDefault = await bundle.earningsService.getActiveCommissionRule(
      prisma,
      PaymentPolicy.UPFRONT,
      new Date(),
      { ownerId: ownerAuth.userId, listingId: approvedListing.id },
    )
    expect(commDefault).toBeNull()

    // Admin creates 10% global commission + 5% listing-specific override -> listing override wins!
    await request(bundle.app)
      .post('/api/v1/admin/monetization/commissions')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ name: 'Global 10%', commissionPercentBps: 1000, fixedFeePaise: 0, isActive: true })
    await request(bundle.app)
      .post('/api/v1/admin/monetization/commissions')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        name: 'Listing 5% Promo',
        commissionPercentBps: 500,
        fixedFeePaise: 0,
        listingId: approvedListing.id,
        isActive: true,
      })

    const resolvedRule = await bundle.earningsService.getActiveCommissionRule(
      prisma,
      PaymentPolicy.UPFRONT,
      new Date(),
      { ownerId: ownerAuth.userId, listingId: approvedListing.id },
    )
    expect(resolvedRule?.percentageBps).toBe(500)

    // Growth Analytics financial integrity: seed 1 CAPTURED booking payment (₹300), 1 FAILED payment (₹900),
    // and 1 PROCESSED refund (₹100) -> revenue must count ONLY ₹300 captured, ₹200 refund-adjusted, plus ₹500 featured!
    const booking = await prisma.booking.create({
      data: {
        bookingReference: 'PQ-BI-0001',
        listingId: approvedListing.id,
        customerId: custAuth.userId,
        vehicleType: VehicleType.SEDAN,
        vehiclePlateNumber: 'TS09BI0001',
        startTime: new Date(),
        endTime: new Date(Date.now() + 3600_000),
        durationMinutes: 60,
        status: 'COMPLETED',
        paymentPolicy: PaymentPolicy.UPFRONT,
        selectedPaymentMode: 'UPFRONT',
        paymentStatus: PaymentStatus.PARTIALLY_REFUNDED,
        currency: 'INR',
        baseAmountPaise: 30000,
        additionalChargesPaise: 0,
        discountPaise: 0,
        totalAmountPaise: 30000,
        amountPayableNowPaise: 30000,
        amountPayableLaterPaise: 0,
        pricingSnapshotJson: {},
      },
    })
    const capturedPr = await prisma.paymentRecord.create({
      data: {
        bookingId: booking.id,
        customerId: custAuth.userId,
        provider: PaymentProviderType.RAZORPAY,
        amountPaise: 30000,
        currency: 'INR',
        status: PaymentStatus.PAID,
        attemptStatus: PaymentAttemptStatus.CAPTURED,
        capturedAt: new Date(),
      },
    })
    await prisma.paymentRecord.create({
      data: {
        bookingId: booking.id,
        customerId: custAuth.userId,
        provider: PaymentProviderType.RAZORPAY,
        amountPaise: 90000,
        currency: 'INR',
        status: PaymentStatus.FAILED,
        attemptStatus: PaymentAttemptStatus.FAILED,
      },
    })
    await prisma.paymentRefund.create({
      data: {
        bookingId: booking.id,
        paymentRecordId: capturedPr.id,
        initiatorRole: 'ADMIN',
        internalRefundReference: 'RFD-BI-001',
        idempotencyKey: 'rfd-bi-001',
        reasonCategory: RefundReasonCategory.CUSTOMER_CANCELLATION,
        amountPaise: 10000,
        currency: 'INR',
        status: RefundStatus.PROCESSED,
        reason: 'Partial goodwill refund',
        processedAt: new Date(),
      },
    })

    const growthRes = await request(bundle.app)
      .get('/api/v1/admin/growth/overview')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
    expect(growthRes.status).toBe(200)
    expect(growthRes.body.data.revenue.capturedCustomerPaymentsPaise).toBe(30000)
    expect(growthRes.body.data.revenue.processedRefundsPaise).toBe(10000)
    expect(growthRes.body.data.revenue.refundAdjustedBookingVolumePaise).toBe(20000)
    expect(growthRes.body.data.revenue.promotionFeaturedRevenuePaise).toBe(50000)

    // CSV export works cleanly
    const csvRes = await request(bundle.app)
      .get('/api/v1/admin/growth/overview?format=csv')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
    expect(csvRes.status).toBe(200)
    expect(csvRes.headers['content-type']).toContain('text/csv')
    expect(csvRes.text).toContain('Captured Customer Payments (Paise),30000')

    // Owner promotion campaign creation + Admin disable
    const ownerPromoRes = await request(bundle.app)
      .post('/api/v1/owners/promotions')
      .set('Authorization', `Bearer ${ownerAuth.accessToken}`)
      .send({
        name: 'Weekend 10% Off',
        eligibleListingIds: [approvedListing.id],
        discountType: DiscountType.PERCENTAGE,
        discountValue: 1000,
        minBookingDurationMinutes: 60,
        applicableVehicleTypes: [],
        startsAt: new Date(Date.now() - 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 86400_000).toISOString(),
        budgetCapPaise: 10000,
        activateImmediately: true,
      })
    expect(ownerPromoRes.status).toBe(201)
    const promoId: string = ownerPromoRes.body.data.promotion.id

    const disablePromoRes = await request(bundle.app)
      .post(`/api/v1/admin/promotions/${promoId}/disable`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ reason: 'Violates promotional transparency policy.' })
    expect(disablePromoRes.status).toBe(200)
    expect(disablePromoRes.body.data.promotion.status).toBe('DISABLED_BY_ADMIN')

    // Notification opt-out preference enforcement on campaign broadcast
    await request(bundle.app)
      .patch('/api/v1/users/notification-preferences')
      .set('Authorization', `Bearer ${custAuth.accessToken}`)
      .send({ marketingEmailsEnabled: false })

    const campRes = await request(bundle.app)
      .post('/api/v1/admin/campaigns')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({
        name: 'Festive Commuter Drive',
        campaignType: 'COUPON',
        startsAt: new Date(Date.now() - 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 86400_000).toISOString(),
        budgetCapPaise: 50000,
        targetAudience: { roles: ['CUSTOMER'] },
      })
    expect(campRes.status).toBe(201)

    const emailsBefore = emailProvider.sent.length
    const actRes = await request(bundle.app)
      .post(`/api/v1/admin/campaigns/${campRes.body.data.campaign.id}/transition`)
      .set('Authorization', `Bearer ${adminAuth.accessToken}`)
      .send({ status: 'ACTIVE', notifyEligibleUsers: true })
    expect(actRes.status).toBe(200)
    expect(actRes.body.data.notifiedCount).toBe(0) // Opted-out customer was NOT emailed!
    expect(emailProvider.sent.length).toBe(emailsBefore)
  })
})
