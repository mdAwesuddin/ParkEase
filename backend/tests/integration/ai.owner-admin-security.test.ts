import {
  BookingStatus,
  ListingStatus,
  ParkingCategory,
  PaymentAttemptStatus,
  PaymentMethodChoice,
  PaymentPolicy,
  PaymentProviderType,
  PaymentStatus,
  ReportCategory,
  ReportTargetType,
  VehicleType,
} from '@prisma/client'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { FakeAIProvider } from '../fakeAIProvider.js'
import {
  authenticateViaOtp,
  createTestHarness,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

describe('Phase 7 Integration: Listing Writer, Owner Analytics/Forecasting/Pricing, Admin Insights, Anomaly & Security', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('generates grounded listing copy, rejects hallucinated amenities/capacity, and never auto-publishes', async () => {
    const fakeAI = new FakeAIProvider()
    const { app, provider } = createTestHarness({
      prisma,
      aiProvider: fakeAI,
      configOverrides: {
        AI_ENABLED: 'true',
        AI_PROVIDER: 'gemini',
        AI_MODEL: 'gemini-2.5-flash',
        AI_API_KEY: 'test-key-secret-listing-123',
      },
    })

    const owner = await authenticateViaOtp(app, provider, 'owner.writer@example.com', 'OWNER')
    const customer = await authenticateViaOtp(app, provider, 'cust.writer@example.com', 'CUSTOMER')

    // RBAC: Customer cannot invoke owner listing writer
    await request(app)
      .post('/api/v1/ai/listings/generate-description')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({
        category: 'OPEN_LOT',
        city: 'Hyderabad',
        capacities: [{ vehicleType: 'SEDAN', totalCapacity: 15 }],
        amenityCodes: ['OPEN_PARKING'],
      })
      .expect(403)

    // Hallucinated AI output claiming CCTV + EV charging + 999 spaces -> blocked by guardrail & replaced with grounded draft
    fakeAI.nextResponseText = JSON.stringify({
      titleSuggestions: ['Luxury Valet Garage'],
      description:
        'Offers 24/7 CCTV surveillance, EV charging bays, valet service, and 999 parking spaces!',
      highlights: ['Free CCTV and Valet'],
      shortSummary: 'Best garage with 999 spaces and CCTV.',
    })

    const res = await request(app)
      .post('/api/v1/ai/listings/generate-description')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        category: 'OPEN_LOT',
        city: 'Hyderabad',
        landmark: 'Madhapur',
        capacities: [{ vehicleType: 'SEDAN', totalCapacity: 15 }],
        amenityCodes: ['OPEN_PARKING'],
        hourlyRateInr: 40,
      })
      .expect(200)

    const draft = res.body.data.draft
    expect(draft.providerUsed).toBe('deterministic-guardrail')
    expect(draft.description).not.toMatch(/CCTV|EV charging|valet|999/i)
    expect(draft.description).toContain('15')

    // Never auto-publishes or creates any DB listing
    expect(await prisma.parkingListing.count()).toBe(0)
  })

  it('computes accurate owner insights (Phase 5 revenue truth), enforces forecasting cold-start & chronological backtest, and preserves pricing history on owner accept', async () => {
    const { app, provider } = createTestHarness({
      prisma,
      configOverrides: { AI_ENABLED: 'false' },
    })

    const owner = await authenticateViaOtp(app, provider, 'owner.insights@example.com', 'OWNER')
    const customer = await authenticateViaOtp(app, provider, 'cust.insights@example.com', 'CUSTOMER')

    const listing = await prisma.parkingListing.create({
      data: {
        ownerId: owner.userId,
        title: 'Hitech City Tech Plaza',
        slug: 'hitech-city-tech-plaza',
        description: 'Multi-level parking.',
        category: ParkingCategory.MULTI_LEVEL,
        addressLine1: 'Plot 5',
        city: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
        postalCode: '500081',
        latitude: 17.4486,
        longitude: 78.3908,
        currency: 'INR',
        paymentPolicy: PaymentPolicy.BOTH,
        status: ListingStatus.APPROVED,
        publishedAt: new Date(),
        capacities: { create: [{ vehicleType: VehicleType.SEDAN, totalCapacity: 20 }] },
        pricing: {
          create: [{ vehicleType: null, hourlyRate: 80, dailyRate: 400, minDurationMinutes: 60, currency: 'INR' }],
        },
        operatingHours: {
          create: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
            dayOfWeek: d,
            isClosed: false,
            is24Hours: true,
            isOvernight: false,
          })),
        },
      },
    })

    // Cold-start forecast check with 0 bookings -> insufficientData: true, no fake predictions
    const coldForecastRes = await request(app)
      .get('/api/v1/owners/insights/demand')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(coldForecastRes.body.data.forecast.insufficientData).toBe(true)
    expect(coldForecastRes.body.data.forecast.dailyForecast).toHaveLength(0)

    // Seed 10 historical completed/cancelled bookings spanning 20 distinct days + Phase 5 OwnerEarningsLedger + 1 uncollected PaymentObligation
    for (let i = 0; i < 10; i++) {
      const start = new Date(Date.now() - (20 - i * 2) * 24 * 60 * 60 * 1000)
      const end = new Date(start.getTime() + 120 * 60_000)
      const isCancelled = i === 9
      const booking = await prisma.booking.create({
        data: {
          bookingReference: `PRQ-INS-${i}`,
          listingId: listing.id,
          customerId: customer.userId,
          vehicleType: VehicleType.SEDAN,
          vehiclePlateNumber: 'TS09BB1001',
          startTime: start,
          endTime: end,
          durationMinutes: 120,
          status: isCancelled ? BookingStatus.CANCELLED : BookingStatus.COMPLETED,
          paymentPolicy: PaymentPolicy.UPFRONT,
          selectedPaymentMode: PaymentMethodChoice.UPFRONT,
          paymentStatus: isCancelled ? PaymentStatus.CANCELLED : PaymentStatus.CAPTURED,
          currency: 'INR',
          baseAmountPaise: 16000,
          totalAmountPaise: 16000,
          amountPayableNowPaise: 16000,
          pricingSnapshotJson: { hourlyRatePaise: 8000 },
        },
      })

      if (i === 0) {
        const pay = await prisma.paymentRecord.create({
          data: {
            bookingId: booking.id,
            customerId: customer.userId,
            provider: PaymentProviderType.RAZORPAY,
            attemptStatus: PaymentAttemptStatus.CAPTURED,
            status: PaymentStatus.CAPTURED,
            amountPaise: 16000,
            currency: 'INR',
          },
        })
        await prisma.ownerEarningsLedger.create({
          data: {
            bookingId: booking.id,
            paymentRecordId: pay.id,
            ownerId: owner.userId,
            currency: 'INR',
            grossAmountPaise: 16000,
            netEarningsPaise: 15000,
          },
        })
      }
      if (i === 1) {
        // Pending uncollected obligation MUST NOT be counted as completed net revenue
        await prisma.paymentObligation.create({
          data: {
            bookingId: booking.id,
            customerId: customer.userId,
            ownerId: owner.userId,
            currency: 'INR',
            estimatedAmountPaise: 16000,
            dueAmountPaise: 16000,
            status: PaymentStatus.PAYMENT_DUE,
          },
        })
      }
    }

    // Owner Insights metrics verification
    const insRes = await request(app)
      .get('/api/v1/owners/insights?days=30')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(insRes.body.data.metrics.totalBookings).toBe(10)
    expect(insRes.body.data.metrics.completedBookings).toBe(9)
    expect(insRes.body.data.metrics.cancellationRatePct).toBe(10)
    expect(insRes.body.data.metrics.revenue.netEarningsPaise).toBe(15000)
    expect(insRes.body.data.metrics.revenue.pendingUncollectedObligationsPaise).toBe(16000)

    // Demand Forecast now has >=14d span and >=7 non-cancelled bookings -> chronological forecast succeeds
    const fcRes = await request(app)
      .get('/api/v1/owners/insights/demand?horizonDays=7')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(fcRes.body.data.forecast.insufficientData).toBe(false)
    expect(fcRes.body.data.forecast.dailyForecast).toHaveLength(7)
    expect(fcRes.body.data.forecast.backtestMae).not.toBeNull()

    // Advisory Smart Pricing Recommendation -> owner price unchanged until explicitly accepted
    const pricingRes = await request(app)
      .get('/api/v1/owners/insights/pricing-recommendations')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(pricingRes.body.data.recommendations).toHaveLength(1)
    const rec = pricingRes.body.data.recommendations[0]
    expect(rec.currentHourlyRatePaise).toBe(8000)

    // Explicit Owner Accept updates ParkingPricing + logs ListingPricingHistory
    const acceptRes = await request(app)
      .post(`/api/v1/owners/insights/pricing-recommendations/${rec.id}/accept`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ appliedHourlyRatePaise: 9000, note: 'Accepted for weekend demand' })
      .expect(200)
    expect(acceptRes.body.data.newHourlyRatePaise).toBe(9000)

    const updatedPricing = await prisma.parkingPricing.findFirst({ where: { listingId: listing.id } })
    expect(Number(updatedPricing?.hourlyRate)).toBe(90)
    const historyCount = await prisma.listingPricingHistory.count({ where: { listingId: listing.id } })
    expect(historyCount).toBe(1)
  })

  it('enforces Admin RBAC, aggregates insights without PII, detects anomalies without auto-suspending, enforces daily quotas, and isolates cache between users', async () => {
    const fakeAI = new FakeAIProvider()
    const { app, provider } = createTestHarness({
      prisma,
      aiProvider: fakeAI,
      configOverrides: {
        AI_ENABLED: 'true',
        AI_PROVIDER: 'gemini',
        AI_MODEL: 'gemini-2.5-flash',
        AI_API_KEY: 'super-secret-gemini-key-xyz',
        AI_MAX_REQUESTS_PER_USER_PER_DAY: '2',
      },
    })

    await seedAdminUser(prisma, 'admin.ai@parkease.local')
    const admin = await authenticateViaOtp(app, provider, 'admin.ai@parkease.local', 'ADMIN')
    const owner = await authenticateViaOtp(app, provider, 'owner.sec@example.com', 'OWNER')
    const userA = await authenticateViaOtp(app, provider, 'usera.sec@example.com', 'CUSTOMER')
    const userB = await authenticateViaOtp(app, provider, 'userb.sec@example.com', 'CUSTOMER')

    // Non-admin blocked from admin AI routes
    await request(app)
      .get('/api/v1/admin/ai-insights')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .expect(403)

    // Public AI status never leaks API key
    const statusRes = await request(app).get('/api/v1/ai/status').expect(200)
    expect(JSON.stringify(statusRes.body)).not.toContain('super-secret-gemini-key-xyz')

    // Admin operational insights + CSV export
    const insightsRes = await request(app)
      .get('/api/v1/admin/operational-insights')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(insightsRes.body.data.metrics.bookings).toBeDefined()
    expect(JSON.stringify(insightsRes.body)).not.toContain('usera.sec@example.com')

    const csvRes = await request(app)
      .get('/api/v1/admin/operational-insights?export=csv')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(csvRes.text).toContain('Domain,Metric,Value')

    // Seed anomalous price spike (4x jump) + 3 reports -> anomaly scan raises advisory flags & never auto-suspends
    const listing = await prisma.parkingListing.create({
      data: {
        ownerId: owner.userId,
        title: 'Price Spike Lot',
        slug: 'price-spike-lot',
        description: 'Lot',
        category: ParkingCategory.OPEN_LOT,
        addressLine1: '1 Road',
        city: 'Hyderabad',
        state: 'Telangana',
        country: 'India',
        postalCode: '500001',
        latitude: 17.4,
        longitude: 78.4,
        status: ListingStatus.APPROVED,
      },
    })
    await prisma.listingPricingHistory.create({
      data: {
        listingId: listing.id,
        previousHourlyRatePaise: 5000,
        newHourlyRatePaise: 25000,
        changedByUserId: owner.userId,
        source: 'OWNER_MANUAL',
      },
    })
    for (let i = 0; i < 3; i++) {
      await prisma.marketplaceReport.create({
        data: {
          reporterUserId: i % 2 === 0 ? userA.userId : userB.userId,
          targetType: ReportTargetType.LISTING,
          targetId: listing.id,
          listingId: listing.id,
          category: ReportCategory.MISLEADING_PRICING,
          description: 'Sudden spike',
        },
      })
    }

    fakeAI.nextResponseText = JSON.stringify({
      rankedAnomalies: [
        { flagKey: 'LISTING:PRICE', priorityRank: 1, advisoryNote: 'Review sudden 400% price jump.' },
      ],
    })
    const scanRes = await request(app)
      .post('/api/v1/admin/anomalies/scan')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ windowDays: 30, includeAiRanking: true })
      .expect(200)
    expect(scanRes.body.data.flagsDetectedOrUpdated).toBeGreaterThanOrEqual(2)

    // Owner account is NEVER automatically suspended by anomaly detection
    const ownerDb = await prisma.user.findUnique({ where: { id: owner.userId } })
    expect(ownerDb?.accountStatus).toBe('ACTIVE')

    // Cache isolation between User A and User B (same query triggers separate scoped provider calls)
    const callsStart = fakeAI.callCount
    fakeAI.nextResponseText = JSON.stringify({
      locationQuery: 'Hyderabad',
      useCurrentLocation: false,
      vehicleType: 'SEDAN',
      category: null,
      amenities: [],
      securityPreferences: [],
      startTimeIso: null,
      endTimeIso: null,
      durationMinutes: null,
      maxBudgetInr: null,
      maxHourlyRateInr: null,
      availabilityRequired: false,
      sortBy: 'nearest',
      confidence: 'HIGH',
      interpretationSummary: 'User A isolated',
      ambiguities: [],
    })
    await request(app)
      .post('/api/v1/ai/search/interpret')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ query: 'parking in Hyderabad' })
      .expect(200)

    fakeAI.nextResponseText = JSON.stringify({
      locationQuery: 'Hyderabad',
      useCurrentLocation: false,
      vehicleType: 'SEDAN',
      category: null,
      amenities: [],
      securityPreferences: [],
      startTimeIso: null,
      endTimeIso: null,
      durationMinutes: null,
      maxBudgetInr: null,
      maxHourlyRateInr: null,
      availabilityRequired: false,
      sortBy: 'nearest',
      confidence: 'HIGH',
      interpretationSummary: 'User B isolated',
      ambiguities: [],
    })
    const userBRes = await request(app)
      .post('/api/v1/ai/search/interpret')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ query: 'parking in Hyderabad' })
      .expect(200)
    expect(userBRes.body.data.interpreted.interpretationSummary).toBe('User B isolated')
    expect(fakeAI.callCount).toBe(callsStart + 2)

    // Per-user daily quota enforcement (limit=2: User A already used 1 -> 2nd succeeds, 3rd returns 429)
    fakeAI.nextResponseText = JSON.stringify({
      locationQuery: 'Madhapur',
      useCurrentLocation: false,
      vehicleType: null,
      category: null,
      amenities: [],
      securityPreferences: [],
      startTimeIso: null,
      endTimeIso: null,
      durationMinutes: null,
      maxBudgetInr: null,
      maxHourlyRateInr: null,
      availabilityRequired: false,
      sortBy: 'nearest',
      confidence: 'MEDIUM',
      interpretationSummary: 'Madhapur parking',
      ambiguities: [],
    })
    await request(app)
      .post('/api/v1/ai/search/interpret')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ query: 'parking near Madhapur' })
      .expect(200)

    const quotaRes = await request(app)
      .post('/api/v1/ai/search/interpret')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ query: 'parking near Jubilee Hills' })
      .expect(429)
    expect(quotaRes.body.error.code).toBe('AI_USAGE_LIMIT_EXCEEDED')

    // Admin AI settings update + audit log verification
    const settingsRes = await request(app)
      .post('/api/v1/admin/ai-settings')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        aiEnabled: false,
        dailyPerUserRequestLimit: 50,
        reason: 'Temporarily pausing AI during maintenance test',
      })
      .expect(200)
    expect(settingsRes.body.data.settings.aiEnabled).toBe(false)
    expect(settingsRes.body.data.settings.dailyPerUserRequestLimit).toBe(50)

    const auditEntry = await prisma.adminAuditLog.findFirst({
      where: { action: 'AI_SETTINGS_UPDATED' },
    })
    expect(auditEntry).not.toBeNull()

    // Usage summary endpoint
    const usageRes = await request(app)
      .get('/api/v1/admin/ai-usage?days=7')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(usageRes.body.data.totals.totalRequests).toBeGreaterThanOrEqual(3)
    expect(JSON.stringify(usageRes.body)).not.toContain('super-secret-gemini-key-xyz')
  })
})
