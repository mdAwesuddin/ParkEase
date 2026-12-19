import { Role } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import type { z } from 'zod'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import type { BookingService } from './booking.service.js'
import {
  adminBookingListQuerySchema,
  availabilityCheckSchema,
  cancelBookingSchema,
  checkInSchema,
  checkOutSchema,
  createBookingSchema,
  customerBookingListQuerySchema,
  ownerBookingListQuerySchema,
  ownerSessionsQuerySchema,
  quoteRequestSchema,
  rescheduleBookingSchema,
  verifyEntrySchema,
} from './booking.validators.js'

export function createParkingBookingPublicRouter(deps: {
  service: BookingService
  searchRateLimiter: RequestHandler
  optionalAuthenticate?: RequestHandler
}): Router {
  const router = Router()

  router.post(
    '/:listingId/availability/check',
    deps.searchRateLimiter,
    validateBody(availabilityCheckSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof availabilityCheckSchema>
        const availability = await deps.service.checkAvailability({
          listingId: String(req.params.listingId ?? ''),
          vehicleType: body.vehicleType,
          startTime: body.startTime,
          endTime: body.endTime,
        })
        res.status(200).json({ success: true, data: { availability } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:listingId/quote',
    deps.searchRateLimiter,
    ...(deps.optionalAuthenticate ? [deps.optionalAuthenticate] : []),
    validateBody(quoteRequestSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof quoteRequestSchema>
        const result = await deps.service.getBookingQuote(
          String(req.params.listingId ?? ''),
          body,
          req.auth?.userId ?? null,
        )
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

export function createCustomerBookingsRouter(deps: {
  service: BookingService
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  bookingCreateRateLimiter?: RequestHandler
}): Router {
  const router = Router()
  const customerGuard = [deps.authenticate, deps.authorize(Role.CUSTOMER)]

  router.post(
    '/',
    ...customerGuard,
    ...(deps.bookingCreateRateLimiter ? [deps.bookingCreateRateLimiter] : []),
    validateBody(createBookingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof createBookingSchema>
        const headerIdempotencyKey =
          typeof req.headers['idempotency-key'] === 'string'
            ? req.headers['idempotency-key']
            : undefined
        const result = await deps.service.createBooking(
          req.auth!.userId,
          body,
          headerIdempotencyKey,
        )
        res.status(result.replayed ? 200 : 201).json({
          success: true,
          data: {
            booking: result.booking,
            idempotentReplay: result.replayed,
          },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/',
    ...customerGuard,
    validateQuery(customerBookingListQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof customerBookingListQuerySchema>
        const result = await deps.service.listCustomerBookings(req.auth!.userId, query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/:id',
    ...customerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const booking = await deps.service.getCustomerBookingById(
          req.auth!.userId,
          String(req.params.id ?? ''),
        )
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/:id/qr',
    ...customerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const credential = await deps.service.getCustomerBookingQr(
          req.auth!.userId,
          String(req.params.id ?? ''),
        )
        res.status(200).json({ success: true, data: { credential } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:id/cancel',
    ...customerGuard,
    validateBody(cancelBookingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof cancelBookingSchema>
        const booking = await deps.service.cancelCustomerBooking(
          req.auth!.userId,
          String(req.params.id ?? ''),
          body.reason,
        )
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:id/reschedule',
    ...customerGuard,
    validateBody(rescheduleBookingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof rescheduleBookingSchema>
        const booking = await deps.service.rescheduleCustomerBooking(
          req.auth!.userId,
          String(req.params.id ?? ''),
          body,
        )
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

export function createOwnerBookingsRouter(deps: {
  service: BookingService
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  verifyRateLimiter: RequestHandler
}): Router {
  const router = Router()
  const ownerGuard = [deps.authenticate, deps.authorize(Role.OWNER)]

  router.get(
    '/bookings',
    ...ownerGuard,
    validateQuery(ownerBookingListQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerBookingListQuerySchema>
        const result = await deps.service.listOwnerBookings(req.auth!.userId, query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/bookings/:id',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const booking = await deps.service.getOwnerBookingById(
          req.auth!.userId,
          String(req.params.id ?? ''),
        )
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/parking-sessions',
    ...ownerGuard,
    validateQuery(ownerSessionsQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerSessionsQuerySchema>
        const result = await deps.service.listOwnerParkingSessions(req.auth!.userId, query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/bookings/verify-entry',
    ...ownerGuard,
    deps.verifyRateLimiter,
    validateBody(verifyEntrySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof verifyEntrySchema>
        const verification = await deps.service.verifyOwnerEntry(req.auth!.userId, body)
        res.status(200).json({ success: true, data: { verification } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/bookings/:id/check-in',
    ...ownerGuard,
    deps.verifyRateLimiter,
    validateBody(checkInSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof checkInSchema>
        const booking = await deps.service.checkInBooking(
          req.auth!.userId,
          String(req.params.id ?? ''),
          body,
        )
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/bookings/:id/check-out',
    ...ownerGuard,
    validateBody(checkOutSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const body = req.body as z.infer<typeof checkOutSchema>
        const result = await deps.service.checkOutBooking(
          req.auth!.userId,
          String(req.params.id ?? ''),
          body,
        )
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

export function createAdminBookingsRouter(deps: {
  service: BookingService
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
}): Router {
  const router = Router()
  const adminGuard = [deps.authenticate, deps.authorize(Role.ADMIN)]

  router.get(
    '/bookings',
    ...adminGuard,
    validateQuery(adminBookingListQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminBookingListQuerySchema>
        const result = await deps.service.listAdminBookings(query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/bookings/:id',
    ...adminGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const booking = await deps.service.getAdminBookingById(String(req.params.id ?? ''))
        res.status(200).json({ success: true, data: { booking } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
