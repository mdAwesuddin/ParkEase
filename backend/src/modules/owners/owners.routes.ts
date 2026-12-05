import { OwnerVerificationStatus, Role, type PrismaClient } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateBody } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'

// Strict object schema rejects unknown fields such as ownerVerificationStatus to prevent self-approval
const updateOwnerProfileSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Display name is required.').max(120).optional(),
    businessName: z.string().trim().min(1, 'Business name is required.').max(180).optional(),
    submitForReview: z.boolean().optional(),
  })
  .strict()

export function createOwnersRouter(deps: {
  prisma: PrismaClient
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
}): Router {
  const router = Router()

  router.get(
    '/profile',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.auth!.userId
        const profile = await deps.prisma.ownerProfile.findUnique({
          where: { userId },
        })

        if (!profile) {
          throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
        }

        res.status(200).json({
          success: true,
          data: {
            ownerProfile: {
              id: profile.id,
              userId: profile.userId,
              displayName: profile.displayName,
              businessName: profile.businessName,
              ownerVerificationStatus: profile.ownerVerificationStatus,
              createdAt: profile.createdAt.toISOString(),
              updatedAt: profile.updatedAt.toISOString(),
            },
          },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/profile',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateBody(updateOwnerProfileSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.auth!.userId
        const input = req.body as z.infer<typeof updateOwnerProfileSchema>

        const existing = await deps.prisma.ownerProfile.findUnique({
          where: { userId },
        })

        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
        }

        const nextDisplayName = input.displayName ?? existing.displayName
        const nextBusinessName = input.businessName ?? existing.businessName
        let nextStatus = existing.ownerVerificationStatus

        if (input.submitForReview) {
          if (
            existing.ownerVerificationStatus !== OwnerVerificationStatus.INCOMPLETE &&
            existing.ownerVerificationStatus !== OwnerVerificationStatus.REJECTED
          ) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              `Cannot submit owner profile for review while status is ${existing.ownerVerificationStatus}.`,
            )
          }

          if (!nextDisplayName?.trim() || !nextBusinessName?.trim()) {
            throw new AppError(
              400,
              'VALIDATION_ERROR',
              'Both displayName and businessName are required before submitting for review.',
            )
          }

          nextStatus = OwnerVerificationStatus.PENDING_REVIEW
        }

        const updated = await deps.prisma.ownerProfile.update({
          where: { userId },
          data: {
            displayName: nextDisplayName,
            businessName: nextBusinessName,
            ownerVerificationStatus: nextStatus,
          },
        })

        res.status(200).json({
          success: true,
          data: {
            ownerProfile: {
              id: updated.id,
              userId: updated.userId,
              displayName: updated.displayName,
              businessName: updated.businessName,
              ownerVerificationStatus: updated.ownerVerificationStatus,
              createdAt: updated.createdAt.toISOString(),
              updatedAt: updated.updatedAt.toISOString(),
            },
          },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
