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

const BASE_LISTING = {
  title: 'Bell Street Pier Parking',
  description: 'Covered waterfront parking near cruise terminal and downtown offices.',
  category: 'MULTI_LEVEL',
  addressLine1: '2323 Elliott Ave',
  city: 'Seattle',
  state: 'WA',
  country: 'United States',
  postalCode: '98121',
  latitude: 47.6122,
  longitude: -122.3489,
  capacities: [{ vehicleType: 'SEDAN', totalCapacity: 120 }],
  pricing: [{ vehicleType: null, hourlyRate: 7, dailyRate: 30, minDurationMinutes: 60 }],
  amenityCodes: ['COVERED_PARKING', 'CCTV'],
  operatingHours: [{ dayOfWeek: 0, isClosed: false, is24Hours: true }],
}

describe('Phase 3 integration – Admin Listing Moderation & Audit History', () => {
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

  it('enforces ADMIN-only moderation, mandatory rejection/suspension reasons, resubmission, and approval history', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app } = createTestHarness({ prisma, emailProvider, mediaStorage: storage })

    const owner = await authenticateViaOtp(app, emailProvider, 'mod-owner@parkease.local', 'OWNER')
    const customer = await authenticateViaOtp(app, emailProvider, 'mod-cust@parkease.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    const created = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send(BASE_LISTING)
      .expect(201)
    const listingId = created.body.data.listing.id as string

    await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/images`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .attach('image', SAMPLE_PNG_BUFFER, { filename: 'pier.png', contentType: 'image/png' })
      .expect(201)

    await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)

    // Non-admin users cannot list or moderate listings
    await request(app)
      .get('/api/v1/admin/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(403)

    await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({})
      .expect(403)

    await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${customer.accessToken}`)
      .send({})
      .expect(403)

    // Admin sees pending listing in moderation queue
    const queueRes = await request(app)
      .get('/api/v1/admin/parking-listings?status=PENDING_REVIEW')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(queueRes.body.data.listings).toHaveLength(1)
    expect(queueRes.body.data.summary.byStatus.PENDING_REVIEW).toBe(1)

    // Rejection without reason fails validation
    await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: '' })
      .expect(400)

    // Admin rejects with clear reason
    const rejectRes = await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/reject`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Please add clear entrance signage photo and height clearance.' })
      .expect(200)
    expect(rejectRes.body.data.listing.status).toBe('REJECTED')
    expect(rejectRes.body.data.listing.rejectionReason).toContain('entrance signage')

    // Owner updates and resubmits rejected listing
    await request(app)
      .patch(`/api/v1/owners/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ entranceInstructions: 'Clearance 2.2m at Elliott Ave ramp.' })
      .expect(200)

    await request(app)
      .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .expect(200)

    // Admin approves
    const approveRes = await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ note: 'All compliance checks passed.' })
      .expect(200)
    expect(approveRes.body.data.listing.status).toBe('APPROVED')
    expect(approveRes.body.data.listing.publishedAt).toBeTruthy()

    // Admin suspends with mandatory reason
    const suspendRes = await request(app)
      .post(`/api/v1/admin/parking-listings/${listingId}/suspend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Temporary structural maintenance closure.' })
      .expect(200)
    expect(suspendRes.body.data.listing.status).toBe('SUSPENDED')

    // Full detail includes complete chronological audit trail
    const detailRes = await request(app)
      .get(`/api/v1/admin/parking-listings/${listingId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200)
    expect(detailRes.body.data.listing.approvalHistory).toHaveLength(5)
    expect(detailRes.body.data.listing.owner.email).toBe('mod-owner@parkease.local')
  })
})
