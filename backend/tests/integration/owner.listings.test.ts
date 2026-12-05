import fs from 'node:fs/promises'
import request from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { LocalDiskStorageProvider } from '../../src/modules/media/media.storage.js'
import {
  InMemoryEmailProvider,
  SAMPLE_JPEG_BUFFER,
  SAMPLE_PNG_BUFFER,
  authenticateViaOtp,
  createTempUploadDir,
  createTestHarness,
  createTestPrisma,
  resetDatabase,
  seedAdminUser,
} from '../helpers.js'

const prisma = createTestPrisma()

const SAMPLE_LISTING_PAYLOAD = {
  title: 'Pioneer Square Covered Garage',
  description: 'Multi-level covered parking facility with EV charging and 24/7 security.',
  category: 'COVERED_GARAGE',
  addressLine1: '210 First Ave S',
  city: 'Seattle',
  state: 'WA',
  country: 'United States',
  postalCode: '98104',
  latitude: 47.6009,
  longitude: -122.3338,
  entranceLatitude: 47.6011,
  entranceLongitude: -122.3341,
  entranceInstructions: 'Enter via the south ramp on First Ave S.',
  contactName: 'Alex Operator',
  contactPhone: '+1-206-555-0199',
  contactEmail: 'ops@pioneergarage.local',
  rules: 'No overnight RV camping. Maximum clearance 210cm.',
  currency: 'USD',
  capacities: [
    { vehicleType: 'SEDAN', totalCapacity: 40, maxHeightCm: 210 },
    { vehicleType: 'EV', totalCapacity: 10, maxHeightCm: 210 },
  ],
  pricing: [
    {
      vehicleType: null,
      hourlyRate: 6.5,
      dailyRate: 28,
      overnightRate: 18,
      minDurationMinutes: 60,
      additionalCharges: 2,
      additionalChargesNote: 'Evening gate fee after 10 PM',
      currency: 'USD',
    },
    {
      vehicleType: 'EV',
      hourlyRate: 8,
      dailyRate: 34,
      minDurationMinutes: 60,
      currency: 'USD',
    },
  ],
  amenityCodes: ['COVERED_PARKING', 'CCTV', 'EV_CHARGING', 'ACCESS_24_7'],
  operatingHours: [
    { dayOfWeek: 0, isClosed: false, is24Hours: true },
    { dayOfWeek: 1, isClosed: false, is24Hours: false, openTime: '20:00', closeTime: '06:00' },
  ],
}

describe('Phase 3 integration – Owner Parking Listings, Images & Resubmission', () => {
  let uploadDir = ''

  beforeEach(async () => {
    await resetDatabase(prisma)
    uploadDir = await createTempUploadDir()
  })

  afterAll(async () => {
    if (uploadDir) {
      await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => {})
    }
    await prisma.$disconnect()
  })

  it('creates draft listing, prevents self-approval, enforces ownership isolation, and supports draft deletion', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner1 = await authenticateViaOtp(app, emailProvider, 'owner1@parkease.local', 'OWNER')
    const owner2 = await authenticateViaOtp(app, emailProvider, 'owner2@parkease.local', 'OWNER')
    const customer = await authenticateViaOtp(app, emailProvider, 'driver@parkease.local', 'CUSTOMER')

    // Non-owner CUSTOMER is blocked
    await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send(SAMPLE_LISTING_PAYLOAD)
      .expect(403)

    // Owner cannot inject status: APPROVED in create payload (strict Zod rejects unknown field)
    await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner1.accessToken}`)
      .send({ ...SAMPLE_LISTING_PAYLOAD, status: 'APPROVED' })
      .expect(400)

    // Valid draft creation succeeds
    const createRes = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner1.accessToken}`)
      .send(SAMPLE_LISTING_PAYLOAD)
      .expect(201)

    const listingId = createRes.body.data.listing.id as string
    expect(createRes.body.data.listing.status).toBe('DRAFT')
    expect(createRes.body.data.listing.totalCapacity).toBe(50)
    expect(createRes.body.data.listing.startingHourlyRate).toBe(6.5)
    expect(createRes.body.data.listing.operatingHours[1].isOvernight).toBe(true)

    // Owner 2 cannot view, update, or delete Owner 1's listing
    await request(app)
      .get(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner2.accessToken}`)
      .expect(404)

    await request(app)
      .patch(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner2.accessToken}`)
      .send({ title: 'Hijacked Title' })
      .expect(404)

    await request(app)
      .delete(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner2.accessToken}`)
      .expect(404)

    // Owner 1 lists their own listings with summary counts
    const listRes = await request(app)
      .get('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner1.accessToken}`)
      .expect(200)
    expect(listRes.body.data.listings).toHaveLength(1)
    expect(listRes.body.data.summary.byStatus.DRAFT).toBe(1)

    // Owner 1 deletes DRAFT listing
    await request(app)
      .delete(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner1.accessToken}`)
      .expect(200)

    await request(app)
      .get(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner1.accessToken}`)
      .expect(404)
  })

  it('validates image uploads (magic bytes, primary selection, deletion) and submission completeness', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner = await authenticateViaOtp(app, emailProvider, 'media-owner@parkease.local', 'OWNER')

    const createRes = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(SAMPLE_LISTING_PAYLOAD)
      .expect(201)
    const listingId = createRes.body.data.listing.id as string

    // Submission without images fails with INCOMPLETE_LISTING
    const incompleteRes = await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(400)
    expect(incompleteRes.body.error.code).toBe('INCOMPLETE_LISTING')

    // Reject disguised HTML file with forged image/png MIME type
    await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/images`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .attach('image', Buffer.from('<html><body>not an image</body></html>'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400)

    // Upload valid PNG (becomes primary automatically)
    const img1Res = await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/images`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .field('altText', 'Main garage entrance')
      .attach('image', SAMPLE_PNG_BUFFER, {
        filename: 'entrance.png',
        contentType: 'image/png',
      })
      .expect(201)
    const img1Id = img1Res.body.data.image.id as string
    expect(img1Res.body.data.image.isPrimary).toBe(true)

    // Upload valid JPEG (non-primary initially)
    const img2Res = await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/images`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .attach('image', SAMPLE_JPEG_BUFFER, {
        filename: 'interior.jpg',
        contentType: 'image/jpeg',
      })
      .expect(201)
    const img2Id = img2Res.body.data.image.id as string
    expect(img2Res.body.data.image.isPrimary).toBe(false)

    // Switch primary image to img2
    await request(app)
      .patch(`/api/v1/owners/parking-listings/${listingId}/images/${img2Id}/primary`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)

    // Delete img2 -> img1 gets promoted back to primary automatically
    await request(app)
      .delete(`/api/v1/owners/parking-listings/${listingId}/images/${img2Id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)

    const afterDelete = await request(app)
      .get(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(afterDelete.body.data.listing.images).toHaveLength(1)
    expect(afterDelete.body.data.listing.images[0].id).toBe(img1Id)
    expect(afterDelete.body.data.listing.images[0].isPrimary).toBe(true)

    // Now submission succeeds -> PENDING_REVIEW
    const submitRes = await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)
    expect(submitRes.body.data.listing.status).toBe('PENDING_REVIEW')
    expect(submitRes.body.data.listing.approvalHistory).toHaveLength(1)
  })

  it('transitions APPROVED listing back to PENDING_REVIEW on owner edit (controlled resubmission)', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    await seedAdminUser(prisma, 'admin@parkease.local')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner = await authenticateViaOtp(app, emailProvider, 'resubmit@parkease.local', 'OWNER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const created = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(SAMPLE_LISTING_PAYLOAD)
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
      .send({ note: 'Verified details' })
      .expect(200)

    // Owner edits the approved listing -> transitions back to PENDING_REVIEW
    const edited = await request(app)
      .patch(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Pioneer Square Garage (Updated Rates)' })
      .expect(200)

    expect(edited.body.data.listing.status).toBe('PENDING_REVIEW')
    expect(edited.body.data.listing.approvalHistory[0].previousStatus).toBe('APPROVED')
    expect(edited.body.data.listing.approvalHistory[0].newStatus).toBe('PENDING_REVIEW')
  })

  it('accepts unconstrained latitude, longitude, entranceLatitude, and entranceLongitude values', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })
    const owner = await authenticateViaOtp(app, emailProvider, 'coords-owner@parkease.local', 'OWNER')

    const created = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        ...SAMPLE_LISTING_PAYLOAD,
        latitude: 120.5,
        longitude: -282.35,
        entranceLatitude: -105.25,
        entranceLongitude: 437.64,
      })
      .expect(201)

    expect(created.body.data.listing.latitude).toBeCloseTo(120.5, 5)
    expect(created.body.data.listing.longitude).toBeCloseTo(-282.35, 5)
    expect(created.body.data.listing.entranceLatitude).toBeCloseTo(-105.25, 5)
    expect(created.body.data.listing.entranceLongitude).toBeCloseTo(437.64, 5)
  })
})
