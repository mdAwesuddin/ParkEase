import { Role } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import { createImageUploadMiddleware } from '../media/media.upload.js'
import {
  createListingSchema,
  ownerListQuerySchema,
  reorderImagesSchema,
  updateListingSchema,
} from '../parking/parking.validators.js'
import type { OwnerListingsService } from './ownerListings.service.js'

export function createOwnerListingsRouter(deps: {
  service: OwnerListingsService
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  maxImageSizeBytes: number
}): Router {
  const router = Router()
  const ownerGuard = [deps.authenticate, deps.authorize(Role.OWNER)]
  const uploadSingleImage = createImageUploadMiddleware(deps.maxImageSizeBytes)

  router.post(
    '/',
    ...ownerGuard,
    validateBody(createListingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await deps.service.createListing(
          req.auth!.userId,
          req.body as z.infer<typeof createListingSchema>,
        )
        res.status(201).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/',
    ...ownerGuard,
    validateQuery(ownerListQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerListQuerySchema>
        const result = await deps.service.listOwnerListings(req.auth!.userId, query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/:id',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await deps.service.getOwnerListingById(
          req.auth!.userId,
          String(req.params.id ?? ''),
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/:id',
    ...ownerGuard,
    validateBody(updateListingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await deps.service.updateListing(
          req.auth!.userId,
          String(req.params.id ?? ''),
          req.body as z.infer<typeof updateListingSchema>,
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.delete(
    '/:id',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.service.deleteListing(req.auth!.userId, String(req.params.id ?? ''))
        res.status(200).json({
          success: true,
          data: { message: 'Parking listing deleted successfully.' },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:id/submit',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await deps.service.submitListing(
          req.auth!.userId,
          String(req.params.id ?? ''),
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:id/images',
    ...ownerGuard,
    uploadSingleImage,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsedAltText = z.string().trim().max(240).optional().safeParse(
          typeof req.body?.altText === 'string' && req.body.altText.trim() !== ''
            ? req.body.altText
            : undefined,
        )
        if (!parsedAltText.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Image alt text must be 240 characters or fewer.')
        }
        const altText = parsedAltText.data
        const image = await deps.service.uploadImage(
          req.auth!.userId,
          String(req.params.id ?? ''),
          req.file,
          altText,
        )
        res.status(201).json({ success: true, data: { image } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/:id/images/reorder',
    ...ownerGuard,
    validateBody(reorderImagesSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { imageIds } = req.body as z.infer<typeof reorderImagesSchema>
        const images = await deps.service.reorderImages(
          req.auth!.userId,
          String(req.params.id ?? ''),
          imageIds,
        )
        res.status(200).json({ success: true, data: { images } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/:id/images/:imageId/primary',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const image = await deps.service.setPrimaryImage(
          req.auth!.userId,
          String(req.params.id ?? ''),
          String(req.params.imageId ?? ''),
        )
        res.status(200).json({ success: true, data: { image } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.delete(
    '/:id/images/:imageId',
    ...ownerGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        await deps.service.deleteImage(
          req.auth!.userId,
          String(req.params.id ?? ''),
          String(req.params.imageId ?? ''),
        )
        res.status(200).json({
          success: true,
          data: { message: 'Image deleted successfully.' },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
