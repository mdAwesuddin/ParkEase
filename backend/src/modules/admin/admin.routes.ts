import { OwnerVerificationStatus, Role, type PrismaClient } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateBody } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'

const updateVerificationSchema = z.object({
  ownerVerificationStatus: z.enum([
    OwnerVerificationStatus.INCOMPLETE,
    OwnerVerificationStatus.PENDING_REVIEW,
    OwnerVerificationStatus.APPROVED,
    OwnerVerificationStatus.REJECTED,
  ]),
})

export function createAdminRouter(deps: {
  prisma: PrismaClient
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
}): Router {
  const router = Router()

  // Minimal RBAC verification endpoint (Phase 2 — not a full admin dashboard)
  router.get(
    '/overview',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const [totalUsers, pendingOwners] = await Promise.all([
          deps.prisma.user.count(),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.PENDING_REVIEW },
          }),
        ])

        res.status(200).json({
          success: true,
          data: {
            adminUserId: req.auth!.userId,
            roles: req.auth!.roles,
            rbacVerified: true,
            summary: {
              totalUsers,
              pendingOwnerReviews: pendingOwners,
            },
          },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  // Authorized admin-only operation to modify owner verification status
  router.patch(
    '/owners/:userId/verification',
    deps.authenticate,
    deps.authorize(Role.ADMIN),
    validateBody(updateVerificationSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = String(req.params.userId ?? '')
        const { ownerVerificationStatus } = req.body as z.infer<typeof updateVerificationSchema>

        const existing = await deps.prisma.ownerProfile.findUnique({ where: { userId } })
        if (!existing) {
          throw new AppError(404, 'NOT_FOUND', 'Owner profile not found for this user.')
        }

        const updated = await deps.prisma.ownerProfile.update({
          where: { userId },
          data: { ownerVerificationStatus },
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
