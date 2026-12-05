import fs from 'node:fs/promises'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { LocalDiskStorageProvider } from '../../src/modules/media/media.storage.js'
import {
  InMemoryEmailProvider,
  SAMPLE_PNG_BUFFER,
  StubGeocodingProvider,
  authenticateViaOtp,
  createTempUploadDir,
  createTestHarness,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

async function createAndMaybeApprove(
  app: ReturnType<typeof createTestHarness>['app'],
  ownerToken: string,
  adminToken: string,
  payload: Record<string, unknown>,
  targetStatus: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED',
): Promise<string> {
  const createRes = await request(app)
    .post('/api/v1/owners/parking-listings')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send(payload)
    .expect(201)
  const id = createRes.body.data.listing.id as string

  await request(app)
    .post(`/api/v1/owners/parking-listings/${id}/images`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
    .expect(201)

  if (targetStatus === 'DRAFT') return id

  await request(app)
    .post(`/api/v1/owners/parking-listings/${id}/submit`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .expect(200)

  if (targetStatus === 'PENDING_REVIEW') return id

  if (targetStatus === 'REJECTED') {
    await request(app)
      .post(`/api/v1/admin/parking-listings/${id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Incomplete signage details.' })
      .expect(200)
    return id
  }

  await request(app)
    .post(`/api/v1/admin/parking-listings/${id}/approve`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({})
    .expect(200)

  if (targetStatus === 'SUSPENDED') {
    await request(app)
      .post(`/api/v1/admin/parking-listings/${id}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Temporarily closed for paving.' })
      .expect(200)
  }

  return id
}

describe('Phase 3 integration – PostGIS Spatial Discovery, Filtering, Sorting & Visibility', () => {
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

  it('searches by PostGIS radius, computes accurate distanceMeters, filters & sorts, and hides non-APPROVED listings and private PII', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const geocoder = new StubGeocodingProvider({
      'pike place': [
        {
          displayName: 'Pike Place Market, Seattle, WA',
          latitude: 47.6097,
          longitude: -122.3422,
          city: 'Seattle',
          state: 'WA',
          country: 'United States',
          source: 'nominatim',
        },
      ],
    })
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage, geocoder })

    const owner = await authenticateViaOtp(app, emailProvider, 'search-owner@parkease.local', 'OWNER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    // Update owner business name so public detail shows business display info
    await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ displayName: 'Jordan Lee', businessName: 'Emerald City Mobility' })
      .expect(200)

    // 1. Closest to Pike Place (~300m away), expensive, EV + Covered + CCTV
    const nearApprovedId = await createAndMaybeApprove(
      app,
      owner.accessToken,
      admin.accessToken,
      {
        title: 'Waterfront EV Hub',
        description: 'Fast EV charging and covered spaces steps from Pike Place Market.',
        category: 'EV_HUB',
        addressLine1: '1501 Alaskan Way',
        landmark: 'Pike Place Market',
        city: 'Seattle',
        state: 'WA',
        country: 'United States',
        postalCode: '98101',
        latitude: 47.6085,
        longitude: -122.3401,
        contactName: 'PRIVATE NAME DO NOT LEAK',
        contactPhone: '+1-206-555-9999',
        contactEmail: 'private-secret@owner.local',
        capacities: [
          { vehicleType: 'EV', totalCapacity: 18 },
          { vehicleType: 'SEDAN', totalCapacity: 45 },
        ],
        pricing: [{ vehicleType: null, hourlyRate: 12, dailyRate: 42, minDurationMinutes: 60 }],
        amenityCodes: ['COVERED_PARKING', 'EV_CHARGING', 'CCTV', 'ACCESS_24_7'],
        operatingHours: [{ dayOfWeek: 0, isClosed: false, is24Hours: true }],
      },
      'APPROVED',
    )

    // 2. Medium distance (~1.8km away), budget rate, Open Lot, Two-wheeler + Hatchback
    const midApprovedId = await createAndMaybeApprove(
      app,
      owner.accessToken,
      admin.accessToken,
      {
        title: 'South Lake Budget Open Lot',
        description: 'Affordable surface lot for two-wheelers and compact hatchbacks.',
        category: 'OPEN_LOT',
        addressLine1: '800 Westlake Ave N',
        city: 'Seattle',
        state: 'WA',
        country: 'United States',
        postalCode: '98109',
        latitude: 47.6254,
        longitude: -122.3389,
        capacities: [
          { vehicleType: 'TWO_WHEELER', totalCapacity: 30 },
          { vehicleType: 'HATCHBACK', totalCapacity: 25 },
        ],
        pricing: [{ vehicleType: null, hourlyRate: 4, dailyRate: 16, minDurationMinutes: 60 }],
        amenityCodes: ['OPEN_PARKING', 'LIGHTING'],
        operatingHours: [{ dayOfWeek: 1, isClosed: false, is24Hours: false, openTime: '06:00', closeTime: '22:00' }],
      },
      'APPROVED',
    )

    // 3. Far away (>15km away in Bellevue), approved
    await createAndMaybeApprove(
      app,
      owner.accessToken,
      admin.accessToken,
      {
        title: 'Bellevue Eastside Deck',
        description: 'Eastside commercial parking garage outside Seattle core radius.',
        category: 'COVERED_GARAGE',
        addressLine1: '10500 NE 8th St',
        city: 'Bellevue',
        state: 'WA',
        country: 'United States',
        postalCode: '98004',
        latitude: 47.6174,
        longitude: -122.1995,
        capacities: [{ vehicleType: 'SUV', totalCapacity: 80 }],
        pricing: [{ vehicleType: null, hourlyRate: 5, dailyRate: 22, minDurationMinutes: 60 }],
        amenityCodes: ['COVERED_PARKING'],
      },
      'APPROVED',
    )

    // 4-7. Non-approved listings right next to Pike Place (MUST NEVER APPEAR!)
    const hiddenStatuses = ['DRAFT', 'PENDING_REVIEW', 'REJECTED', 'SUSPENDED'] as const
    const hiddenIds: string[] = []
    for (const st of hiddenStatuses) {
      const hid = await createAndMaybeApprove(
        app,
        owner.accessToken,
        admin.accessToken,
        {
          title: `Hidden ${st} Garage`,
          description: `Must remain completely invisible while status is ${st}.`,
          category: 'COVERED_GARAGE',
          addressLine1: '100 Pike St',
          city: 'Seattle',
          state: 'WA',
          country: 'United States',
          postalCode: '98101',
          latitude: 47.6097,
          longitude: -122.3422,
          capacities: [{ vehicleType: 'SEDAN', totalCapacity: 10 }],
          pricing: [{ vehicleType: null, hourlyRate: 3, minDurationMinutes: 60 }],
          amenityCodes: ['COVERED_PARKING'],
        },
        st,
      )
      hiddenIds.push(hid)
    }

    // Spatial radius search (5km around Pike Place) -> only 2 Seattle approved listings, nearest first
    const nearestRes = await request(app)
      .get('/api/v1/parking/search?lat=47.6097&lng=-122.3422&radiusKm=5&sortBy=nearest')
      .expect(200)
    expect(nearestRes.body.data.listings).toHaveLength(2)
    expect(nearestRes.body.data.listings[0].id).toBe(nearApprovedId)
    expect(nearestRes.body.data.listings[1].id).toBe(midApprovedId)
    expect(nearestRes.body.data.listings[0].distanceMeters).toBeLessThan(500)
    expect(nearestRes.body.data.listings[1].distanceMeters).toBeGreaterThan(1000)

    // Price ascending sort flips order ($4 before $12)
    const cheapRes = await request(app)
      .get('/api/v1/parking/search?lat=47.6097&lng=-122.3422&radiusKm=5&sortBy=price_asc')
      .expect(200)
    expect(cheapRes.body.data.listings[0].id).toBe(midApprovedId)
    expect(cheapRes.body.data.listings[1].id).toBe(nearApprovedId)

    // Filter by vehicleType=EV & evCharging=true & minPrice=10
    const evFilterRes = await request(app)
      .get('/api/v1/parking/search?city=Seattle&vehicleType=EV&evCharging=true&minPrice=10&maxPrice=15')
      .expect(200)
    expect(evFilterRes.body.data.listings).toHaveLength(1)
    expect(evFilterRes.body.data.listings[0].id).toBe(nearApprovedId)

    // Destination search uses stub geocoder + text match
    const destRes = await request(app)
      .get('/api/v1/parking/search?destination=Pike+Place&radiusKm=3')
      .expect(200)
    expect(destRes.body.data.listings).toHaveLength(2)
    expect(destRes.body.data.resolvedDestination.displayName).toContain('Pike Place')

    // Public detail endpoint returns sanitized listing with zero private owner PII
    const detailRes = await request(app)
      .get(`/api/v1/parking/${nearApprovedId}?lat=47.6097&lng=-122.3422`)
      .expect(200)
    const pub = detailRes.body.data.listing
    expect(pub.id).toBe(nearApprovedId)
    expect(pub.operator.businessName).toBe('Emerald City Mobility')
    expect(pub.capacityNotice).toBe('OWNER_CONFIGURED_CAPACITY')
    expect(pub.distanceMeters).toBeLessThan(500)
    expect(pub.contactPhone).toBeUndefined()
    expect(pub.contactEmail).toBeUndefined()
    expect(pub.contactName).toBeUndefined()
    expect(pub.owner).toBeUndefined()

    // Direct detail lookup for DRAFT/PENDING_REVIEW/REJECTED/SUSPENDED returns 404
    for (const hid of hiddenIds) {
      await request(app).get(`/api/v1/parking/${hid}`).expect(404)
    }

    // Amenities catalog endpoint returns all 10 seeded amenities
    const amenitiesRes = await request(app).get('/api/v1/parking/amenities').expect(200)
    expect(amenitiesRes.body.data.amenities).toHaveLength(10)
  })
})
