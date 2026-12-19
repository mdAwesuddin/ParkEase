import { Role, type PrismaClient } from '@prisma/client'
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import multer from 'multer'
import type { z } from 'zod'
import { validateBody } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import type { OwnerAndCustomerManagementService } from '../trust-ops/ownerManagement.service.js'
import type { ReviewsAndReportsService } from '../trust-ops/reviewsAndReports.service.js'
import {
  ownerProfileExtendedUpdateSchema,
  uploadOwnerDocumentSchema,
} from '../trust-ops/trustOps.validators.js'

export function createOwnersRouter(deps: {
  prisma: PrismaClient
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  ownerManagementService: OwnerAndCustomerManagementService
  reviewsAndReportsService: ReviewsAndReportsService
  maxDocumentBytes: number
}): Router {
  const router = Router()
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.maxDocumentBytes, files: 1 },
  })

  router.get(
    '/profile',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.ownerManagementService.getOwnerProfileSelf(req.auth!.userId)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/profile',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateBody(ownerProfileExtendedUpdateSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.ownerManagementService.updateOwnerProfileSelf(
          req.auth!.userId,
          req.body as z.infer<typeof ownerProfileExtendedUpdateSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // Private owner verification documents (never publicly exposed)
  router.get(
    '/documents',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const documents = await deps.ownerManagementService.listOwnerDocuments(req.auth!.userId)
        res.status(200).json({ success: true, data: { documents } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/documents',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    (req, res, next) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (!err) {
          next()
          return
        }
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          next(new AppError(400, 'FILE_TOO_LARGE', 'Document exceeds maximum allowed size.'))
          return
        }
        next(new AppError(400, 'UPLOAD_ERROR', 'Unable to process uploaded verification document.'))
      })
    },
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'FILE_REQUIRED', 'Verification document file is required.')
        }
        const parsed = uploadOwnerDocumentSchema.safeParse(req.body)
        if (!parsed.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document metadata.', {
            fieldErrors: parsed.error.flatten().fieldErrors,
          })
        }
        const doc = await deps.ownerManagementService.uploadOwnerDocument({
          ownerId: req.auth!.userId,
          category: parsed.data.category,
          label: parsed.data.label,
          replacesDocumentId: parsed.data.replacesDocumentId,
          file: req.file,
        })
        res.status(201).json({ success: true, data: { document: doc } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/documents/:documentId',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const file = await deps.ownerManagementService.downloadOwnerDocument({
          documentId: String(req.params.documentId),
          actorUserId: req.auth!.userId,
          isAdmin: false,
        })
        res.setHeader('Content-Type', file.mimeType)
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Cache-Control', 'private, no-store, max-age=0')
        const inlinePreview = req.query.preview === 'true'
        if (inlinePreview) {
          res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
        }
        const disposition = inlinePreview ? 'inline' : 'attachment'
        const safeName = file.originalFileName.replace(/["\\\r\n]/g, '_')
        res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`)
        res.status(200).send(file.buffer)
      } catch (error) {
        next(error)
      }
    },
  )

  // Owner reviews across all their listings
  router.get(
    '/reviews',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const page = Math.max(1, Number(req.query.page) || 1)
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20))
        const data = await deps.reviewsAndReportsService.listOwnerReviews(req.auth!.userId, {
          page,
          limit,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
