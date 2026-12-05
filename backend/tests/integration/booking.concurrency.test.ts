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

describe('Phase 4 integration – Real PostgreSQL Concurrent Booking Protection', () => {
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

  it('prevents overbooking under simultaneous concurrent PostgreSQL booking requests while keeping vehicle-type capacities independent', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner = await authenticateViaOtp(app, emailProvider, 'conc-owner@parqorbit.local', 'OWNER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const created = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        title: 'Koramangala High-Demand Hub',
        description: 'Limited-capacity hub verifying PostgreSQL row-lock concurrency safety.',
        category: 'COVERED_GARAGE',
        addressLine1: '80 Feet Road, Koramangala',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        postalCode: '560034',
        latitude: 12.9352,
        longitude: 77.6245,
        currency: 'INR',
        paymentPolicy: 'AFTER_PARKING',
        bufferMinutes: 0,
        capacities: [
          { vehicleType: 'TWO_WHEELER', totalCapacity: 2 },
          { vehicleType: 'SEDAN', totalCapacity: 1 },
        ],
        pricing: [{ vehicleType: null, hourlyRate: 50, minDurationMinutes: 60, currency: 'INR' }],
        amenityCodes: ['COVERED_PARKING'],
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

    // Authenticate 6 distinct customers + 1 sedan customer
    const customers = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((n) =>
        authenticateViaOtp(app, emailProvider, `conc-cust${n}@parqorbit.local`, 'CUSTOMER'),
      ),
    )
    const sedanCustomer = await authenticateViaOtp(
      app,
      emailProvider,
      'conc-sedan@parqorbit.local',
      'CUSTOMER',
    )

    const startTime = new Date(Date.now() + 3 * 60 * 60_000).toISOString()
    const endTime = new Date(Date.now() + 5 * 60 * 60_000).toISOString()

    // Fire 6 simultaneous TWO_WHEELER bookings for capacity=2 AND 1 simultaneous SEDAN booking for capacity=1
    const [twoWheelerResults, sedanResult] = await Promise.all([
      Promise.all(
        customers.map((c, idx) =>
          request(app)
            .post('/api/v1/bookings')
            .set('Authorization', `Bearer ${c.accessToken}`)
            .send({
              listingId,
              vehicleType: 'TWO_WHEELER',
              vehiclePlateNumber: `KA05TW100${idx}`,
              startTime,
              endTime,
            }),
        ),
      ),
      request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${sedanCustomer.accessToken}`)
        .send({
          listingId,
          vehicleType: 'SEDAN',
          vehiclePlateNumber: 'KA05SD9001',
          startTime,
          endTime,
        }),
    ])

    const succeeded = twoWheelerResults.filter((r) => r.status === 201)
    const rejected = twoWheelerResults.filter((r) => r.status === 409)

    expect(succeeded).toHaveLength(2)
    expect(rejected).toHaveLength(4)
    for (const r of rejected) {
      expect(r.body.error.code).toBe('CAPACITY_EXHAUSTED')
    }

    // SEDAN capacity is completely independent and succeeded!
    expect(sedanResult.status).toBe(201)

    // Verify PostgreSQL table count directly
    const dbTwoWheelerCount = await prisma.booking.count({
      where: { listingId, vehicleType: 'TWO_WHEELER', status: 'CONFIRMED' },
    })
    expect(dbTwoWheelerCount).toBe(2)
  })
})
