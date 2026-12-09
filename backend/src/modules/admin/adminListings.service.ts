import {
  AccountStatus,
  BookingStatus,
  ListingStatus,
  OwnerVerificationStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import {
  LISTING_FULL_INCLUDE,
  adminListQuerySchema,
  isUuid,
  serializeOwnerOrAdminListing,
} from '../parking/parking.validators.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

type AdminListQuery = z.infer<typeof adminListQuerySchema>

export class AdminListingsService {
  private readonly prisma: PrismaClient
  private readonly config?: AppEnv
  private readonly audit?: AdminAuditService
  private readonly emailService?: EmailService
  private readonly realtimeService?: RealtimeService

  constructor(
    prisma: PrismaClient,
    deps?: {
      config?: AppEnv
      audit?: AdminAuditService
      emailService?: EmailService
      realtimeService?: RealtimeService
    },
  ) {
    this.prisma = prisma
    this.config = deps?.config
    this.audit = deps?.audit
    this.emailService = deps?.emailService
    this.realtimeService = deps?.realtimeService
  }

  private assertValidListingId(id: string): void {
    if (!isUuid(id)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }
  }

  async listListings(query: AdminListQuery) {
    const where: Prisma.ParkingListingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.city ? { city: { equals: query.city, mode: 'insensitive' } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { addressLine1: { contains: query.search, mode: 'insensitive' } },
              { city: { contains: query.search, mode: 'insensitive' } },
              { owner: { email: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit

    const statuses = Object.values(ListingStatus)
    const [items, total, ...statusCounts] = await Promise.all([
      this.prisma.parkingListing.findMany({
        where,
        include: LISTING_FULL_INCLUDE,
        orderBy: [{ submittedAt: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.parkingListing.count({ where }),
      ...statuses.map((status) => this.prisma.parkingListing.count({ where: { status } })),
    ])

    const counts: Record<ListingStatus, number> = {
      DRAFT: 0,
      PENDING_REVIEW: 0,
      APPROVED: 0,
      REJECTED: 0,
      SUSPENDED: 0,
    }
    statuses.forEach((status, idx) => {
      counts[status] = statusCounts[idx] ?? 0
    })

    return {
      listings: items.map((item) =>
        serializeOwnerOrAdminListing(item, { includeOwnerAccount: true }),
      ),
      summary: {
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        byStatus: counts,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getListingDetail(listingId: string) {
    this.assertValidListingId(listingId)

    const [listing, activeFutureBookingsCount] = await Promise.all([
      this.prisma.parkingListing.findUnique({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      }),
      this.prisma.booking.count({
        where: {
          listingId,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
          endTime: { gt: new Date() },
        },
      }),
    ])

    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    return {
      ...serializeOwnerOrAdminListing(listing, { includeOwnerAccount: true }),
      activeFutureBookingsCount,
      reviewCount: listing.reviewCount,
      averageRating: listing.averageRating ? Number(listing.averageRating) : null,
    }
  }

  private async notifyModerationDecision(params: {
    listingId: string
    listingTitle: string
    ownerId: string
    ownerEmail: string
    status: ListingStatus
    reason?: string
  }) {
    await this.emailService?.sendTrustOpsNotificationSafe({
      to: params.ownerEmail,
      eventType: 'LISTING_MODERATION_DECISION',
      details: {
        subject: `Listing "${params.listingTitle}" Status: ${params.status}`,
        heading: `Parking listing moderation updated (${params.status})`,
        summary: `Administrator review updated "${params.listingTitle}" to ${params.status}.`,
        reference: params.listingId,
        status: params.status,
        reason: params.reason,
      },
    })

    this.realtimeService?.emitTrustOpsEvent({
      event: 'listing.moderation.updated',
      userIds: [params.ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'PARKING_LISTING',
        entityId: params.listingId,
        status: params.status,
        occurredAt: new Date().toISOString(),
      },
    })
  }

  async approveListing(adminUserId: string, listingId: string, note?: string) {
    this.assertValidListingId(listingId)

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parkingListing.findUnique({
        where: { id: listingId },
        include: {
          owner: {
            select: {
              id: true,
              email: true,
              accountStatus: true,
              ownerProfile: { select: { ownerVerificationStatus: true } },
            },
          },
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (existing.owner.accountStatus !== AccountStatus.ACTIVE) {
        throw new AppError(
          409,
          'ACCOUNT_SUSPENDED',
          'Cannot approve or publish a listing while the owner account is suspended.',
        )
      }

      if (
        this.config?.REQUIRE_VERIFIED_OWNER_FOR_LISTING_APPROVAL &&
        existing.owner.ownerProfile?.ownerVerificationStatus !== OwnerVerificationStatus.APPROVED
      ) {
        throw new AppError(
          409,
          'OWNER_VERIFICATION_REQUIRED',
          'Owner profile must be verified (APPROVED) before their parking listing can be approved.',
        )
      }

      if (existing.status === ListingStatus.DRAFT) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          'Draft listings must be submitted by the owner before approval.',
        )
      }

      if (existing.status === ListingStatus.APPROVED) {
        throw new AppError(409, 'ALREADY_APPROVED', 'Parking listing is already approved.')
      }

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          status: ListingStatus.APPROVED,
          acceptingBookings: true,
          publishedAt: new Date(),
          rejectionReason: null,
        },
      })

      await tx.listingApprovalHistory.create({
        data: {
          listingId,
          actorUserId: adminUserId,
          previousStatus: existing.status,
          newStatus: ListingStatus.APPROVED,
          reason: note?.trim() || 'Approved by administrator.',
        },
      })

      await this.audit?.record(
        {
          actorUserId: adminUserId,
          action: existing.status === ListingStatus.SUSPENDED ? 'LISTING_REINSTATED' : 'LISTING_APPROVED',
          entityType: 'PARKING_LISTING',
          entityId: listingId,
          reason: note?.trim() || 'Approved by administrator.',
          before: { status: existing.status },
          after: { status: ListingStatus.APPROVED },
        },
        tx,
      )

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    await this.notifyModerationDecision({
      listingId: updated.id,
      listingTitle: updated.title,
      ownerId: updated.ownerId,
      ownerEmail: updated.owner.email,
      status: ListingStatus.APPROVED,
      reason: note,
    })

    return serializeOwnerOrAdminListing(updated, { includeOwnerAccount: true })
  }

  async rejectListing(adminUserId: string, listingId: string, reason: string) {
    this.assertValidListingId(listingId)

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parkingListing.findUnique({
        where: { id: listingId },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (existing.status === ListingStatus.DRAFT) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          'Draft listings cannot be rejected prior to submission.',
        )
      }

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          status: ListingStatus.REJECTED,
          rejectionReason: reason,
        },
      })

      await tx.listingApprovalHistory.create({
        data: {
          listingId,
          actorUserId: adminUserId,
          previousStatus: existing.status,
          newStatus: ListingStatus.REJECTED,
          reason,
        },
      })

      await this.audit?.record(
        {
          actorUserId: adminUserId,
          action: 'LISTING_REJECTED',
          entityType: 'PARKING_LISTING',
          entityId: listingId,
          reason,
          before: { status: existing.status },
          after: { status: ListingStatus.REJECTED },
        },
        tx,
      )

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    await this.notifyModerationDecision({
      listingId: updated.id,
      listingTitle: updated.title,
      ownerId: updated.ownerId,
      ownerEmail: updated.owner.email,
      status: ListingStatus.REJECTED,
      reason,
    })

    return serializeOwnerOrAdminListing(updated, { includeOwnerAccount: true })
  }

  async requestCorrections(adminUserId: string, listingId: string, reason: string) {
    return this.rejectListing(adminUserId, listingId, `Corrections requested: ${reason}`)
  }

  async suspendListing(adminUserId: string, listingId: string, reason: string) {
    this.assertValidListingId(listingId)

    const activeFutureBookingsCount = await this.prisma.booking.count({
      where: {
        listingId,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
        endTime: { gt: new Date() },
      },
    })

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parkingListing.findUnique({
        where: { id: listingId },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (existing.status === ListingStatus.SUSPENDED) {
        throw new AppError(409, 'ALREADY_SUSPENDED', 'Parking listing is already suspended.')
      }

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          status: ListingStatus.SUSPENDED,
          acceptingBookings: false,
          rejectionReason: reason,
        },
      })

      await tx.listingApprovalHistory.create({
        data: {
          listingId,
          actorUserId: adminUserId,
          previousStatus: existing.status,
          newStatus: ListingStatus.SUSPENDED,
          reason,
        },
      })

      await this.audit?.record(
        {
          actorUserId: adminUserId,
          action: 'LISTING_SUSPENDED',
          entityType: 'PARKING_LISTING',
          entityId: listingId,
          reason,
          before: { status: existing.status },
          after: { status: ListingStatus.SUSPENDED, activeFutureBookingsCount },
        },
        tx,
      )

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    await this.notifyModerationDecision({
      listingId: updated.id,
      listingTitle: updated.title,
      ownerId: updated.ownerId,
      ownerEmail: updated.owner.email,
      status: ListingStatus.SUSPENDED,
      reason,
    })

    return {
      ...serializeOwnerOrAdminListing(updated, { includeOwnerAccount: true }),
      activeFutureBookingsCount,
      operationalNotice:
        activeFutureBookingsCount > 0
          ? `${activeFutureBookingsCount} confirmed/active booking(s) were preserved and NOT silently cancelled. Review them in Admin Bookings.`
          : null,
    }
  }

  async reinstateListing(adminUserId: string, listingId: string, reason: string) {
    this.assertValidListingId(listingId)
    const existing = await this.prisma.parkingListing.findUnique({ where: { id: listingId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }
    if (existing.status !== ListingStatus.SUSPENDED) {
      throw new AppError(
        409,
        'INVALID_STATUS_TRANSITION',
        'Only suspended listings can be reinstated.',
      )
    }
    return this.approveListing(adminUserId, listingId, `Reinstated: ${reason}`)
  }
}
