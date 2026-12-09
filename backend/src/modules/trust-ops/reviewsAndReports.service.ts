import {
  BookingStatus,
  ReportStatus,
  ReportTargetType,
  ReviewStatus,
  RiskSeverity,
  RiskSignalType,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from './audit.service.js'
import type { OperationalRiskService } from './risk.service.js'
import {
  adminModerateReviewSchema,
  adminReportsQuerySchema,
  adminResolveReportSchema,
  adminReviewsQuerySchema,
  createReportSchema,
  createReviewSchema,
  isUuid,
  listReviewsQuerySchema,
  updateReviewSchema,
} from './trustOps.validators.js'

type CreateReviewInput = z.infer<typeof createReviewSchema>
type UpdateReviewInput = z.infer<typeof updateReviewSchema>
type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>
type AdminReviewsQuery = z.infer<typeof adminReviewsQuerySchema>
type AdminModerateReviewInput = z.infer<typeof adminModerateReviewSchema>
type CreateReportInput = z.infer<typeof createReportSchema>
type AdminReportsQuery = z.infer<typeof adminReportsQuerySchema>
type AdminResolveReportInput = z.infer<typeof adminResolveReportSchema>

export class ReviewsAndReportsService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly audit: AdminAuditService
  private readonly riskService: OperationalRiskService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    audit: AdminAuditService
    riskService: OperationalRiskService
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.audit = deps.audit
    this.riskService = deps.riskService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  private assertUuid(id: string, label: string): void {
    if (!isUuid(id)) {
      throw new AppError(404, 'NOT_FOUND', `${label} not found.`)
    }
  }

  private async recalculateListingRating(
    listingId: string,
    tx: PrismaClient | Prisma.TransactionClient,
  ): Promise<{ reviewCount: number; averageRating: number | null }> {
    const agg = await tx.customerReview.aggregate({
      where: { listingId, status: ReviewStatus.PUBLISHED },
      _count: { id: true },
      _avg: { rating: true },
    })

    const reviewCount = agg._count.id
    const averageRating = agg._avg.rating !== null ? Number(agg._avg.rating.toFixed(2)) : null

    await tx.parkingListing.update({
      where: { id: listingId },
      data: {
        reviewCount,
        averageRating,
      },
    })

    return { reviewCount, averageRating }
  }

  private serializeReview(
    review: {
      id: string
      bookingId: string
      listingId: string
      customerId: string
      rating: number
      title: string | null
      comment: string
      status: ReviewStatus
      moderationReason: string | null
      moderatedAt: Date | null
      editedAt: Date | null
      createdAt: Date
      updatedAt: Date
      booking?: { bookingReference: string } | null
      listing?: { id: string; title: string; city: string; ownerId: string } | null
      customer?: {
        id: string
        email: string
        customerProfile?: { displayName: string | null } | null
      } | null
      ownerResponse?: {
        id: string
        ownerId: string
        body: string
        status: ReviewStatus
        moderationReason: string | null
        createdAt: Date
        updatedAt: Date
      } | null
      _count?: { reports: number }
    },
    options: { audience: 'PUBLIC' | 'OWNER' | 'ADMIN' },
  ) {
    const showResponse =
      review.ownerResponse &&
      (options.audience === 'ADMIN' || review.ownerResponse.status === ReviewStatus.PUBLISHED)

    return {
      id: review.id,
      bookingId: review.bookingId,
      bookingReference: review.booking?.bookingReference ?? null,
      listingId: review.listingId,
      listingTitle: review.listing?.title ?? null,
      listingCity: review.listing?.city ?? null,
      rating: review.rating,
      title: review.title,
      comment: review.comment,
      status: review.status,
      authorName:
        review.customer?.customerProfile?.displayName?.trim() ||
        (review.customer?.email ? `${review.customer.email.split('@')[0]}` : 'Verified Driver'),
      ...(options.audience === 'ADMIN'
        ? {
            customerId: review.customerId,
            customerEmail: review.customer?.email ?? null,
            moderationReason: review.moderationReason,
            moderatedAt: review.moderatedAt?.toISOString() ?? null,
            reportsCount: review._count?.reports ?? 0,
          }
        : {}),
      ownerResponse: showResponse
        ? {
            id: review.ownerResponse!.id,
            body: review.ownerResponse!.body,
            status: review.ownerResponse!.status,
            ...(options.audience === 'ADMIN'
              ? { moderationReason: review.ownerResponse!.moderationReason }
              : {}),
            createdAt: review.ownerResponse!.createdAt.toISOString(),
            updatedAt: review.ownerResponse!.updatedAt.toISOString(),
          }
        : null,
      editedAt: review.editedAt?.toISOString() ?? null,
      createdAt: review.createdAt.toISOString(),
      updatedAt: review.updatedAt.toISOString(),
    }
  }

  // ==========================================================================
  // CUSTOMER REVIEWS & OWNER RESPONSES
  // ==========================================================================

  async createCustomerReview(customerId: string, input: CreateReviewInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: input.bookingId },
      include: {
        listing: {
          include: { owner: { select: { id: true, email: true } } },
        },
        customerReview: { select: { id: true } },
      },
    })

    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    if (booking.customerId !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only review bookings you made yourself.')
    }
    if (booking.listing.ownerId === customerId) {
      throw new AppError(403, 'REVIEW_NOT_ELIGIBLE', 'Owners cannot review their own parking listings.')
    }
    if (booking.status !== BookingStatus.COMPLETED) {
      throw new AppError(
        409,
        'REVIEW_NOT_ELIGIBLE',
        'Only completed parking bookings are eligible for customer reviews.',
      )
    }
    if (booking.customerReview) {
      throw new AppError(409, 'DUPLICATE_REVIEW', 'A review has already been submitted for this booking.')
    }

    const initialStatus = this.config.REVIEWS_REQUIRE_MODERATION
      ? ReviewStatus.PENDING_MODERATION
      : ReviewStatus.PUBLISHED

    const created = await this.prisma.$transaction(async (tx) => {
      const review = await tx.customerReview.create({
        data: {
          bookingId: booking.id,
          listingId: booking.listingId,
          customerId,
          rating: input.rating,
          title: input.title?.trim() || null,
          comment: input.comment.trim(),
          status: initialStatus,
        },
        include: {
          booking: { select: { bookingReference: true } },
          listing: { select: { id: true, title: true, city: true, ownerId: true } },
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          ownerResponse: true,
        },
      })

      await this.recalculateListingRating(booking.listingId, tx)
      return review
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: booking.listing.owner.email,
      eventType: 'OWNER_NEW_REVIEW',
      details: {
        subject: `New ${created.rating}-Star Review for ${booking.listing.title}`,
        heading: 'A customer reviewed your parking facility',
        summary: `A verified driver left a ${created.rating}/5 rating for ${booking.listing.title}. Sign in to the Owner Portal to read or respond.`,
        reference: created.id,
        status: created.status,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'review.created',
      userIds: [booking.listing.ownerId, customerId],
      notifyAdmins: true,
      payload: {
        entityType: 'CUSTOMER_REVIEW',
        entityId: created.id,
        status: created.status,
        reference: booking.bookingReference,
        occurredAt: created.createdAt.toISOString(),
      },
    })

    return { review: this.serializeReview(created, { audience: 'PUBLIC' }) }
  }

  async updateCustomerReview(customerId: string, reviewId: string, input: UpdateReviewInput) {
    this.assertUuid(reviewId, 'Review')
    const existing = await this.prisma.customerReview.findUnique({ where: { id: reviewId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.')
    }
    if (existing.customerId !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only edit your own reviews.')
    }

    const windowMs = this.config.REVIEW_EDIT_WINDOW_HOURS * 60 * 60 * 1000
    if (windowMs <= 0 || Date.now() - existing.createdAt.getTime() > windowMs) {
      throw new AppError(
        409,
        'REVIEW_EDIT_WINDOW_EXPIRED',
        `Reviews can only be edited within ${this.config.REVIEW_EDIT_WINDOW_HOURS} hours of submission.`,
      )
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.customerReview.update({
        where: { id: reviewId },
        data: {
          rating: input.rating ?? existing.rating,
          title: input.title !== undefined ? input.title : existing.title,
          comment: input.comment ?? existing.comment,
          editedAt: new Date(),
        },
        include: {
          booking: { select: { bookingReference: true } },
          listing: { select: { id: true, title: true, city: true, ownerId: true } },
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          ownerResponse: true,
        },
      })
      await this.recalculateListingRating(existing.listingId, tx)
      return next
    })

    return { review: this.serializeReview(updated, { audience: 'PUBLIC' }) }
  }

  async listReviews(query: ListReviewsQuery, viewerUserId?: string) {
    if (query.mine && !viewerUserId) {
      throw new AppError(401, 'UNAUTHORIZED', 'Sign in to view your review history.')
    }

    const where: Prisma.CustomerReviewWhereInput = query.mine
      ? { customerId: viewerUserId }
      : {
          status: ReviewStatus.PUBLISHED,
          ...(query.listingId ? { listingId: query.listingId } : {}),
        }

    const skip = (query.page - 1) * query.limit
    const [reviews, total, ratingBuckets] = await Promise.all([
      this.prisma.customerReview.findMany({
        where,
        include: {
          booking: { select: { bookingReference: true } },
          listing: { select: { id: true, title: true, city: true, ownerId: true } },
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          ownerResponse: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.customerReview.count({ where }),
      query.listingId
        ? this.prisma.customerReview.groupBy({
            by: ['rating'],
            where: { listingId: query.listingId, status: ReviewStatus.PUBLISHED },
            _count: { id: true },
          })
        : Promise.resolve([]),
    ])

    let ratingSummary: {
      reviewCount: number
      averageRating: number | null
      distribution: Record<1 | 2 | 3 | 4 | 5, number>
    } | null = null

    if (query.listingId) {
      const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
      let sum = 0
      let cnt = 0
      for (const row of ratingBuckets) {
        if (row.rating >= 1 && row.rating <= 5) {
          dist[row.rating as 1 | 2 | 3 | 4 | 5] = row._count.id
          sum += row.rating * row._count.id
          cnt += row._count.id
        }
      }
      ratingSummary = {
        reviewCount: cnt,
        averageRating: cnt > 0 ? Number((sum / cnt).toFixed(2)) : null,
        distribution: dist,
      }
    }

    return {
      reviews: reviews.map((r) => this.serializeReview(r, { audience: 'PUBLIC' })),
      ratingSummary,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async listOwnerReviews(ownerId: string, query: { page: number; limit: number }) {
    const where: Prisma.CustomerReviewWhereInput = {
      listing: { ownerId },
      status: { in: [ReviewStatus.PUBLISHED, ReviewStatus.PENDING_MODERATION] },
    }
    const skip = (query.page - 1) * query.limit
    const [reviews, total] = await Promise.all([
      this.prisma.customerReview.findMany({
        where,
        include: {
          booking: { select: { bookingReference: true } },
          listing: { select: { id: true, title: true, city: true, ownerId: true } },
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          ownerResponse: true,
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.customerReview.count({ where }),
    ])

    return {
      reviews: reviews.map((r) => this.serializeReview(r, { audience: 'OWNER' })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async respondToReview(ownerId: string, reviewId: string, body: string) {
    this.assertUuid(reviewId, 'Review')
    const review = await this.prisma.customerReview.findUnique({
      where: { id: reviewId },
      include: {
        listing: { select: { ownerId: true, title: true } },
        ownerResponse: true,
      },
    })

    if (!review) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.')
    }
    if (review.listing.ownerId !== ownerId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the owner of this parking listing can respond to this review.',
      )
    }
    if (review.status !== ReviewStatus.PUBLISHED) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', 'Cannot respond to an unpublished review.')
    }
    if (review.ownerResponse) {
      throw new AppError(
        409,
        'DUPLICATE_REVIEW_RESPONSE',
        'You have already posted a response to this review.',
      )
    }

    const response = await this.prisma.ownerReviewResponse.create({
      data: {
        reviewId: review.id,
        ownerId,
        body: body.trim(),
        status: ReviewStatus.PUBLISHED,
      },
    })

    return {
      ownerResponse: {
        id: response.id,
        reviewId: response.reviewId,
        body: response.body,
        status: response.status,
        createdAt: response.createdAt.toISOString(),
      },
    }
  }

  // ==========================================================================
  // ADMIN REVIEW MODERATION
  // ==========================================================================

  async listAdminReviews(query: AdminReviewsQuery) {
    const where: Prisma.CustomerReviewWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.listingId ? { listingId: query.listingId } : {}),
      ...(query.reportedOnly ? { reports: { some: {} } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { comment: { contains: query.search, mode: 'insensitive' } },
              { listing: { title: { contains: query.search, mode: 'insensitive' } } },
              { customer: { email: { contains: query.search, mode: 'insensitive' } } },
              { booking: { bookingReference: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [reviews, total, pendingCount, publishedCount, hiddenCount, reportedCount] =
      await Promise.all([
        this.prisma.customerReview.findMany({
          where,
          include: {
            booking: { select: { bookingReference: true } },
            listing: { select: { id: true, title: true, city: true, ownerId: true } },
            customer: {
              select: {
                id: true,
                email: true,
                customerProfile: { select: { displayName: true } },
              },
            },
            ownerResponse: true,
            _count: { select: { reports: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
        }),
        this.prisma.customerReview.count({ where }),
        this.prisma.customerReview.count({ where: { status: ReviewStatus.PENDING_MODERATION } }),
        this.prisma.customerReview.count({ where: { status: ReviewStatus.PUBLISHED } }),
        this.prisma.customerReview.count({
          where: { status: { in: [ReviewStatus.HIDDEN, ReviewStatus.REJECTED] } },
        }),
        this.prisma.customerReview.count({ where: { reports: { some: {} } } }),
      ])

    return {
      reviews: reviews.map((r) => this.serializeReview(r, { audience: 'ADMIN' })),
      summary: {
        pendingModeration: pendingCount,
        published: publishedCount,
        hiddenOrRejected: hiddenCount,
        reported: reportedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async moderateReview(adminUserId: string, reviewId: string, input: AdminModerateReviewInput) {
    this.assertUuid(reviewId, 'Review')
    const existing = await this.prisma.customerReview.findUnique({
      where: { id: reviewId },
      include: {
        customer: { select: { id: true, email: true } },
        listing: { select: { id: true, ownerId: true, title: true } },
        ownerResponse: true,
      },
    })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Review not found.')
    }

    const now = new Date()

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.targetPart === 'OWNER_RESPONSE') {
        if (!existing.ownerResponse) {
          throw new AppError(404, 'NOT_FOUND', 'Owner response not found on this review.')
        }
        const prevStatus = existing.ownerResponse.status
        await tx.ownerReviewResponse.update({
          where: { id: existing.ownerResponse.id },
          data: {
            status: input.status,
            moderationReason: input.reason,
            moderatedByUserId: adminUserId,
            moderatedAt: now,
          },
        })
        await tx.reviewModerationAction.create({
          data: {
            reviewId: existing.id,
            targetPart: 'OWNER_RESPONSE',
            actorUserId: adminUserId,
            previousStatus: prevStatus,
            newStatus: input.status,
            reason: input.reason,
          },
        })
        await this.audit.record(
          {
            actorUserId: adminUserId,
            action: 'REVIEW_RESPONSE_MODERATED',
            entityType: 'OWNER_REVIEW_RESPONSE',
            entityId: existing.ownerResponse.id,
            correlationId: existing.id,
            reason: input.reason,
            before: { status: prevStatus },
            after: { status: input.status },
          },
          tx,
        )
      } else {
        const prevStatus = existing.status
        await tx.customerReview.update({
          where: { id: existing.id },
          data: {
            status: input.status,
            moderationReason: input.reason,
            moderatedByUserId: adminUserId,
            moderatedAt: now,
          },
        })
        await tx.reviewModerationAction.create({
          data: {
            reviewId: existing.id,
            targetPart: 'REVIEW',
            actorUserId: adminUserId,
            previousStatus: prevStatus,
            newStatus: input.status,
            reason: input.reason,
          },
        })
        await this.recalculateListingRating(existing.listingId, tx)
        await this.audit.record(
          {
            actorUserId: adminUserId,
            action: 'REVIEW_MODERATED',
            entityType: 'CUSTOMER_REVIEW',
            entityId: existing.id,
            reason: input.reason,
            before: { status: prevStatus },
            after: { status: input.status },
          },
          tx,
        )
      }

      return tx.customerReview.findUniqueOrThrow({
        where: { id: existing.id },
        include: {
          booking: { select: { bookingReference: true } },
          listing: { select: { id: true, title: true, city: true, ownerId: true } },
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          ownerResponse: true,
          _count: { select: { reports: true } },
        },
      })
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: existing.customer.email,
      eventType: 'CUSTOMER_REVIEW_MODERATED',
      details: {
        subject: `Update on Your Parqorbit Review for ${existing.listing.title}`,
        heading: 'Review moderation status updated',
        summary: `Your review for ${existing.listing.title} status is now ${input.status}.`,
        reference: existing.id,
        status: input.status,
        reason: input.reason,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'review.moderation.updated',
      userIds: [existing.customerId, existing.listing.ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'CUSTOMER_REVIEW',
        entityId: existing.id,
        status: input.status,
        occurredAt: now.toISOString(),
      },
    })

    return { review: this.serializeReview(updated, { audience: 'ADMIN' }) }
  }

  // ==========================================================================
  // MARKETPLACE REPORTING & ABUSE MANAGEMENT
  // ==========================================================================

  async submitReport(reporterUserId: string, input: CreateReportInput) {
    this.assertUuid(input.targetId, 'Report target')

    // Deduplicate open reports by same reporter on same target within 24h
    const recentCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const duplicate = await this.prisma.marketplaceReport.findFirst({
      where: {
        reporterUserId,
        targetType: input.targetType,
        targetId: input.targetId,
        status: { in: [ReportStatus.NEW, ReportStatus.UNDER_REVIEW, ReportStatus.ESCALATED] },
        createdAt: { gte: recentCutoff },
      },
    })
    if (duplicate) {
      throw new AppError(
        409,
        'DUPLICATE_REPORT',
        'You already have an active report submitted for this item.',
      )
    }

    let listingId: string | null = null
    let bookingId: string | null = null
    let reviewId: string | null = null
    let reportedUserId: string | null = null

    if (input.targetType === ReportTargetType.LISTING) {
      const listing = await this.prisma.parkingListing.findUnique({
        where: { id: input.targetId },
        select: { id: true, ownerId: true },
      })
      if (!listing) throw new AppError(404, 'NOT_FOUND', 'Reported parking listing not found.')
      listingId = listing.id
      reportedUserId = listing.ownerId
    } else if (input.targetType === ReportTargetType.REVIEW) {
      const review = await this.prisma.customerReview.findUnique({
        where: { id: input.targetId },
        select: { id: true, listingId: true, customerId: true },
      })
      if (!review) throw new AppError(404, 'NOT_FOUND', 'Reported review not found.')
      reviewId = review.id
      listingId = review.listingId
      reportedUserId = review.customerId
    } else if (input.targetType === ReportTargetType.BOOKING) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: input.targetId },
        select: { id: true, listingId: true, customerId: true, listing: { select: { ownerId: true } } },
      })
      if (!booking) throw new AppError(404, 'NOT_FOUND', 'Reported booking not found.')
      bookingId = booking.id
      listingId = booking.listingId
      reportedUserId =
        booking.customerId === reporterUserId ? booking.listing.ownerId : booking.customerId
    } else {
      const user = await this.prisma.user.findUnique({
        where: { id: input.targetId },
        select: { id: true },
      })
      if (!user) throw new AppError(404, 'NOT_FOUND', 'Reported account not found.')
      reportedUserId = user.id
    }

    const report = await this.prisma.marketplaceReport.create({
      data: {
        reporterUserId,
        targetType: input.targetType,
        targetId: input.targetId,
        listingId,
        bookingId,
        reviewId,
        reportedUserId,
        category: input.category,
        description: input.description?.trim() || null,
        status: ReportStatus.NEW,
      },
    })

    // Evaluate rules-based risk signal on repeated reports (advisory flag only, NEVER auto-bans!)
    if (reportedUserId) {
      await this.riskService.evaluateUserOperationalSignals(reportedUserId)
    } else if (listingId) {
      const count = await this.prisma.marketplaceReport.count({
        where: {
          listingId,
          createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        },
      })
      if (count >= this.config.RISK_REPORT_THRESHOLD) {
        await this.riskService.raiseFlagIfThresholdMet({
          entityType: 'LISTING',
          entityId: listingId,
          listingId,
          signalType: RiskSignalType.MULTIPLE_REPORTS,
          severity: RiskSeverity.HIGH,
          score: Math.min(95, 50 + count * 10),
          summary: `Listing received ${count} reports within 30 days.`,
          details: { count, threshold: this.config.RISK_REPORT_THRESHOLD },
        })
      }
    }

    if (this.config.ADMIN_ALERT_EMAIL) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: this.config.ADMIN_ALERT_EMAIL,
        eventType: 'ADMIN_NEW_REPORT',
        details: {
          subject: `New Marketplace Report (${input.targetType} / ${input.category})`,
          heading: 'New abuse or accuracy report submitted',
          summary: `A user reported a ${input.targetType.toLowerCase()} under category ${input.category}. Review in the Admin Reports queue.`,
          reference: report.id,
          status: report.status,
        },
      })
    }

    this.realtimeService.emitTrustOpsEvent({
      event: 'report.created',
      notifyAdmins: true,
      payload: {
        entityType: 'MARKETPLACE_REPORT',
        entityId: report.id,
        status: report.status,
        occurredAt: report.createdAt.toISOString(),
      },
    })

    return {
      report: {
        id: report.id,
        targetType: report.targetType,
        targetId: report.targetId,
        category: report.category,
        status: report.status,
        createdAt: report.createdAt.toISOString(),
      },
    }
  }

  async listAdminReports(query: AdminReportsQuery) {
    const where: Prisma.MarketplaceReportWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.search
        ? {
            OR: [
              { description: { contains: query.search, mode: 'insensitive' } },
              { reporter: { email: { contains: query.search, mode: 'insensitive' } } },
              { reportedUser: { email: { contains: query.search, mode: 'insensitive' } } },
              { listing: { title: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [reports, total, newCount, underReviewCount, escalatedCount, resolvedCount] =
      await Promise.all([
        this.prisma.marketplaceReport.findMany({
          where,
          include: {
            reporter: { select: { id: true, email: true } },
            reportedUser: { select: { id: true, email: true, accountStatus: true } },
            listing: { select: { id: true, title: true, status: true } },
            booking: { select: { id: true, bookingReference: true } },
            review: { select: { id: true, rating: true, status: true, comment: true } },
            assignedAdmin: { select: { id: true, email: true } },
            resolvedBy: { select: { id: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
        }),
        this.prisma.marketplaceReport.count({ where }),
        this.prisma.marketplaceReport.count({ where: { status: ReportStatus.NEW } }),
        this.prisma.marketplaceReport.count({ where: { status: ReportStatus.UNDER_REVIEW } }),
        this.prisma.marketplaceReport.count({ where: { status: ReportStatus.ESCALATED } }),
        this.prisma.marketplaceReport.count({
          where: { status: { in: [ReportStatus.RESOLVED, ReportStatus.DISMISSED] } },
        }),
      ])

    return {
      reports: reports.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        targetId: r.targetId,
        category: r.category,
        description: r.description,
        status: r.status,
        reporterEmail: r.reporter.email,
        reportedUserId: r.reportedUserId,
        reportedUserEmail: r.reportedUser?.email ?? null,
        reportedUserStatus: r.reportedUser?.accountStatus ?? null,
        listingId: r.listingId,
        listingTitle: r.listing?.title ?? null,
        bookingReference: r.booking?.bookingReference ?? null,
        reviewId: r.reviewId,
        reviewSnippet: r.review?.comment?.slice(0, 140) ?? null,
        assignedAdminEmail: r.assignedAdmin?.email ?? null,
        resolutionNote: r.resolutionNote,
        resolvedByEmail: r.resolvedBy?.email ?? null,
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      summary: {
        new: newCount,
        underReview: underReviewCount,
        escalated: escalatedCount,
        resolvedOrDismissed: resolvedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getAdminReportById(reportId: string) {
    this.assertUuid(reportId, 'Report')
    const r = await this.prisma.marketplaceReport.findUnique({
      where: { id: reportId },
      include: {
        reporter: { select: { id: true, email: true } },
        reportedUser: { select: { id: true, email: true, accountStatus: true } },
        listing: { select: { id: true, title: true, status: true, city: true } },
        booking: { select: { id: true, bookingReference: true, status: true } },
        review: { select: { id: true, rating: true, title: true, comment: true, status: true } },
        assignedAdmin: { select: { id: true, email: true } },
        resolvedBy: { select: { id: true, email: true } },
      },
    })
    if (!r) {
      throw new AppError(404, 'NOT_FOUND', 'Report not found.')
    }
    return { report: r }
  }

  async resolveAdminReport(
    adminUserId: string,
    reportId: string,
    input: AdminResolveReportInput,
  ) {
    this.assertUuid(reportId, 'Report')
    const existing = await this.prisma.marketplaceReport.findUnique({ where: { id: reportId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Report not found.')
    }

    const isTerminal =
      input.status === ReportStatus.RESOLVED || input.status === ReportStatus.DISMISSED
    const now = new Date()

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.marketplaceReport.update({
        where: { id: reportId },
        data: {
          status: input.status,
          assignedAdminId:
            input.assignedAdminId !== undefined
              ? input.assignedAdminId
              : (existing.assignedAdminId ?? adminUserId),
          resolutionNote: input.resolutionNote,
          ...(isTerminal ? { resolvedByUserId: adminUserId, resolvedAt: now } : {}),
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: isTerminal ? 'REPORT_RESOLVED' : 'REPORT_UPDATED',
          entityType: 'MARKETPLACE_REPORT',
          entityId: reportId,
          reason: input.resolutionNote,
          before: { status: existing.status },
          after: { status: next.status, targetType: existing.targetType, targetId: existing.targetId },
        },
        tx,
      )

      return next
    })

    return {
      report: {
        id: updated.id,
        status: updated.status,
        resolutionNote: updated.resolutionNote,
        resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      },
    }
  }
}
