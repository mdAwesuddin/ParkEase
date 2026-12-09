import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import request from 'supertest'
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

describe('Phase 6 Integration — Owner Verification, Private Docs, Customer Mgmt, Listing Moderation & Audit', () => {
  beforeEach(async () => {
    await resetDatabase(prisma)
  })

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('enforces full owner verification lifecycle, private document security, and audit trail', async () => {
    await seedAdminUser(prisma, 'admin@parkease.local')
    const emailProvider = new InMemoryEmailProvider()
    const { app } = createTestHarness({
      prisma,
      emailProvider,
      configOverrides: {
        OWNER_REQUIRED_DOC_CATEGORIES: 'BUSINESS_REGISTRATION',
      },
    })

    const ownerA = await authenticateViaOtp(app, emailProvider, 'owner-a@parqorbit.local', 'OWNER')
    const ownerB = await authenticateViaOtp(app, emailProvider, 'owner-b@parqorbit.local', 'OWNER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    // 1. Owner cannot submit incomplete profile or without required doc
    const incompleteRes = await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ displayName: 'Asha', submitForReview: true })
    expect(incompleteRes.status).toBe(400)

    const missingDocRes = await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({
        displayName: 'Asha Rao',
        businessName: 'Indiranagar Multi-Deck',
        businessType: 'PRIVATE_LIMITED',
        city: 'Bengaluru',
        submitForReview: true,
      })
    expect(missingDocRes.status).toBe(400)
    expect(missingDocRes.body.error.code).toBe('OWNER_DOCUMENTS_REQUIRED')

    // 2. Forged binary rejected
    const badBinaryRes = await request(app)
      .post('/api/v1/owners/documents')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .field('category', 'BUSINESS_REGISTRATION')
      .attach('file', Buffer.from('not-a-valid-pdf-binary-at-all'), 'fake.pdf')
    expect(badBinaryRes.status).toBe(400)
    expect(badBinaryRes.body.error.code).toBe('INVALID_DOCUMENT_BINARY')

    // 3. Valid PDF upload succeeds and is private (Owner B cannot download it!)
    const uploadRes = await request(app)
      .post('/api/v1/owners/documents')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .field('category', 'BUSINESS_REGISTRATION')
      .field('label', 'MCA Certificate')
      .attach('file', SAMPLE_PDF_BUFFER, 'mca-cert.pdf')
    expect(uploadRes.status).toBe(201)
    const docId = uploadRes.body.data.document.id as string

    const crossOwnerDownload = await request(app)
      .get(`/api/v1/owners/documents/${docId}`)
      .set('Authorization', `Bearer ${ownerB.accessToken}`)
    expect(crossOwnerDownload.status).toBe(403)

    const selfDownload = await request(app)
      .get(`/api/v1/owners/documents/${docId}`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
    expect(selfDownload.status).toBe(200)
    expect(selfDownload.headers['content-type']).toContain('application/pdf')

    // 4. Owner submits complete profile -> PENDING_REVIEW
    const submitRes = await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({
        displayName: 'Asha Rao',
        businessName: 'Indiranagar Multi-Deck',
        city: 'Bengaluru',
        submitForReview: true,
      })
    expect(submitRes.status).toBe(200)
    expect(submitRes.body.data.ownerProfile.ownerVerificationStatus).toBe('PENDING_REVIEW')

    // 5. Non-admin cannot approve owner
    const nonAdminApprove = await request(app)
      .post(`/api/v1/admin/owners/${ownerA.userId}/approve`)
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({})
    expect(nonAdminApprove.status).toBe(403)

    // 6. Admin views verification queue, downloads doc, rejects doc & requests info
    const queueRes = await request(app)
      .get('/api/v1/admin/owners/verification?status=PENDING_REVIEW')
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(queueRes.status).toBe(200)
    expect(queueRes.body.data.owners.some((o: { ownerId: string }) => o.ownerId === ownerA.userId)).toBe(true)

    const adminDocDownload = await request(app)
      .get(`/api/v1/admin/owner-documents/${docId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(adminDocDownload.status).toBe(200)

    const rejectDocRes = await request(app)
      .post(`/api/v1/admin/owner-documents/${docId}/reject`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Document scan is blurry on page 1', requestReplacement: true })
    expect(rejectDocRes.status).toBe(200)
    expect(rejectDocRes.body.data.document.reviewStatus).toBe('REPLACEMENT_REQUESTED')

    const infoReqRes = await request(app)
      .post(`/api/v1/admin/owners/${ownerA.userId}/request-information`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ message: 'Please upload a clearer registration certificate.' })
    expect(infoReqRes.status).toBe(200)
    expect(infoReqRes.body.data.ownerProfile.ownerVerificationStatus).toBe('INFORMATION_REQUESTED')

    // 7. Owner uploads replacement doc & resubmits
    const replacementRes = await request(app)
      .post('/api/v1/owners/documents')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .field('category', 'BUSINESS_REGISTRATION')
      .field('replacesDocumentId', docId)
      .attach('file', SAMPLE_PNG_BUFFER, 'mca-clear.png')
    expect(replacementRes.status).toBe(201)
    const replacementDocId = replacementRes.body.data.document.id as string

    const resubmitRes = await request(app)
      .patch('/api/v1/owners/profile')
      .set('Authorization', `Bearer ${ownerA.accessToken}`)
      .send({ submitForReview: true })
    expect(resubmitRes.status).toBe(200)
    expect(resubmitRes.body.data.ownerProfile.ownerVerificationStatus).toBe('PENDING_REVIEW')

    // 8. Admin approves replacement doc, then approves owner
    const approveDocRes = await request(app)
      .post(`/api/v1/admin/owner-documents/${replacementDocId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Verified registration details.' })
    expect(approveDocRes.status).toBe(200)

    const approveOwnerRes = await request(app)
      .post(`/api/v1/admin/owners/${ownerA.userId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ note: 'All KYC & business details verified.' })
    expect(approveOwnerRes.status).toBe(200)
    expect(approveOwnerRes.body.data.ownerProfile.ownerVerificationStatus).toBe('APPROVED')

    // 9. Owner detail retains full review history & audit logs exist
    const detailRes = await request(app)
      .get(`/api/v1/admin/owners/${ownerA.userId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(detailRes.status).toBe(200)
    expect(detailRes.body.data.owner.reviewHistory.length).toBeGreaterThanOrEqual(4)

    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs?action=OWNER_APPROVED')
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(auditRes.status).toBe(200)
    expect(auditRes.body.data.logs.length).toBe(1)
  })

  it('supports owner & customer suspension/reactivation without erasing history and blocks suspended owner actions', async () => {
    await seedAdminUser(prisma, 'admin@parkease.local')
    const emailProvider = new InMemoryEmailProvider()
    const { app } = createTestHarness({ prisma, emailProvider })

    const owner = await authenticateViaOtp(app, emailProvider, 'suspend-owner@parqorbit.local', 'OWNER')
    const customer = await authenticateViaOtp(app, emailProvider, 'suspend-cust@parqorbit.local', 'CUSTOMER')
    const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

    // Suspend owner (reason required)
    const missingReason = await request(app)
      .post(`/api/v1/admin/owners/${owner.userId}/suspend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'bad' })
    expect(missingReason.status).toBe(400)

    const suspendOwner = await request(app)
      .post(`/api/v1/admin/owners/${owner.userId}/suspend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Repeated access denial complaints under investigation.' })
    expect(suspendOwner.status).toBe(200)
    expect(suspendOwner.body.data.accountStatus).toBe('SUSPENDED')

    // Suspended owner is immediately blocked from creating new listings
    const blockedListing = await request(app)
      .post('/api/v1/owners/parking-listings')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Should Fail' })
    expect(blockedListing.status).toBe(403)
    expect(blockedListing.body.error.code).toBe('ACCOUNT_INACTIVE')

    // Reactivate owner
    const reactivateOwner = await request(app)
      .post(`/api/v1/admin/owners/${owner.userId}/reactivate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Issue resolved after operational audit.' })
    expect(reactivateOwner.status).toBe(200)
    expect(reactivateOwner.body.data.accountStatus).toBe('ACTIVE')

    // Customer management list, suspend & reactivate
    const custList = await request(app)
      .get('/api/v1/admin/customers?search=suspend-cust')
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(custList.status).toBe(200)
    expect(custList.body.data.customers.length).toBe(1)

    const suspendCust = await request(app)
      .post(`/api/v1/admin/customers/${customer.userId}/suspend`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Abusive conduct reported at parking gate.' })
    expect(suspendCust.status).toBe(200)
    expect(suspendCust.body.data.accountStatus).toBe('SUSPENDED')

    const custDetail = await request(app)
      .get(`/api/v1/admin/customers/${customer.userId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
    expect(custDetail.status).toBe(200)
    expect(custDetail.body.data.customer.accountActions.length).toBe(1)

    const reactivateCust = await request(app)
      .post(`/api/v1/admin/customers/${customer.userId}/reactivate`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Customer appeal approved.' })
    expect(reactivateCust.status).toBe(200)
    expect(reactivateCust.body.data.accountStatus).toBe('ACTIVE')
  })
})
