import { ListingStatus, OwnerVerificationStatus, Role, type PrismaClient } from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import {
  adminListQuerySchema,
  approveListingSchema,
  moderationReasonSchema,
} from '../parking/parking.validators.js'
import { AdminListingsService } from './adminListings.service.js'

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
  const adminListingsService = new AdminListingsService(deps.prisma)
  const adminGuard = [deps.authenticate, deps.authorize(Role.ADMIN)]

  // Admin RBAC overview endpoint (Phase 2 + Phase 3 listing moderation summary)
  router.get(
    '/overview',
    ...adminGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const [
          totalUsers,
          pendingOwners,
          pendingListings,
          approvedListings,
          totalBookings,
          activeSessions,
          capturedPayments,
          pendingRefunds,
          reconciliationExceptions,
        ] = await Promise.all([
          deps.prisma.user.count(),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.PENDING_REVIEW },
          }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.PENDING_REVIEW },
          }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.APPROVED },
          }),
          deps.prisma.booking.count(),
          deps.prisma.parkingSession.count({
            where: { status: 'ACTIVE' },
          }),
          deps.prisma.paymentRecord.count({
            where: { attemptStatus: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } },
          }),
          deps.prisma.paymentRefund.count({
            where: { status: 'PENDING' },
          }),
          deps.prisma.paymentReconciliationRecord.count({
            where: { status: 'EXCEPTION' },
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
              pendingListingReviews: pendingListings,
              approvedListings,
              totalBookings,
              activeSessions,
              capturedPayments,
              pendingRefunds,
              reconciliationExceptions,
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
    ...adminGuard,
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

  // ============================================================================
  // PHASE 3 – ADMIN PARKING LISTING MODERATION
  // ============================================================================

  router.get(
    '/parking-listings',
    ...adminGuard,
    validateQuery(adminListQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminListQuerySchema>
        const result = await adminListingsService.listListings(query)
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/parking-listings/:id',
    ...adminGuard,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const listing = await adminListingsService.getListingDetail(String(req.params.id ?? ''))
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/parking-listings/:id/approve',
    ...adminGuard,
    validateBody(approveListingSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { note } = req.body as z.infer<typeof approveListingSchema>
        const listing = await adminListingsService.approveListing(
          req.auth!.userId,
          String(req.params.id ?? ''),
          note,
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/parking-listings/:id/reject',
    ...adminGuard,
    validateBody(moderationReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof moderationReasonSchema>
        const listing = await adminListingsService.rejectListing(
          req.auth!.userId,
          String(req.params.id ?? ''),
          reason,
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/parking-listings/:id/suspend',
    ...adminGuard,
    validateBody(moderationReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof moderationReasonSchema>
        const listing = await adminListingsService.suspendListing(
          req.auth!.userId,
          String(req.params.id ?? ''),
          reason,
        )
        res.status(200).json({ success: true, data: { listing } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
