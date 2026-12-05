import fs from 'node:fs/promises'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { io as createSocketClient } from 'socket.io-client'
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

describe('Phase 4 integration – QR Access Verification, Parking Sessions, Overtime & Socket.IO Auth', () => {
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

  it('completes QR verify -> check-in -> replay rejection -> check-out with overtime & emails, and enforces Socket.IO auth', async () => {
    const emailProvider = new InMemoryEmailProvider()
    const storage = new LocalDiskStorageProvider(uploadDir, '/uploads')
    const { app, realtimeService, bookingService } = createTestHarness({
      prisma,
      emailProvider,
      mediaStorage: storage,
    })

    const httpServer = http.createServer(app)
    realtimeService.attach(httpServer)
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', () => resolve()))
    const port = (httpServer.address() as AddressInfo).port
    const socketUrl = `http://127.0.0.1:${port}`

    try {
      const owner1 = await authenticateViaOtp(app, emailProvider, 'sess-owner1@parqorbit.local', 'OWNER')
      const owner2 = await authenticateViaOtp(app, emailProvider, 'sess-owner2@parqorbit.local', 'OWNER')
      const cust1 = await authenticateViaOtp(app, emailProvider, 'sess-cust1@parqorbit.local', 'CUSTOMER')
      const cust2 = await authenticateViaOtp(app, emailProvider, 'sess-cust2@parqorbit.local', 'CUSTOMER')
      const admin = await authenticateViaOtp(app, emailProvider, 'admin@parkease.local', 'ADMIN')

      // Create & approve listing
      const created = await request(app)
        .post('/api/v1/owners/parking-listings')
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({
          title: 'MG Road Session Garage',
          description: 'Covered city-center parking with QR entry verification.',
          category: 'COVERED_GARAGE',
          addressLine1: '12 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          country: 'India',
          postalCode: '560001',
          latitude: 12.9756,
          longitude: 77.6066,
          currency: 'INR',
          paymentPolicy: 'AFTER_PARKING',
          gracePeriodMinutes: 15,
          overtimeMultiplier: 1.5,
          capacities: [{ vehicleType: 'SEDAN', totalCapacity: 5 }],
          pricing: [{ vehicleType: null, hourlyRate: 100, minDurationMinutes: 60, currency: 'INR' }],
          amenityCodes: ['COVERED_PARKING', 'CCTV'],
        })
        .expect(201)
      const listingId = created.body.data.listing.id as string

      await request(app)
        .post(`/api/v1/owners/parking-listings/${listingId}/images`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .attach('image', SAMPLE_PNG_BUFFER, { filename: 'lot.png', contentType: 'image/png' })
        .expect(201)

      await request(app)
        .post(`/api/v1/owners/parking-listings/${listingId}/submit`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .expect(200)

      await request(app)
        .post(`/api/v1/admin/parking-listings/${listingId}/approve`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({})
        .expect(200)

      // Book starting right now (so check-in window is currently open)
      const startTime = new Date(Date.now() + 2 * 60_000)
      const endTime = new Date(startTime.getTime() + 2 * 60 * 60_000)

      const bookRes = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${cust1.accessToken}`)
        .send({
          listingId,
          vehicleType: 'SEDAN',
          vehiclePlateNumber: 'KA03EF5555',
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
        })
        .expect(201)

      const bookingId = bookRes.body.data.booking.id as string
      const bookingRef = bookRes.body.data.booking.bookingReference as string

      // Customer retrieves cryptographic QR token
      const qrRes = await request(app)
        .get(`/api/v1/bookings/${bookingId}/qr`)
        .set('Authorization', `Bearer ${cust1.accessToken}`)
        .expect(200)
      const qrToken = qrRes.body.data.credential.qrToken as string
      expect(qrToken).toMatch(/^pq1\./)

      // Verify QR token was NEVER leaked in any dispatched email
      for (const mail of emailProvider.sent) {
        expect(mail.text).not.toContain(qrToken)
        expect(mail.html).not.toContain(qrToken)
      }

      // Socket.IO security check: unauthenticated connection fails
      const unauthSocket = createSocketClient(socketUrl, { reconnection: false })
      const unauthError = await new Promise<string>((resolve) => {
        unauthSocket.on('connect_error', (err) => resolve(err.message))
      })
      expect(unauthError).toBe('UNAUTHORIZED')
      unauthSocket.close()

      // Authenticated cust2 cannot subscribe to cust1's booking or owner1's listing
      const cust2Socket = createSocketClient(socketUrl, {
        auth: { token: cust2.accessToken },
        reconnection: false,
      })
      await new Promise<void>((resolve) => cust2Socket.on('connect', () => resolve()))
      const forbiddenBookingSub = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        cust2Socket.emit('subscribe:booking', bookingId, resolve)
      })
      expect(forbiddenBookingSub).toEqual({ ok: false, error: 'FORBIDDEN' })
      const forbiddenListingSub = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        cust2Socket.emit('subscribe:listing', listingId, resolve)
      })
      expect(forbiddenListingSub).toEqual({ ok: false, error: 'FORBIDDEN' })
      cust2Socket.close()

      // Authenticated cust1 connects and listens for booking.checked_in event
      const cust1Socket = createSocketClient(socketUrl, {
        auth: { token: cust1.accessToken },
        reconnection: false,
      })
      await new Promise<void>((resolve) => cust1Socket.on('connect', () => resolve()))
      const checkedInEventPromise = new Promise<{ bookingId: string; status: string }>((resolve) => {
        cust1Socket.once('booking.checked_in', resolve)
      })

      // Invalid QR fails (404), Owner 2 verifying Owner 1's QR fails (403)
      await request(app)
        .post('/api/v1/owners/bookings/verify-entry')
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ qrToken: 'pq1.invalid-fake-token-12345' })
        .expect(404)

      await request(app)
        .post('/api/v1/owners/bookings/verify-entry')
        .set('Authorization', `Bearer ${owner2.accessToken}`)
        .send({ qrToken })
        .expect(403)

      // Check-out before active session fails (409 NO_ACTIVE_SESSION)
      await request(app)
        .post(`/api/v1/owners/bookings/${bookingId}/check-out`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({})
        .expect(409)

      // Valid QR verification by Owner 1 succeeds
      const verifyRes = await request(app)
        .post('/api/v1/owners/bookings/verify-entry')
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ qrToken })
        .expect(200)
      expect(verifyRes.body.data.verification.valid).toBe(true)
      expect(verifyRes.body.data.verification.canCheckIn).toBe(true)
      expect(verifyRes.body.data.verification.booking.bookingReference).toBe(bookingRef)

      // Check-in succeeds via QR
      const checkInRes = await request(app)
        .post(`/api/v1/owners/bookings/${bookingId}/check-in`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ qrToken, notes: 'Bay B2' })
        .expect(200)
      expect(checkInRes.body.data.booking.status).toBe('ACTIVE')
      expect(checkInRes.body.data.booking.accessCredential.status).toBe('USED')

      // Realtime Socket.IO event delivered to customer!
      const rtPayload = await checkedInEventPromise
      expect(rtPayload.bookingId).toBe(bookingId)
      expect(rtPayload.status).toBe('ACTIVE')
      cust1Socket.close()

      // Replaying used QR fails (409 QR_CREDENTIAL_USED) and duplicate check-in fails (409 DUPLICATE_CHECKIN)
      const replayVerify = await request(app)
        .post('/api/v1/owners/bookings/verify-entry')
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ qrToken })
        .expect(409)
      expect(replayVerify.body.error.code).toBe('QR_CREDENTIAL_USED')

      await request(app)
        .post(`/api/v1/owners/bookings/${bookingId}/check-in`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ bookingReference: bookingRef })
        .expect(409)

      // Owner cannot inject arbitrary finalAmountPaise on checkout (strict Zod 400)
      await request(app)
        .post(`/api/v1/owners/bookings/${bookingId}/check-out`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({ finalAmountPaise: 999999 })
        .expect(400)

      // Perform check-out 45 mins past booked duration from check-in -> 15m grace + 30m overtime = ₹75 overtime -> ₹275 final!
      const checkedInAt = new Date(checkInRes.body.data.booking.parkingSession.checkedInAt as string)
      const checkoutAt = new Date(checkedInAt.getTime() + (120 + 45) * 60_000)
      const checkoutResult = await bookingService.checkOutBooking(
        owner1.userId,
        bookingId,
        { notes: 'Clean exit' },
        checkoutAt,
      )
      expect(checkoutResult.booking.status).toBe('COMPLETED')
      expect(checkoutResult.checkoutSummary.overtimeMinutes).toBe(30)
      expect(checkoutResult.checkoutSummary.overtimeAmountPaise).toBe(7500)
      expect(checkoutResult.checkoutSummary.finalAmountPaise).toBe(27500)

      // Duplicate check-out blocked (409 DUPLICATE_CHECKOUT)
      await request(app)
        .post(`/api/v1/owners/bookings/${bookingId}/check-out`)
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .send({})
        .expect(409)

      // Owner parking sessions list returns completed session
      const sessionsRes = await request(app)
        .get('/api/v1/owners/parking-sessions?status=COMPLETED')
        .set('Authorization', `Bearer ${owner1.accessToken}`)
        .expect(200)
      expect(sessionsRes.body.data.sessions).toHaveLength(1)
      expect(sessionsRes.body.data.sessions[0].finalAmountPaise).toBe(27500)
    } finally {
      await realtimeService.close()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    }
  })
})
