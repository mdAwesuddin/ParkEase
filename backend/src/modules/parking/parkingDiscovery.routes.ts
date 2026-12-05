import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateQuery } from '../../middlewares/validate.js'
import { publicSearchQuerySchema } from './parking.validators.js'
import type { ParkingDiscoveryService } from './parkingDiscovery.service.js'

const geocodeQuerySchema = z.object({
  q: z.string().trim().min(2, 'Query must be at least 2 characters.').max(200),
})

const detailCoordsSchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.lat !== undefined) !== (val.lng !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lat'],
        message: 'Both lat and lng must be provided together.',
      })
    }
  })

export function createParkingDiscoveryRouter(deps: {
  service: ParkingDiscoveryService
  searchRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.get('/amenities', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const amenities = await deps.service.listAmenities()
      res.status(200).json({ success: true, data: { amenities } })
    } catch (error) {
      next(error)
    }
  })

  router.get(
    '/geocode',
    deps.searchRateLimiter,
    validateQuery(geocodeQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const { q } = res.locals.validatedQuery as z.infer<typeof geocodeQuerySchema>
        const results = await deps.service.geocodeDestination(q)
        res.status(200).json({ success: true, data: { results } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/search',
    deps.searchRateLimiter,
    validateQuery(publicSearchQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof publicSearchQuerySchema>
        const result = await deps.service.searchPublicListings(query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/:id',
    deps.searchRateLimiter,
    validateQuery(detailCoordsSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const coords = res.locals.validatedQuery as z.infer<typeof detailCoordsSchema>
        const listing = await deps.service.getPublicListingDetail(
          String(req.params.id ?? ''),
          coords,
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
