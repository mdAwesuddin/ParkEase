import { ListingStatus, type Prisma, type PrismaClient } from '@prisma/client'
import type { z } from 'zod'
import { AppError } from '../../utils/AppError.js'
import {
  LISTING_FULL_INCLUDE,
  adminListQuerySchema,
  isUuid,
  serializeOwnerOrAdminListing,
} from '../parking/parking.validators.js'

type AdminListQuery = z.infer<typeof adminListQuerySchema>

export class AdminListingsService {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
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

    const listing = await this.prisma.parkingListing.findUnique({
      where: { id: listingId },
      include: LISTING_FULL_INCLUDE,
    })

    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    return serializeOwnerOrAdminListing(listing, { includeOwnerAccount: true })
  }

  async approveListing(adminUserId: string, listingId: string, note?: string) {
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
          'Draft listings must be submitted by the owner before approval.',
        )
      }

      if (existing.status === ListingStatus.APPROVED) {
        throw new AppError(
          409,
          'ALREADY_APPROVED',
          'Parking listing is already approved.',
        )
      }

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          status: ListingStatus.APPROVED,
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

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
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

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    return serializeOwnerOrAdminListing(updated, { includeOwnerAccount: true })
  }

  async suspendListing(adminUserId: string, listingId: string, reason: string) {
    this.assertValidListingId(listingId)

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

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    return serializeOwnerOrAdminListing(updated, { includeOwnerAccount: true })
  }
}
