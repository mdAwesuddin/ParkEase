import fs from 'node:fs/promises'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { LocalDiskStorageProvider } from '../../src/modules/media/media.storage.js'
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

async function setupListing(
  app: ReturnType<typeof createTestHarness>['app'],
  ownerToken: string,
  adminToken: string,
  overrides: Record<string, unknown> = {},
  approve = true,
): Promise<string> {
  const payload = {
    title: 'Indiranagar Metro Covered Deck',
    description: 'Secure covered multi-vehicle parking near Indiranagar metro station.',
    category: 'COVERED_GARAGE',
    addressLine1: '100 Feet Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    country: 'India',
    postalCode: '560038',
    latitude: 12.9784,
    longitude: 77.6408,
    currency: 'INR',
    paymentPolicy: 'AFTER_PARKING',
    acceptingBookings: true,
    bufferMinutes: 0,
    gracePeriodMinutes: 15,
    overtimeMultiplier: 1.5,
    freeCancellationMinutes: 60,
    capacities: [
      { vehicleType: 'TWO_WHEELER', totalCapacity: 2 },
      { vehicleType: 'SEDAN', totalCapacity: 1 },
    ],
    pricing: [
      { vehicleType: null, hourlyRate: 100, dailyRate: 600, minDurationMinutes: 60, currency: 'INR' },
      { vehicleType: 'TWO_WHEELER', hourlyRate: 40, dailyRate: 250, minDurationMinutes: 60, currency: 'INR' },
    ],
    amenityCodes: ['COVERED_PARKING', 'CCTV', 'ACCESS_24_7'],
    operatingHours: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
      dayOfWeek: d,
      isClosed: false,
      is24Hours: true,
    })),
    ...overrides,
  }

  const created = await request(app)
    .post('/api/v1/owners/parking-listings')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send(payload)
    .expect(201)

  const id = created.body.data.listing.id as string

  await request(app)
    .post(`/api/v1/owners/parking-listings/${id}/images`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
    .expect(201)

  if (!approve) return id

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

describe('Phase 4 integration – Booking Lifecycle, Policies, Holds, Idempotency & Authorization', () => {
  let uploadDir = ''

  beforeEach(async () => {
    await resetDatabase(prisma)
    await seedAdminUser(prisma, 'admin@parkease.local')
    uploadDir = await createTempUploadDir()
  })

  afterAll(async () => {
    if (uploadDir) {
      await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => {})
    }
    await prisma.$disconnect()
  })

  it('enforces listing approval, self-booking prohibition, price tampering rejection, idempotency, cancellation, rescheduling, and RBAC isolation', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner1 = await authenticateViaOtp(app, emailProvider, 'bk-owner1@parqorbit.local', 'OWNER')
    // Also add CUSTOMER role to owner1 to test self-booking block!
    const owner1AsCustomer = await authenticateViaOtp(
      app,
      emailProvider,
      'bk-owner1@parqorbit.local',
      'CUSTOMER',
    )
    const owner2 = await authenticateViaOtp(app, emailProvider, 'bk-owner2@parqorbit.local', 'OWNER')
    const cust1 = await authenticateViaOtp(app, emailProvider, 'bk-cust1@parqorbit.local', 'CUSTOMER')
    const cust2 = await authenticateViaOtp(app, emailProvider, 'bk-cust2@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const draftListingId = await setupListing(app, owner1.accessToken, admin.accessToken, {}, false)
    const approvedListingId = await setupListing(app, owner1.accessToken, admin.accessToken, {}, true)

    const startTime = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    const endTime = new Date(Date.now() + 4 * 60 * 60_000).toISOString()

    // 1. Booking a DRAFT (unapproved) listing is rejected
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId: draftListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'KA01AB1234',
        startTime,
        endTime,
      })
      .expect(409)

    // 2. Owner booking their own listing is forbidden (403 SELF_BOOKING_FORBIDDEN)
    const selfBookRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${owner1AsCustomer.accessToken}`)
      .send({
        listingId: approvedListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'KA01OWN999',
        startTime,
        endTime,
      })
      .expect(403)
    expect(selfBookRes.body.error.code).toBe('SELF_BOOKING_FORBIDDEN')

    // 3. Price / status tampering from frontend is rejected by strict Zod schema
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId: approvedListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'KA01AB1234',
        startTime,
        endTime,
        totalAmountPaise: 1,
        paymentStatus: 'PAID',
      })
      .expect(400)

    // 4. Quote & availability endpoint returns authoritative INR pricing (2h * ₹40 = ₹80 = 8000 paise)
    const quoteRes = await request(app)
      .post(`/api/v1/parking/${approvedListingId}/quote`)
      .send({ vehicleType: 'TWO_WHEELER', startTime, endTime })
      .expect(200)
    expect(quoteRes.body.data.availability.remainingCapacity).toBe(2)
    expect(quoteRes.body.data.quote.totalAmountPaise).toBe(8000)

    // 5. Idempotent booking creation
    const idemKey = 'idem-booking-key-0001'
    const book1 = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        listingId: approvedListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'ka01ab1234',
        vehicleMakeModel: 'Ather 450X',
        startTime,
        endTime,
      })
      .expect(201)
    const bookingId = book1.body.data.booking.id as string
    expect(book1.body.data.booking.status).toBe('CONFIRMED')
    expect(book1.body.data.booking.paymentStatus).toBe('PAYMENT_DUE')
    expect(book1.body.data.booking.pricing.totalAmountPaise).toBe(8000)

    // Replaying exact same idempotency key returns 200 + same booking without double-consuming capacity
    const replayRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        listingId: approvedListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'ka01ab1234',
        vehicleMakeModel: 'Ather 450X',
        startTime,
        endTime,
      })
      .expect(200)
    expect(replayRes.body.data.idempotentReplay).toBe(true)
    expect(replayRes.body.data.booking.id).toBe(bookingId)

    // Reusing same key with different payload fails with 409 IDEMPOTENCY_CONFLICT
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .set('Idempotency-Key', idemKey)
      .send({
        listingId: approvedListingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'KA01DIFF99',
        startTime,
        endTime,
      })
      .expect(409)

    // 6. Authorization isolation checks
    await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .expect(404)

    await request(app)
      .get(`/api/v1/owners/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${owner2.accessToken}`)
      .expect(404)

    await request(app)
      .get('/api/v1/admin/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(403)

    // Admin can inspect full booking & status history
    const adminRes = await request(app)
      .get(`/api/v1/admin/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(adminRes.body.data.booking.bookingReference).toBe(
      book1.body.data.booking.bookingReference,
    )

    // 7. Rescheduling extends duration from 2h -> 3h and recalculates ₹120 (12000 paise)
    const newStart = new Date(Date.now() + 5 * 60 * 60_000).toISOString()
    const newEnd = new Date(Date.now() + 8 * 60 * 60_000).toISOString()
    const resched = await request(app)
      .post(`/api/v1/bookings/${bookingId}/reschedule`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ startTime: newStart, endTime: newEnd, reason: 'Flight delayed' })
      .expect(200)
    expect(resched.body.data.booking.pricing.totalAmountPaise).toBe(12000)
    expect(resched.body.data.booking.rescheduleCount).toBe(1)

    // 8. Cancellation releases capacity and revokes QR credential
    const cancelRes = await request(app)
      .post(`/api/v1/bookings/${bookingId}/cancel`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({ reason: 'Plans changed' })
      .expect(200)
    expect(cancelRes.body.data.booking.status).toBe('CANCELLED')
    expect(cancelRes.body.data.booking.accessCredential.status).toBe('REVOKED')

    const availAfterCancel = await request(app)
      .post(`/api/v1/parking/${approvedListingId}/availability/check`)
      .send({ vehicleType: 'TWO_WHEELER', startTime: newStart, endTime: newEnd })
      .expect(200)
    expect(availAfterCancel.body.data.availability.remainingCapacity).toBe(2)

    // 9. Suspended listing cannot be booked
    await request(app)
      .post(`/api/v1/admin/parking-listings/${approvedListingId}/suspend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Safety inspection required.' })
      .expect(200)

    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId: approvedListingId,
        vehicleType: 'TWO_WHEELER',
        vehiclePlateNumber: 'KA01AB9999',
        startTime: newStart,
        endTime: newEnd,
      })
      .expect(409)
  })

  it('handles UPFRONT payment policy with reservation holds, never simulates PAID, and expires stale holds cleanly', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app, bookingService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
    })

    const owner = await authenticateViaOtp(app, emailProvider, 'upfront-owner@parqorbit.local', 'OWNER')
    const cust1 = await authenticateViaOtp(app, emailProvider, 'upfront-c1@parqorbit.local', 'CUSTOMER')
    const cust2 = await authenticateViaOtp(app, emailProvider, 'upfront-c2@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const listingId = await setupListing(
      app,
      owner.accessToken,
      admin.accessToken,
      {
        paymentPolicy: 'UPFRONT',
        capacities: [{ vehicleType: 'SEDAN', totalCapacity: 1 }],
      },
      true,
    )

    const startTime = new Date(Date.now() + 2 * 60 * 60_000).toISOString()
    const endTime = new Date(Date.now() + 4 * 60 * 60_000).toISOString()

    // Requesting AFTER_PARKING on UPFRONT-only facility fails with PAYMENT_POLICY_VIOLATION
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'MH02AB1111',
        startTime,
        endTime,
        paymentMode: 'AFTER_PARKING',
      })
      .expect(400)

    // UPFRONT booking creates PENDING_PAYMENT + ACTIVE reservation hold (NEVER marked PAID!)
    const holdBook = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'MH02AB1111',
        startTime,
        endTime,
      })
      .expect(201)

    const bookingId = holdBook.body.data.booking.id as string
    expect(holdBook.body.data.booking.status).toBe('PENDING_PAYMENT')
    expect(holdBook.body.data.booking.paymentStatus).toBe('PENDING')
    expect(holdBook.body.data.booking.reservationHold.status).toBe('ACTIVE')

    // While hold is active, capacity = 0 -> cust2 cannot book overlapping window
    await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${cust2.accessToken}`)
      .send({
        listingId,
        vehicleType: 'SEDAN',
        vehiclePlateNumber: 'MH02CD2222',
        startTime,
        endTime,
      })
      .expect(409)

    // Simulate hold expiration in DB: availability MUST immediately treat expired hold as released even BEFORE sweeper runs!
    const pastExpiry = new Date(Date.now() - 60_000)
    await prisma.booking.update({ where: { id: bookingId }, data: { holdExpiresAt: pastExpiry } })
    await prisma.reservationHold.update({ where: { bookingId }, data: { expiresAt: pastExpiry } })

    const availBeforeSweep = await request(app)
      .post(`/api/v1/parking/${listingId}/availability/check`)
      .send({ vehicleType: 'SEDAN', startTime, endTime })
      .expect(200)
    expect(availBeforeSweep.body.data.availability.remainingCapacity).toBe(1)

    // Run sweeper -> transitions booking to EXPIRED and notifies customer
    const swept = await bookingService.expireStaleHolds()
    expect(swept).toBe(1)

    const expiredBooking = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${cust1.accessToken}`)
      .expect(200)
    expect(expiredBooking.body.data.booking.status).toBe('EXPIRED')
    expect(expiredBooking.body.data.booking.paymentStatus).toBe('FAILED')
  })
})
