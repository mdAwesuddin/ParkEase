import { Role, type PrismaClient } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateBody } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'

const updateCustomerProfileSchema = z.object({
  displayName: z.string().trim().min(1, 'Display name cannot be empty.').max(120),
})

export function createUsersRouter(deps: {
  prisma: PrismaClient
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
}): Router {
  const router = Router()

  router.get(
    '/profile',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.auth!.userId
        const profile = await deps.prisma.customerProfile.findUnique({
          where: { userId },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                emailVerified: true,
                accountStatus: true,
                roles: { select: { role: true } },
              },
            },
          },
        })

        if (!profile) {
          throw new AppError(404, 'NOT_FOUND', 'Customer profile not found.')
        }

        res.status(200).json({
          success: true,
          data: {
            profile: {
              id: profile.id,
              userId: profile.userId,
              displayName: profile.displayName,
              email: profile.user.email,
              accountStatus: profile.user.accountStatus,
              roles: profile.user.roles.map((r) => r.role),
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
    deps.authorize(Role.CUSTOMER),
    validateBody(updateCustomerProfileSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const userId = req.auth!.userId
        const { displayName } = req.body as z.infer<typeof updateCustomerProfileSchema>

        const updated = await deps.prisma.customerProfile.upsert({
          where: { userId },
          update: { displayName },
          create: { userId, displayName },
        })

        res.status(200).json({
          success: true,
          data: {
            profile: {
              id: updated.id,
              userId: updated.userId,
              displayName: updated.displayName,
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
