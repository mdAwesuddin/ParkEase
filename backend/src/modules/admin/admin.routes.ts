import {
  AccountStatus,
  BookingStatus,
  DisputeStatus,
  ListingStatus,
  OwnerVerificationStatus,
  ReportStatus,
  ReviewStatus,
  RiskFlagStatus,
  Role,
  SupportTicketStatus,
  type PrismaClient,
} from '@prisma/client'
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import {
  adminListQuerySchema,
  approveListingSchema,
  moderationReasonSchema,
} from '../parking/parking.validators.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import { adminOverviewQuerySchema, formatPaiseInr } from '../trust-ops/trustOps.validators.js'
import { AdminListingsService } from './adminListings.service.js'

const updateVerificationSchema = z.object({
  ownerVerificationStatus: z.enum([
    OwnerVerificationStatus.INCOMPLETE,
    OwnerVerificationStatus.PENDING_REVIEW,
    OwnerVerificationStatus.INFORMATION_REQUESTED,
    OwnerVerificationStatus.APPROVED,
    OwnerVerificationStatus.REJECTED,
  ]),
})

export function createAdminRouter(deps: {
  prisma: PrismaClient
  authenticate: RequestHandler
  authorize: (...roles: Role[]) => RequestHandler
  config?: AppEnv
  auditService?: AdminAuditService
  emailService?: EmailService
  realtimeService?: RealtimeService
  adminRateLimiter?: RequestHandler
}): Router {
  const router = Router()
  const adminListingsService = new AdminListingsService(deps.prisma, {
    config: deps.config,
    audit: deps.auditService,
    emailService: deps.emailService,
    realtimeService: deps.realtimeService,
  })
  const adminGuard = [deps.authenticate, deps.authorize(Role.ADMIN)]

  // Admin RBAC overview endpoint (Phases 2–6 comprehensive analytics with optional date filter)
  router.get(
    '/overview',
    ...adminGuard,
    ...(deps.adminRateLimiter ? [deps.adminRateLimiter] : []),
    validateQuery(adminOverviewQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminOverviewQuerySchema>
        const createdFilter =
          query.dateFrom || query.dateTo
            ? {
                createdAt: {
                  ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
                  ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
                },
              }
            : {}

        const [
          totalUsers,
          totalCustomers,
          activeCustomers,
          suspendedCustomers,
          newCustomersInRange,
          totalOwners,
          pendingOwners,
          infoRequestedOwners,
          approvedOwners,
          rejectedOwners,
          suspendedOwners,
          totalListings,
          pendingListings,
          approvedListings,
          rejectedListings,
          suspendedListings,
          totalBookings,
          confirmedBookings,
          completedBookings,
          cancelledBookings,
          noShowBookings,
          activeSessions,
          capturedPaymentsAgg,
          pendingPaymentsCount,
          failedPaymentsCount,
          outstandingObligationsAgg,
          pendingRefunds,
          processedRefundsAgg,
          reconciliationExceptions,
          openSupportTickets,
          openDisputes,
          unreviewedReports,
          pendingReviewModeration,
          unresolvedRiskFlags,
        ] = await Promise.all([
          deps.prisma.user.count(),
          deps.prisma.user.count({ where: { roles: { some: { role: Role.CUSTOMER } } } }),
          deps.prisma.user.count({
            where: { roles: { some: { role: Role.CUSTOMER } }, accountStatus: AccountStatus.ACTIVE },
          }),
          deps.prisma.user.count({
            where: { roles: { some: { role: Role.CUSTOMER } }, accountStatus: AccountStatus.SUSPENDED },
          }),
          deps.prisma.user.count({
            where: { roles: { some: { role: Role.CUSTOMER } }, ...createdFilter },
          }),
          deps.prisma.user.count({ where: { roles: { some: { role: Role.OWNER } } } }),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.PENDING_REVIEW },
          }),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.INFORMATION_REQUESTED },
          }),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.APPROVED },
          }),
          deps.prisma.ownerProfile.count({
            where: { ownerVerificationStatus: OwnerVerificationStatus.REJECTED },
          }),
          deps.prisma.user.count({
            where: { roles: { some: { role: Role.OWNER } }, accountStatus: AccountStatus.SUSPENDED },
          }),
          deps.prisma.parkingListing.count({ where: createdFilter }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.PENDING_REVIEW },
          }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.APPROVED },
          }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.REJECTED },
          }),
          deps.prisma.parkingListing.count({
            where: { status: ListingStatus.SUSPENDED },
          }),
          deps.prisma.booking.count({ where: createdFilter }),
          deps.prisma.booking.count({ where: { status: BookingStatus.CONFIRMED, ...createdFilter } }),
          deps.prisma.booking.count({ where: { status: BookingStatus.COMPLETED, ...createdFilter } }),
          deps.prisma.booking.count({ where: { status: BookingStatus.CANCELLED, ...createdFilter } }),
          deps.prisma.booking.count({ where: { status: BookingStatus.NO_SHOW, ...createdFilter } }),
          deps.prisma.parkingSession.count({ where: { status: 'ACTIVE' } }),
          deps.prisma.paymentRecord.aggregate({
            where: {
              attemptStatus: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
              ...createdFilter,
            },
            _count: { id: true },
            _sum: { amountPaise: true },
          }),
          deps.prisma.paymentRecord.count({
            where: { attemptStatus: { in: ['CREATED', 'PENDING', 'AUTHORIZED'] }, ...createdFilter },
          }),
          deps.prisma.paymentRecord.count({
            where: { attemptStatus: 'FAILED', ...createdFilter },
          }),
          deps.prisma.paymentObligation.aggregate({
            where: { status: { in: ['PAYMENT_DUE', 'PARTIALLY_PAID'] } },
            _count: { id: true },
            _sum: { dueAmountPaise: true },
          }),
          deps.prisma.paymentRefund.count({ where: { status: 'PENDING' } }),
          deps.prisma.paymentRefund.aggregate({
            where: { status: 'PROCESSED', ...createdFilter },
            _count: { id: true },
            _sum: { amountPaise: true },
          }),
          deps.prisma.paymentReconciliationRecord.count({ where: { status: 'EXCEPTION' } }),
          deps.prisma.supportTicket.count({
            where: {
              status: {
                in: [
                  SupportTicketStatus.OPEN,
                  SupportTicketStatus.IN_PROGRESS,
                  SupportTicketStatus.WAITING_FOR_SUPPORT,
                ],
              },
            },
          }),
          deps.prisma.bookingDispute.count({
            where: {
              status: {
                in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.WAITING_FOR_INFO],
              },
            },
          }),
          deps.prisma.marketplaceReport.count({
            where: {
              status: { in: [ReportStatus.NEW, ReportStatus.UNDER_REVIEW, ReportStatus.ESCALATED] },
            },
          }),
          deps.prisma.customerReview.count({
            where: { status: ReviewStatus.PENDING_MODERATION },
          }),
          deps.prisma.operationalRiskFlag.count({
            where: { status: { in: [RiskFlagStatus.OPEN, RiskFlagStatus.ESCALATED] } },
          }),
        ])

        res.status(200).json({
          success: true,
          data: {
            adminUserId: req.auth!.userId,
            roles: req.auth!.roles,
            rbacVerified: true,
            dateRange: {
              dateFrom: query.dateFrom ?? null,
              dateTo: query.dateTo ?? null,
            },
            summary: {
              // Preserved Phase 2–5 flat keys
              totalUsers,
              pendingOwnerReviews: pendingOwners,
              pendingListingReviews: pendingListings,
              approvedListings,
              totalBookings,
              activeSessions,
              capturedPayments: capturedPaymentsAgg._count.id,
              pendingRefunds,
              reconciliationExceptions,
              // Phase 6 rich operational groups
              customers: {
                total: totalCustomers,
                newInRange: newCustomersInRange,
                active: activeCustomers,
                suspended: suspendedCustomers,
              },
              owners: {
                total: totalOwners,
                pendingVerification: pendingOwners,
                informationRequested: infoRequestedOwners,
                approved: approvedOwners,
                rejected: rejectedOwners,
                suspended: suspendedOwners,
              },
              marketplace: {
                totalListings,
                pendingListings,
                approvedListings,
                rejectedListings,
                suspendedListings,
              },
              bookings: {
                total: totalBookings,
                confirmed: confirmedBookings,
                activeSessions,
                completed: completedBookings,
                cancelled: cancelledBookings,
                noShow: noShowBookings,
              },
              payments: {
                capturedCount: capturedPaymentsAgg._count.id,
                capturedTotalFormatted: formatPaiseInr(capturedPaymentsAgg._sum.amountPaise ?? 0),
                pendingCount: pendingPaymentsCount,
                failedCount: failedPaymentsCount,
                outstandingObligationsCount: outstandingObligationsAgg._count.id,
                outstandingObligationsFormatted: formatPaiseInr(
                  outstandingObligationsAgg._sum.dueAmountPaise ?? 0,
                ),
                pendingRefunds,
                processedRefundsCount: processedRefundsAgg._count.id,
                processedRefundsFormatted: formatPaiseInr(
                  processedRefundsAgg._sum.amountPaise ?? 0,
                ),
              },
              trustAndOperations: {
                openSupportTickets,
                openDisputes,
                unreviewedReports,
                pendingReviewModeration,
                unresolvedRiskFlags,
              },
            },
          },
        })
      } catch (error) {
        next(error)
      }
    },
  )

  // Backward-compatible Phase 2 admin-only operation to modify owner verification status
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

        const updated = await deps.prisma.$transaction(async (tx) => {
          const next = await tx.ownerProfile.update({
            where: { userId },
            data: {
              ownerVerificationStatus,
              reviewedAt: new Date(),
              reviewedByUserId: req.auth!.userId,
            },
          })

          await tx.ownerVerificationReview.create({
            data: {
              ownerId: userId,
              actorUserId: req.auth!.userId,
              action: `STATUS_SET_${ownerVerificationStatus}`,
              previousStatus: existing.ownerVerificationStatus,
              newStatus: ownerVerificationStatus,
              reason: 'Updated via administrator verification endpoint.',
            },
          })

          await deps.auditService?.record(
            {
              actorUserId: req.auth!.userId,
              action: 'OWNER_VERIFICATION_UPDATED',
              entityType: 'OWNER_PROFILE',
              entityId: userId,
              before: { verificationStatus: existing.ownerVerificationStatus },
              after: { verificationStatus: ownerVerificationStatus },
            },
            tx,
          )

          return next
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
  // PHASE 3 + PHASE 6 – ADMIN PARKING LISTING MODERATION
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
    '/parking-listings/:id/request-corrections',
    ...adminGuard,
    validateBody(moderationReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof moderationReasonSchema>
        const listing = await adminListingsService.requestCorrections(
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

  router.post(
    '/parking-listings/:id/reinstate',
    ...adminGuard,
    validateBody(moderationReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof moderationReasonSchema>
        const listing = await adminListingsService.reinstateListing(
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
