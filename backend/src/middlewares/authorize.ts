import { AccountStatus, Role, type PrismaClient } from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../utils/AppError.js'

export function createAuthorizeMiddleware(prisma: PrismaClient) {
  return function authorize(...allowedRoles: Role[]) {
    return async function roleGuard(
      req: Request,
      _res: Response,
      next: NextFunction,
    ): Promise<void> {
      try {
        if (!req.auth) {
          throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.')
        }

        const hasTokenRole = req.auth.roles.some((role) => allowedRoles.includes(role))
        if (!hasTokenRole) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'You do not have permission to perform this action.',
          )
        }

        // Verify live account status and current DB role assignments so suspended accounts
        // or revoked ADMIN/OWNER roles take effect immediately without waiting for JWT expiry.
        const user = await prisma.user.findUnique({
          where: { id: req.auth.userId },
          include: { roles: true },
        })

        if (!user) {
          throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists.')
        }

        if (user.accountStatus !== AccountStatus.ACTIVE) {
          throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is not active.')
        }

        const currentRoles = user.roles.map((r) => r.role)
        const hasLiveRole = currentRoles.some((role) => allowedRoles.includes(role))
        if (!hasLiveRole) {
          throw new AppError(
            403,
            'FORBIDDEN',
            'You do not have permission to perform this action.',
          )
        }

        req.auth = {
          userId: user.id,
          roles: currentRoles,
        }

        next()
      } catch (error) {
        next(error)
      }
    }
  }
}
