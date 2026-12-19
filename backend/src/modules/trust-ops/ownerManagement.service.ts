import {
  AccountActionType,
  AccountStatus,
  BookingStatus,
  DocumentCategory,
  DocumentReviewStatus,
  ListingStatus,
  OwnerVerificationStatus,
  Role,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import {
  sanitizeDocumentFileName,
  type PrivateDocumentStorageProvider,
} from '../media/privateDocument.storage.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from './audit.service.js'
import {
  adminCustomersQuerySchema,
  adminOwnersQuerySchema,
  adminVerificationQueueQuerySchema,
  formatDocumentSummary,
  formatPaiseInr,
  isUuid,
  ownerProfileExtendedUpdateSchema,
  parseRequiredDocCategories,
} from './trustOps.validators.js'

type AdminOwnersQuery = z.infer<typeof adminOwnersQuerySchema>
type AdminVerificationQueueQuery = z.infer<typeof adminVerificationQueueQuerySchema>
type AdminCustomersQuery = z.infer<typeof adminCustomersQuerySchema>
type OwnerProfileUpdateInput = z.infer<typeof ownerProfileExtendedUpdateSchema>

export class OwnerAndCustomerManagementService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly privateStorage: PrivateDocumentStorageProvider
  private readonly audit: AdminAuditService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    privateStorage: PrivateDocumentStorageProvider
    audit: AdminAuditService
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.privateStorage = deps.privateStorage
    this.audit = deps.audit
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  private getRequiredDocumentCategories(): DocumentCategory[] {
    return parseRequiredDocCategories(this.config.OWNER_REQUIRED_DOC_CATEGORIES)
  }

  private assertUuid(id: string, label: string): void {
    if (!isUuid(id)) {
      throw new AppError(404, 'NOT_FOUND', `${label} not found.`)
    }
  }

  // ==========================================================================
  // OWNER SELF-SERVICE: PROFILE, VERIFICATION RESUBMISSION & PRIVATE DOCUMENTS
  // ==========================================================================

  async getOwnerProfileSelf(userId: string) {
    const [profile, user, documents, reviews] = await Promise.all([
      this.prisma.ownerProfile.findUnique({ where: { userId } }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { accountStatus: true, suspendedAt: true, suspensionReason: true },
      }),
      this.prisma.ownerVerificationDocument.findMany({
        where: { ownerId: userId },
        include: { reviewedBy: { select: { id: true, email: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ownerVerificationReview.findMany({
        where: { ownerId: userId },
        include: { actor: { select: { id: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ])

    if (!profile) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    return {
      ownerProfile: {
        id: profile.id,
        userId: profile.userId,
        displayName: profile.displayName,
        phone: profile.phone,
        businessName: profile.businessName,
        businessType: profile.businessType,
        businessEmail: profile.businessEmail,
        businessPhone: profile.businessPhone,
        addressLine1: profile.addressLine1,
        addressLine2: profile.addressLine2,
        city: profile.city,
        state: profile.state,
        country: profile.country,
        postalCode: profile.postalCode,
        businessRegistrationNumber: profile.businessRegistrationNumber,
        ownerVerificationStatus: profile.ownerVerificationStatus,
        submittedAt: profile.submittedAt?.toISOString() ?? null,
        reviewedAt: profile.reviewedAt?.toISOString() ?? null,
        rejectionReason: profile.rejectionReason,
        informationRequestMessage: profile.informationRequestMessage,
        accountStatus: user?.accountStatus ?? AccountStatus.ACTIVE,
        suspensionReason: user?.suspensionReason ?? null,
        requiredDocumentCategories: this.getRequiredDocumentCategories(),
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      },
      documents: documents.map(formatDocumentSummary),
      reviewHistory: reviews.map((r) => ({
        id: r.id,
        action: r.action,
        previousStatus: r.previousStatus,
        newStatus: r.newStatus,
        reason: r.reason,
        actorEmail: r.actor?.email ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }

  async updateOwnerProfileSelf(userId: string, input: OwnerProfileUpdateInput) {
    const existing = await this.prisma.ownerProfile.findUnique({
      where: { userId },
      include: { user: { select: { email: true, accountStatus: true } } },
    })

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    const nextDisplayName = input.displayName ?? existing.displayName
    const nextBusinessName = input.businessName ?? existing.businessName
    const cleanBusinessEmail =
      input.businessEmail === '' ? null : (input.businessEmail ?? existing.businessEmail)

    let nextStatus = existing.ownerVerificationStatus
    let submittedAt = existing.submittedAt

    if (input.submitForReview) {
      const submittableStatuses: OwnerVerificationStatus[] = [
        OwnerVerificationStatus.INCOMPLETE,
        OwnerVerificationStatus.REJECTED,
        OwnerVerificationStatus.INFORMATION_REQUESTED,
      ]
      if (!submittableStatuses.includes(existing.ownerVerificationStatus)) {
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

      const requiredCategories = this.getRequiredDocumentCategories()
      if (requiredCategories.length > 0) {
        const activeDocs = await this.prisma.ownerVerificationDocument.findMany({
          where: {
            ownerId: userId,
            isActive: true,
            reviewStatus: { notIn: [DocumentReviewStatus.REJECTED] },
          },
          select: { category: true },
        })
        const submittedSet = new Set(activeDocs.map((d) => d.category))
        const missing = requiredCategories.filter((cat) => !submittedSet.has(cat))
        if (missing.length > 0) {
          throw new AppError(
            400,
            'OWNER_DOCUMENTS_REQUIRED',
            `Missing required verification documents: ${missing.join(', ')}.`,
            { missingCategories: missing },
          )
        }
      }

      nextStatus = OwnerVerificationStatus.PENDING_REVIEW
      submittedAt = new Date()
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerProfile.update({
        where: { userId },
        data: {
          displayName: nextDisplayName,
          phone: input.phone !== undefined ? input.phone : existing.phone,
          businessName: nextBusinessName,
          businessType: input.businessType !== undefined ? input.businessType : existing.businessType,
          businessEmail: cleanBusinessEmail,
          businessPhone: input.businessPhone !== undefined ? input.businessPhone : existing.businessPhone,
          addressLine1: input.addressLine1 !== undefined ? input.addressLine1 : existing.addressLine1,
          addressLine2: input.addressLine2 !== undefined ? input.addressLine2 : existing.addressLine2,
          city: input.city !== undefined ? input.city : existing.city,
          state: input.state !== undefined ? input.state : existing.state,
          country: input.country !== undefined ? input.country : existing.country,
          postalCode: input.postalCode !== undefined ? input.postalCode : existing.postalCode,
          businessRegistrationNumber:
            input.businessRegistrationNumber !== undefined
              ? input.businessRegistrationNumber
              : existing.businessRegistrationNumber,
          ownerVerificationStatus: nextStatus,
          submittedAt,
          ...(input.submitForReview
            ? {
                rejectionReason: null,
                informationRequestMessage: null,
              }
            : {}),
        },
      })

      if (input.submitForReview) {
        const latestSub = await tx.ownerVerificationSubmission.findFirst({
          where: { ownerId: userId },
          orderBy: { version: 'desc' },
          select: { version: true },
        })

        await tx.ownerVerificationSubmission.create({
          data: {
            ownerId: userId,
            version: (latestSub?.version ?? 0) + 1,
            status: OwnerVerificationStatus.PENDING_REVIEW,
            profileSnapshot: {
              displayName: next.displayName,
              phone: next.phone,
              businessName: next.businessName,
              businessType: next.businessType,
              businessEmail: next.businessEmail,
              businessPhone: next.businessPhone,
              addressLine1: next.addressLine1,
              city: next.city,
              state: next.state,
              country: next.country,
              postalCode: next.postalCode,
              businessRegistrationNumber: next.businessRegistrationNumber,
            },
          },
        })

        await tx.ownerVerificationReview.create({
          data: {
            ownerId: userId,
            actorUserId: userId,
            action:
              existing.ownerVerificationStatus === OwnerVerificationStatus.INCOMPLETE
                ? 'SUBMITTED_FOR_REVIEW'
                : 'RESUBMITTED_FOR_REVIEW',
            previousStatus: existing.ownerVerificationStatus,
            newStatus: OwnerVerificationStatus.PENDING_REVIEW,
            reason: 'Owner submitted profile for verification review.',
          },
        })
      }

      return next
    })

    if (input.submitForReview) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: existing.user.email,
        eventType: 'OWNER_VERIFICATION_SUBMITTED',
        details: {
          subject: 'Owner Verification Submission Received',
          heading: 'We received your owner verification submission',
          summary: `Your profile for ${updated.businessName ?? 'your facility'} is now queued for Parqorbit administrator review.`,
          reference: updated.id,
          status: updated.ownerVerificationStatus,
        },
      })

      if (this.config.ADMIN_ALERT_EMAIL) {
        await this.emailService.sendTrustOpsNotificationSafe({
          to: this.config.ADMIN_ALERT_EMAIL,
          eventType: 'ADMIN_NEW_OWNER_SUBMISSION',
          details: {
            subject: 'New Owner Verification Submission',
            heading: 'Owner verification awaits review',
            summary: `${updated.businessName ?? existing.user.email} submitted their owner profile for verification review.`,
            reference: updated.userId,
            status: updated.ownerVerificationStatus,
          },
        })
      }

      this.realtimeService.emitTrustOpsEvent({
        event: 'owner.verification.submitted',
        userIds: [userId],
        notifyAdmins: true,
        payload: {
          entityType: 'OWNER_PROFILE',
          entityId: userId,
          status: updated.ownerVerificationStatus,
          occurredAt: new Date().toISOString(),
        },
      })
    }

    return {
      ownerProfile: {
        id: updated.id,
        userId: updated.userId,
        displayName: updated.displayName,
        phone: updated.phone,
        businessName: updated.businessName,
        businessType: updated.businessType,
        businessEmail: updated.businessEmail,
        businessPhone: updated.businessPhone,
        addressLine1: updated.addressLine1,
        addressLine2: updated.addressLine2,
        city: updated.city,
        state: updated.state,
        country: updated.country,
        postalCode: updated.postalCode,
        businessRegistrationNumber: updated.businessRegistrationNumber,
        ownerVerificationStatus: updated.ownerVerificationStatus,
        submittedAt: updated.submittedAt?.toISOString() ?? null,
        reviewedAt: updated.reviewedAt?.toISOString() ?? null,
        rejectionReason: updated.rejectionReason,
        informationRequestMessage: updated.informationRequestMessage,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    }
  }

  async uploadOwnerDocument(params: {
    ownerId: string
    category: DocumentCategory
    label?: string
    replacesDocumentId?: string
    file: { buffer: Buffer; originalname: string; mimetype: string }
  }) {
    const stored = await this.privateStorage.savePrivateDocument({
      namespace: 'owner-documents',
      ownerScopeId: params.ownerId,
      buffer: params.file.buffer,
      originalFileName: params.file.originalname,
      claimedMimeType: params.file.mimetype,
      maxBytes: this.config.MAX_PRIVATE_DOCUMENT_BYTES,
    })

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const doc = await tx.ownerVerificationDocument.create({
          data: {
            ownerId: params.ownerId,
            category: params.category,
            label: params.label?.trim() || null,
            originalFileName: sanitizeDocumentFileName(params.file.originalname),
            storageKey: stored.storageKey,
            mimeType: stored.mimeType,
            fileSizeBytes: stored.fileSizeBytes,
            reviewStatus: DocumentReviewStatus.PENDING,
            isActive: true,
          },
          include: { reviewedBy: { select: { id: true, email: true } } },
        })

        if (params.replacesDocumentId) {
          const prev = await tx.ownerVerificationDocument.findFirst({
            where: { id: params.replacesDocumentId, ownerId: params.ownerId },
          })
          if (prev) {
            await tx.ownerVerificationDocument.update({
              where: { id: prev.id },
              data: { isActive: false, replacedByDocumentId: doc.id },
            })
          }
        }

        return doc
      })

      return formatDocumentSummary(created)
    } catch (error) {
      await this.privateStorage.deletePrivateDocument(stored.storageKey)
      throw error
    }
  }

  async listOwnerDocuments(ownerId: string) {
    this.assertUuid(ownerId, 'Owner')
    const docs = await this.prisma.ownerVerificationDocument.findMany({
      where: { ownerId },
      include: { reviewedBy: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    })
    return docs.map(formatDocumentSummary)
  }

  async downloadOwnerDocument(params: {
    documentId: string
    actorUserId: string
    isAdmin: boolean
  }) {
    this.assertUuid(params.documentId, 'Owner document')
    const doc = await this.prisma.ownerVerificationDocument.findUnique({
      where: { id: params.documentId },
    })
    if (!doc) {
      throw new AppError(404, 'NOT_FOUND', 'Owner verification document not found.')
    }
    if (!params.isAdmin && doc.ownerId !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to access this private document.')
    }

    const buffer = await this.privateStorage.readPrivateDocument(doc.storageKey)
    return {
      buffer,
      mimeType: doc.mimeType,
      originalFileName: doc.originalFileName,
      fileSizeBytes: doc.fileSizeBytes,
    }
  }

  // ==========================================================================
  // ADMIN: OWNER MANAGEMENT, VERIFICATION QUEUE, REVIEW & ACCOUNT SUSPENSION
  // ==========================================================================

  async listAdminOwners(query: AdminOwnersQuery) {
    const where: Prisma.UserWhereInput = {
      roles: { some: { role: Role.OWNER } },
      ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
      ...(query.verificationStatus
        ? { ownerProfile: { is: { ownerVerificationStatus: query.verificationStatus } } }
        : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
              ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { ownerProfile: { is: { displayName: { contains: query.search, mode: 'insensitive' } } } },
              { ownerProfile: { is: { businessName: { contains: query.search, mode: 'insensitive' } } } },
              { ownerProfile: { is: { phone: { contains: query.search, mode: 'insensitive' } } } },
              { ownerProfile: { is: { businessPhone: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    }

    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sortBy === 'businessName'
        ? { ownerProfile: { businessName: query.sortOrder } }
        : query.sortBy === 'submittedAt'
          ? { ownerProfile: { submittedAt: query.sortOrder } }
          : query.sortBy === 'lastActiveAt'
            ? { lastActiveAt: query.sortOrder }
            : { createdAt: query.sortOrder }

    const skip = (query.page - 1) * query.limit
    const [owners, total, pendingReviewCount, infoRequestedCount, approvedCount, rejectedCount, suspendedCount] =
      await Promise.all([
        this.prisma.user.findMany({
          where,
          include: {
            ownerProfile: true,
            _count: {
              select: {
                parkingListings: true,
                ownerDocuments: { where: { isActive: true } },
              },
            },
          },
          orderBy,
          skip,
          take: query.limit,
        }),
        this.prisma.user.count({ where }),
        this.prisma.ownerProfile.count({
          where: { ownerVerificationStatus: OwnerVerificationStatus.PENDING_REVIEW },
        }),
        this.prisma.ownerProfile.count({
          where: { ownerVerificationStatus: OwnerVerificationStatus.INFORMATION_REQUESTED },
        }),
        this.prisma.ownerProfile.count({
          where: { ownerVerificationStatus: OwnerVerificationStatus.APPROVED },
        }),
        this.prisma.ownerProfile.count({
          where: { ownerVerificationStatus: OwnerVerificationStatus.REJECTED },
        }),
        this.prisma.user.count({
          where: {
            roles: { some: { role: Role.OWNER } },
            accountStatus: AccountStatus.SUSPENDED,
          },
        }),
      ])

    const ownerIds = owners.map((o) => o.id)
    const bookingCountsMap = new Map<string, number>()
    if (ownerIds.length > 0) {
      const grouped = await this.prisma.parkingListing.findMany({
        where: { ownerId: { in: ownerIds } },
        select: { ownerId: true, _count: { select: { bookings: true } } },
      })
      for (const row of grouped) {
        bookingCountsMap.set(row.ownerId, (bookingCountsMap.get(row.ownerId) ?? 0) + row._count.bookings)
      }
    }

    return {
      owners: owners.map((u) => ({
        ownerId: u.id,
        email: u.email,
        displayName: u.ownerProfile?.displayName ?? null,
        phone: u.ownerProfile?.phone ?? u.ownerProfile?.businessPhone ?? null,
        businessName: u.ownerProfile?.businessName ?? null,
        businessType: u.ownerProfile?.businessType ?? null,
        city: u.ownerProfile?.city ?? null,
        verificationStatus: u.ownerProfile?.ownerVerificationStatus ?? OwnerVerificationStatus.INCOMPLETE,
        accountStatus: u.accountStatus,
        listingsCount: u._count.parkingListings,
        bookingsCount: bookingCountsMap.get(u.id) ?? 0,
        activeDocumentsCount: u._count.ownerDocuments,
        submittedAt: u.ownerProfile?.submittedAt?.toISOString() ?? null,
        lastActiveAt: u.lastActiveAt?.toISOString() ?? u.updatedAt.toISOString(),
        createdAt: u.createdAt.toISOString(),
      })),
      summary: {
        pendingReview: pendingReviewCount,
        informationRequested: infoRequestedCount,
        approved: approvedCount,
        rejected: rejectedCount,
        suspended: suspendedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async listVerificationQueue(query: AdminVerificationQueueQuery) {
    const mapped: AdminOwnersQuery = {
      search: query.search,
      verificationStatus:
        query.status === 'ALL' || query.status === 'SUSPENDED'
          ? undefined
          : (query.status as OwnerVerificationStatus),
      accountStatus: query.status === 'SUSPENDED' ? AccountStatus.SUSPENDED : undefined,
      sortBy: 'submittedAt',
      sortOrder: 'desc',
      page: query.page,
      limit: query.limit,
    }
    return this.listAdminOwners(mapped)
  }

  async getAdminOwnerDetail(ownerId: string) {
    this.assertUuid(ownerId, 'Owner')
    const user = await this.prisma.user.findFirst({
      where: { id: ownerId, roles: { some: { role: Role.OWNER } } },
      include: {
        ownerProfile: {
          include: { reviewedBy: { select: { id: true, email: true } } },
        },
        roles: true,
        ownerDocuments: {
          include: { reviewedBy: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
        },
        ownerVerificationReviews: {
          include: { actor: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        },
        ownerVerificationSubmissions: {
          include: { reviewedBy: { select: { id: true, email: true } } },
          orderBy: { version: 'desc' },
          take: 10,
        },
        accountActionsReceived: {
          include: { actor: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        parkingListings: {
          select: {
            id: true,
            title: true,
            city: true,
            status: true,
            reviewCount: true,
            averageRating: true,
            createdAt: true,
            _count: { select: { bookings: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!user) {
      throw new AppError(404, 'NOT_FOUND', 'Owner account not found.')
    }

    const listingIds = user.parkingListings.map((l) => l.id)
    const [
      totalBookings,
      completedSessions,
      activeFutureConfirmedBookings,
      obligationsAgg,
      earningsAgg,
      settlements,
    ] = await Promise.all([
      listingIds.length > 0
        ? this.prisma.booking.count({ where: { listingId: { in: listingIds } } })
        : Promise.resolve(0),
      listingIds.length > 0
        ? this.prisma.parkingSession.count({
            where: { listingId: { in: listingIds }, status: 'COMPLETED' },
          })
        : Promise.resolve(0),
      listingIds.length > 0
        ? this.prisma.booking.count({
            where: {
              listingId: { in: listingIds },
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
              endTime: { gt: new Date() },
            },
          })
        : Promise.resolve(0),
      this.prisma.paymentObligation.aggregate({
        where: { ownerId },
        _sum: { dueAmountPaise: true, paidAmountPaise: true },
        _count: { id: true },
      }),
      this.prisma.ownerEarningsLedger.aggregate({
        where: { ownerId },
        _sum: { grossAmountPaise: true, netEarningsPaise: true, commissionAmountPaise: true },
        _count: { id: true },
      }),
      this.prisma.ownerSettlement.findMany({
        where: { ownerId },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ])

    const listingsByStatus = {
      approved: user.parkingListings.filter((l) => l.status === ListingStatus.APPROVED).length,
      pending: user.parkingListings.filter((l) => l.status === ListingStatus.PENDING_REVIEW).length,
      rejected: user.parkingListings.filter((l) => l.status === ListingStatus.REJECTED).length,
      suspended: user.parkingListings.filter((l) => l.status === ListingStatus.SUSPENDED).length,
      draft: user.parkingListings.filter((l) => l.status === ListingStatus.DRAFT).length,
    }

    return {
      owner: {
        ownerId: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        roles: user.roles.map((r) => r.role),
        accountStatus: user.accountStatus,
        suspendedAt: user.suspendedAt?.toISOString() ?? null,
        suspensionReason: user.suspensionReason,
        lastActiveAt: user.lastActiveAt?.toISOString() ?? user.updatedAt.toISOString(),
        createdAt: user.createdAt.toISOString(),
        profile: user.ownerProfile
          ? {
              id: user.ownerProfile.id,
              displayName: user.ownerProfile.displayName,
              phone: user.ownerProfile.phone,
              businessName: user.ownerProfile.businessName,
              businessType: user.ownerProfile.businessType,
              businessEmail: user.ownerProfile.businessEmail,
              businessPhone: user.ownerProfile.businessPhone,
              addressLine1: user.ownerProfile.addressLine1,
              addressLine2: user.ownerProfile.addressLine2,
              city: user.ownerProfile.city,
              state: user.ownerProfile.state,
              country: user.ownerProfile.country,
              postalCode: user.ownerProfile.postalCode,
              businessRegistrationNumber: user.ownerProfile.businessRegistrationNumber,
              verificationStatus: user.ownerProfile.ownerVerificationStatus,
              submittedAt: user.ownerProfile.submittedAt?.toISOString() ?? null,
              reviewedAt: user.ownerProfile.reviewedAt?.toISOString() ?? null,
              reviewedByEmail: user.ownerProfile.reviewedBy?.email ?? null,
              rejectionReason: user.ownerProfile.rejectionReason,
              informationRequestMessage: user.ownerProfile.informationRequestMessage,
            }
          : null,
        requiredDocumentCategories: this.getRequiredDocumentCategories(),
        documents: user.ownerDocuments.map(formatDocumentSummary),
        reviewHistory: user.ownerVerificationReviews.map((r) => ({
          id: r.id,
          action: r.action,
          previousStatus: r.previousStatus,
          newStatus: r.newStatus,
          reason: r.reason,
          actorEmail: r.actor?.email ?? null,
          createdAt: r.createdAt.toISOString(),
        })),
        submissions: user.ownerVerificationSubmissions.map((s) => ({
          id: s.id,
          version: s.version,
          status: s.status,
          submittedAt: s.submittedAt.toISOString(),
          reviewedAt: s.reviewedAt?.toISOString() ?? null,
          reviewedByEmail: s.reviewedBy?.email ?? null,
          decisionNote: s.decisionNote,
        })),
        accountActions: user.accountActionsReceived.map((a) => ({
          id: a.id,
          actionType: a.actionType,
          previousStatus: a.previousStatus,
          newStatus: a.newStatus,
          reason: a.reason,
          actorEmail: a.actor?.email ?? null,
          createdAt: a.createdAt.toISOString(),
        })),
        marketplace: {
          listings: user.parkingListings.map((l) => ({
            id: l.id,
            title: l.title,
            city: l.city,
            status: l.status,
            bookingsCount: l._count.bookings,
            reviewCount: l.reviewCount,
            averageRating: l.averageRating ? Number(l.averageRating) : null,
            createdAt: l.createdAt.toISOString(),
          })),
          listingsByStatus,
          totalBookings,
          completedSessions,
          activeFutureConfirmedBookings,
          obligationsCount: obligationsAgg._count.id,
          outstandingObligationsPaise: obligationsAgg._sum.dueAmountPaise ?? 0,
          outstandingObligationsFormatted: formatPaiseInr(obligationsAgg._sum.dueAmountPaise ?? 0),
          grossEarningsPaise: earningsAgg._sum.grossAmountPaise ?? 0,
          grossEarningsFormatted: formatPaiseInr(earningsAgg._sum.grossAmountPaise ?? 0),
          netEarningsPaise: earningsAgg._sum.netEarningsPaise ?? 0,
          netEarningsFormatted: formatPaiseInr(earningsAgg._sum.netEarningsPaise ?? 0),
          settlementsCount: settlements.length,
          recentSettlements: settlements.map((s) => ({
            id: s.id,
            internalSettlementRef: s.internalSettlementRef,
            amountFormatted: formatPaiseInr(s.amountPaise),
            transferStatus: s.transferStatus,
            settlementStatus: s.settlementStatus,
            createdAt: s.createdAt.toISOString(),
          })),
        },
      },
    }
  }

  async approveOwner(adminUserId: string, ownerId: string, note?: string) {
    this.assertUuid(ownerId, 'Owner')
    if (adminUserId === ownerId) {
      throw new AppError(403, 'FORBIDDEN', 'Administrators cannot self-approve their own owner profile.')
    }

    const existing = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerId },
      include: { user: { select: { email: true } } },
    })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    if (!existing.displayName?.trim() || !existing.businessName?.trim()) {
      throw new AppError(
        400,
        'OWNER_PROFILE_INCOMPLETE',
        'Owner profile must have display name and business name before approval.',
      )
    }

    const requiredCategories = this.getRequiredDocumentCategories()
    if (requiredCategories.length > 0) {
      const approvedDocs = await this.prisma.ownerVerificationDocument.findMany({
        where: {
          ownerId,
          isActive: true,
          reviewStatus: DocumentReviewStatus.APPROVED,
        },
        select: { category: true },
      })
      const approvedSet = new Set(approvedDocs.map((d) => d.category))
      const missing = requiredCategories.filter((cat) => !approvedSet.has(cat))
      if (missing.length > 0) {
        throw new AppError(
          400,
          'OWNER_DOCUMENTS_REQUIRED',
          `Required owner documents must be approved before owner approval: ${missing.join(', ')}.`,
          { missingCategories: missing },
        )
      }
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerProfile.update({
        where: { userId: ownerId },
        data: {
          ownerVerificationStatus: OwnerVerificationStatus.APPROVED,
          reviewedAt: now,
          reviewedByUserId: adminUserId,
          rejectionReason: null,
          informationRequestMessage: null,
        },
      })

      await tx.ownerVerificationReview.create({
        data: {
          ownerId,
          actorUserId: adminUserId,
          action: 'APPROVED',
          previousStatus: existing.ownerVerificationStatus,
          newStatus: OwnerVerificationStatus.APPROVED,
          reason: note?.trim() || 'Approved by administrator.',
        },
      })

      const latestSub = await tx.ownerVerificationSubmission.findFirst({
        where: { ownerId },
        orderBy: { version: 'desc' },
      })
      if (latestSub) {
        await tx.ownerVerificationSubmission.update({
          where: { id: latestSub.id },
          data: {
            status: OwnerVerificationStatus.APPROVED,
            reviewedAt: now,
            reviewedByUserId: adminUserId,
            decisionNote: note?.trim() || 'Approved by administrator.',
          },
        })
      }

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'OWNER_APPROVED',
          entityType: 'OWNER_PROFILE',
          entityId: ownerId,
          reason: note?.trim() || 'Approved by administrator.',
          before: { verificationStatus: existing.ownerVerificationStatus },
          after: { verificationStatus: OwnerVerificationStatus.APPROVED },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: existing.user.email,
      eventType: 'OWNER_VERIFICATION_APPROVED',
      details: {
        subject: 'Your Parqorbit Owner Verification is Approved',
        heading: 'Owner verification approved',
        summary: `Congratulations! Your owner profile for ${updated.businessName ?? 'your facility'} has been verified by Parqorbit.`,
        reference: ownerId,
        status: OwnerVerificationStatus.APPROVED,
        reason: note?.trim() || undefined,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'owner.verification.approved',
      userIds: [ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'OWNER_PROFILE',
        entityId: ownerId,
        status: OwnerVerificationStatus.APPROVED,
        occurredAt: now.toISOString(),
      },
    })

    return { ownerProfile: updated }
  }

  async rejectOwner(adminUserId: string, ownerId: string, reason: string) {
    this.assertUuid(ownerId, 'Owner')
    const existing = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerId },
      include: { user: { select: { email: true } } },
    })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerProfile.update({
        where: { userId: ownerId },
        data: {
          ownerVerificationStatus: OwnerVerificationStatus.REJECTED,
          reviewedAt: now,
          reviewedByUserId: adminUserId,
          rejectionReason: reason,
          informationRequestMessage: null,
        },
      })

      await tx.ownerVerificationReview.create({
        data: {
          ownerId,
          actorUserId: adminUserId,
          action: 'REJECTED',
          previousStatus: existing.ownerVerificationStatus,
          newStatus: OwnerVerificationStatus.REJECTED,
          reason,
        },
      })

      const latestSub = await tx.ownerVerificationSubmission.findFirst({
        where: { ownerId },
        orderBy: { version: 'desc' },
      })
      if (latestSub) {
        await tx.ownerVerificationSubmission.update({
          where: { id: latestSub.id },
          data: {
            status: OwnerVerificationStatus.REJECTED,
            reviewedAt: now,
            reviewedByUserId: adminUserId,
            decisionNote: reason,
          },
        })
      }

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'OWNER_REJECTED',
          entityType: 'OWNER_PROFILE',
          entityId: ownerId,
          reason,
          before: { verificationStatus: existing.ownerVerificationStatus },
          after: { verificationStatus: OwnerVerificationStatus.REJECTED },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: existing.user.email,
      eventType: 'OWNER_VERIFICATION_REJECTED',
      details: {
        subject: 'Parqorbit Owner Verification Decision — Action Required',
        heading: 'Owner verification was not approved',
        summary: 'Please review the administrator feedback below, update your profile or documents, and resubmit.',
        reference: ownerId,
        status: OwnerVerificationStatus.REJECTED,
        reason,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'owner.verification.rejected',
      userIds: [ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'OWNER_PROFILE',
        entityId: ownerId,
        status: OwnerVerificationStatus.REJECTED,
        occurredAt: now.toISOString(),
      },
    })

    return { ownerProfile: updated }
  }

  async requestOwnerInformation(adminUserId: string, ownerId: string, message: string) {
    this.assertUuid(ownerId, 'Owner')
    const existing = await this.prisma.ownerProfile.findUnique({
      where: { userId: ownerId },
      include: { user: { select: { email: true } } },
    })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerProfile.update({
        where: { userId: ownerId },
        data: {
          ownerVerificationStatus: OwnerVerificationStatus.INFORMATION_REQUESTED,
          reviewedAt: now,
          reviewedByUserId: adminUserId,
          informationRequestMessage: message,
        },
      })

      await tx.ownerVerificationReview.create({
        data: {
          ownerId,
          actorUserId: adminUserId,
          action: 'INFORMATION_REQUESTED',
          previousStatus: existing.ownerVerificationStatus,
          newStatus: OwnerVerificationStatus.INFORMATION_REQUESTED,
          reason: message,
        },
      })

      const latestSub = await tx.ownerVerificationSubmission.findFirst({
        where: { ownerId },
        orderBy: { version: 'desc' },
      })
      if (latestSub) {
        await tx.ownerVerificationSubmission.update({
          where: { id: latestSub.id },
          data: {
            status: OwnerVerificationStatus.INFORMATION_REQUESTED,
            reviewedAt: now,
            reviewedByUserId: adminUserId,
            decisionNote: message,
          },
        })
      }

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'OWNER_INFORMATION_REQUESTED',
          entityType: 'OWNER_PROFILE',
          entityId: ownerId,
          reason: message,
          before: { verificationStatus: existing.ownerVerificationStatus },
          after: { verificationStatus: OwnerVerificationStatus.INFORMATION_REQUESTED },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: existing.user.email,
      eventType: 'OWNER_VERIFICATION_INFO_REQUESTED',
      details: {
        subject: 'Additional Information Requested for Parqorbit Verification',
        heading: 'Additional verification details requested',
        summary: 'A Parqorbit reviewer requested additional information or updated documents before approving your profile.',
        reference: ownerId,
        status: OwnerVerificationStatus.INFORMATION_REQUESTED,
        reason: message,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'owner.verification.information_requested',
      userIds: [ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'OWNER_PROFILE',
        entityId: ownerId,
        status: OwnerVerificationStatus.INFORMATION_REQUESTED,
        occurredAt: now.toISOString(),
      },
    })

    return { ownerProfile: updated }
  }

  async reviewOwnerDocument(params: {
    adminUserId: string
    documentId: string
    decision: 'APPROVED' | 'REJECTED' | 'REPLACEMENT_REQUESTED'
    reason?: string
  }) {
    this.assertUuid(params.documentId, 'Owner document')
    const doc = await this.prisma.ownerVerificationDocument.findUnique({
      where: { id: params.documentId },
      include: { owner: { select: { email: true } } },
    })
    if (!doc) {
      throw new AppError(404, 'NOT_FOUND', 'Owner verification document not found.')
    }

    if (params.decision !== 'APPROVED' && (!params.reason || params.reason.trim().length < 5)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'A rejection or replacement reason is required.')
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.ownerVerificationDocument.update({
        where: { id: params.documentId },
        data: {
          reviewStatus: params.decision,
          reviewReason: params.reason?.trim() || null,
          reviewedByUserId: params.adminUserId,
          reviewedAt: now,
        },
        include: { reviewedBy: { select: { id: true, email: true } } },
      })

      await this.audit.record(
        {
          actorUserId: params.adminUserId,
          action: params.decision === 'APPROVED' ? 'DOCUMENT_APPROVED' : 'DOCUMENT_REJECTED',
          entityType: 'OWNER_VERIFICATION_DOCUMENT',
          entityId: doc.id,
          correlationId: doc.ownerId,
          reason: params.reason?.trim() || 'Document approved.',
          before: { reviewStatus: doc.reviewStatus, category: doc.category },
          after: { reviewStatus: next.reviewStatus, category: doc.category },
        },
        tx,
      )

      return next
    })

    if (params.decision !== 'APPROVED') {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: doc.owner.email,
        eventType: 'OWNER_DOCUMENT_REJECTED',
        details: {
          subject: 'Owner Verification Document Requires Attention',
          heading: 'Action required on submitted document',
          summary: `Your ${doc.category} document (${doc.originalFileName}) needs a replacement upload in the Owner Portal.`,
          reference: doc.id,
          status: params.decision,
          reason: params.reason,
        },
      })
    }

    return { document: formatDocumentSummary(updated) }
  }

  async suspendUserAccount(params: {
    adminUserId: string
    targetUserId: string
    targetRole: Role
    reason: string
  }) {
    this.assertUuid(params.targetUserId, params.targetRole === Role.OWNER ? 'Owner' : 'Customer')
    if (params.adminUserId === params.targetUserId) {
      throw new AppError(403, 'FORBIDDEN', 'Administrators cannot suspend their own account.')
    }

    const user = await this.prisma.user.findFirst({
      where: { id: params.targetUserId, roles: { some: { role: params.targetRole } } },
      include: { roles: true },
    })
    if (!user) {
      throw new AppError(404, 'NOT_FOUND', `${params.targetRole} account not found.`)
    }
    if (user.roles.some((r) => r.role === Role.ADMIN)) {
      throw new AppError(403, 'FORBIDDEN', 'Cannot suspend an administrator account via standard moderation.')
    }
    if (user.accountStatus === AccountStatus.SUSPENDED) {
      throw new AppError(409, 'ALREADY_SUSPENDED', 'Account is already suspended.')
    }

    const now = new Date()
    let activeFutureBookingsCount = 0

    if (params.targetRole === Role.OWNER) {
      activeFutureBookingsCount = await this.prisma.booking.count({
        where: {
          listing: { ownerId: params.targetUserId },
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
          endTime: { gt: now },
        },
      })
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: params.targetUserId },
        data: {
          accountStatus: AccountStatus.SUSPENDED,
          suspendedAt: now,
          suspensionReason: params.reason,
        },
      })

      // Revoke active refresh tokens so suspended sessions cannot silently refresh
      await tx.refreshToken.updateMany({
        where: { userId: params.targetUserId, revokedAt: null },
        data: { revokedAt: now },
      })

      // For owners: pause accepting new bookings on listings without deleting or cancelling existing bookings!
      if (params.targetRole === Role.OWNER) {
        await tx.parkingListing.updateMany({
          where: { ownerId: params.targetUserId },
          data: { acceptingBookings: false },
        })
      }

      await tx.userAccountAction.create({
        data: {
          userId: params.targetUserId,
          targetRole: params.targetRole,
          actionType: AccountActionType.SUSPENDED,
          previousStatus: user.accountStatus,
          newStatus: AccountStatus.SUSPENDED,
          reason: params.reason,
          actorUserId: params.adminUserId,
          metadataJson: { activeFutureBookingsCount },
        },
      })

      await this.audit.record(
        {
          actorUserId: params.adminUserId,
          action: params.targetRole === Role.OWNER ? 'OWNER_SUSPENDED' : 'CUSTOMER_SUSPENDED',
          entityType: 'USER',
          entityId: params.targetUserId,
          reason: params.reason,
          before: { accountStatus: user.accountStatus },
          after: { accountStatus: AccountStatus.SUSPENDED, activeFutureBookingsCount },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: user.email,
      eventType: 'ACCOUNT_SUSPENDED',
      details: {
        subject: 'Your Parqorbit Account Has Been Suspended',
        heading: 'Account suspension notice',
        summary:
          params.targetRole === Role.OWNER
            ? 'Your Parqorbit owner account has been suspended. New bookings are paused while existing historical records remain preserved.'
            : 'Your Parqorbit account has been suspended by marketplace operations.',
        reference: user.id,
        status: AccountStatus.SUSPENDED,
        reason: params.reason,
      },
    })

    if (params.targetRole === Role.OWNER) {
      this.realtimeService.emitTrustOpsEvent({
        event: 'owner.account.suspended',
        userIds: [user.id],
        notifyAdmins: true,
        payload: {
          entityType: 'USER',
          entityId: user.id,
          status: AccountStatus.SUSPENDED,
          occurredAt: now.toISOString(),
        },
      })
    }

    // Immediately terminate active real-time connections for the suspended account
    this.realtimeService.disconnectUserSockets(user.id)

    return {
      userId: updated.id,
      accountStatus: updated.accountStatus,
      suspendedAt: updated.suspendedAt?.toISOString() ?? null,
      suspensionReason: updated.suspensionReason,
      activeFutureBookingsCount,
      operationalNotice:
        activeFutureBookingsCount > 0
          ? `${activeFutureBookingsCount} confirmed/active customer booking(s) remain preserved for explicit admin operational review and were NOT silently cancelled.`
          : null,
    }
  }

  async reactivateUserAccount(params: {
    adminUserId: string
    targetUserId: string
    targetRole: Role
    reason: string
  }) {
    this.assertUuid(params.targetUserId, params.targetRole === Role.OWNER ? 'Owner' : 'Customer')
    const user = await this.prisma.user.findFirst({
      where: { id: params.targetUserId, roles: { some: { role: params.targetRole } } },
    })
    if (!user) {
      throw new AppError(404, 'NOT_FOUND', `${params.targetRole} account not found.`)
    }
    if (user.accountStatus === AccountStatus.ACTIVE) {
      throw new AppError(409, 'ACCOUNT_ALREADY_ACTIVE', 'Account is already active.')
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.user.update({
        where: { id: params.targetUserId },
        data: {
          accountStatus: AccountStatus.ACTIVE,
          suspendedAt: null,
          suspensionReason: null,
        },
      })

      if (params.targetRole === Role.OWNER) {
        await tx.parkingListing.updateMany({
          where: { ownerId: params.targetUserId, status: ListingStatus.APPROVED },
          data: { acceptingBookings: true },
        })
      }

      await tx.userAccountAction.create({
        data: {
          userId: params.targetUserId,
          targetRole: params.targetRole,
          actionType: AccountActionType.REACTIVATED,
          previousStatus: user.accountStatus,
          newStatus: AccountStatus.ACTIVE,
          reason: params.reason,
          actorUserId: params.adminUserId,
        },
      })

      await this.audit.record(
        {
          actorUserId: params.adminUserId,
          action: params.targetRole === Role.OWNER ? 'OWNER_REACTIVATED' : 'CUSTOMER_REACTIVATED',
          entityType: 'USER',
          entityId: params.targetUserId,
          reason: params.reason,
          before: { accountStatus: user.accountStatus },
          after: { accountStatus: AccountStatus.ACTIVE },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: user.email,
      eventType: 'ACCOUNT_REACTIVATED',
      details: {
        subject: 'Your Parqorbit Account Has Been Reactivated',
        heading: 'Account reactivated',
        summary: 'Your Parqorbit account access has been restored.',
        reference: user.id,
        status: AccountStatus.ACTIVE,
        reason: params.reason,
      },
    })

    if (params.targetRole === Role.OWNER) {
      this.realtimeService.emitTrustOpsEvent({
        event: 'owner.account.reactivated',
        userIds: [user.id],
        notifyAdmins: true,
        payload: {
          entityType: 'USER',
          entityId: user.id,
          status: AccountStatus.ACTIVE,
          occurredAt: now.toISOString(),
        },
      })
    }

    return {
      userId: updated.id,
      accountStatus: updated.accountStatus,
      reactivatedAt: now.toISOString(),
    }
  }

  // ==========================================================================
  // ADMIN: CUSTOMER MANAGEMENT
  // ==========================================================================

  async listAdminCustomers(query: AdminCustomersQuery) {
    const where: Prisma.UserWhereInput = {
      roles: { some: { role: Role.CUSTOMER } },
      ...(query.accountStatus ? { accountStatus: query.accountStatus } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
              ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { customerProfile: { is: { displayName: { contains: query.search, mode: 'insensitive' } } } },
              { customerProfile: { is: { phone: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    }

    const orderBy: Prisma.UserOrderByWithRelationInput =
      query.sortBy === 'email'
        ? { email: query.sortOrder }
        : query.sortBy === 'lastActiveAt'
          ? { lastActiveAt: query.sortOrder }
          : { createdAt: query.sortOrder }

    const skip = (query.page - 1) * query.limit
    const [customers, total, activeCount, suspendedCount] = await Promise.all([
      this.prisma.user.findMany({
        where,
        include: {
          customerProfile: true,
          _count: {
            select: {
              customerBookings: true,
              reportsAgainst: true,
            },
          },
        },
        orderBy,
        skip,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
      this.prisma.user.count({
        where: { roles: { some: { role: Role.CUSTOMER } }, accountStatus: AccountStatus.ACTIVE },
      }),
      this.prisma.user.count({
        where: { roles: { some: { role: Role.CUSTOMER } }, accountStatus: AccountStatus.SUSPENDED },
      }),
    ])

    const customerIds = customers.map((c) => c.id)
    const completedMap = new Map<string, number>()
    const cancelledMap = new Map<string, number>()

    if (customerIds.length > 0) {
      const bookingStats = await this.prisma.booking.groupBy({
        by: ['customerId', 'status'],
        where: {
          customerId: { in: customerIds },
          status: { in: [BookingStatus.COMPLETED, BookingStatus.CANCELLED] },
        },
        _count: { id: true },
      })
      for (const row of bookingStats) {
        if (row.status === BookingStatus.COMPLETED) completedMap.set(row.customerId, row._count.id)
        if (row.status === BookingStatus.CANCELLED) cancelledMap.set(row.customerId, row._count.id)
      }
    }

    return {
      customers: customers.map((c) => ({
        customerId: c.id,
        email: c.email,
        displayName: c.customerProfile?.displayName ?? null,
        phone: c.customerProfile?.phone ?? null,
        accountStatus: c.accountStatus,
        bookingsCount: c._count.customerBookings,
        completedBookingsCount: completedMap.get(c.id) ?? 0,
        cancelledBookingsCount: cancelledMap.get(c.id) ?? 0,
        reportsCount: c._count.reportsAgainst,
        lastActiveAt: c.lastActiveAt?.toISOString() ?? c.updatedAt.toISOString(),
        createdAt: c.createdAt.toISOString(),
      })),
      summary: {
        total: activeCount + suspendedCount,
        active: activeCount,
        suspended: suspendedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getAdminCustomerDetail(customerId: string) {
    this.assertUuid(customerId, 'Customer')
    const user = await this.prisma.user.findFirst({
      where: { id: customerId, roles: { some: { role: Role.CUSTOMER } } },
      include: {
        customerProfile: true,
        roles: true,
        accountActionsReceived: {
          include: { actor: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        customerBookings: {
          include: { listing: { select: { id: true, title: true, city: true } } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        supportTicketsCreated: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        disputesRaised: {
          include: { booking: { select: { bookingReference: true } } },
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
        reportsAgainst: {
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
      },
    })

    if (!user) {
      throw new AppError(404, 'NOT_FOUND', 'Customer account not found.')
    }

    const [paymentsAgg, refundsAgg] = await Promise.all([
      this.prisma.paymentRecord.aggregate({
        where: { customerId, attemptStatus: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      this.prisma.paymentRefund.aggregate({
        where: { paymentRecord: { customerId }, status: 'PROCESSED' },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
    ])

    return {
      customer: {
        customerId: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        roles: user.roles.map((r) => r.role),
        displayName: user.customerProfile?.displayName ?? null,
        phone: user.customerProfile?.phone ?? null,
        accountStatus: user.accountStatus,
        suspendedAt: user.suspendedAt?.toISOString() ?? null,
        suspensionReason: user.suspensionReason,
        lastActiveAt: user.lastActiveAt?.toISOString() ?? user.updatedAt.toISOString(),
        createdAt: user.createdAt.toISOString(),
        paymentSummary: {
          capturedCount: paymentsAgg._count.id,
          capturedTotalPaise: paymentsAgg._sum.amountPaise ?? 0,
          capturedTotalFormatted: formatPaiseInr(paymentsAgg._sum.amountPaise ?? 0),
          refundedCount: refundsAgg._count.id,
          refundedTotalPaise: refundsAgg._sum.amountPaise ?? 0,
          refundedTotalFormatted: formatPaiseInr(refundsAgg._sum.amountPaise ?? 0),
        },
        bookings: user.customerBookings.map((b) => ({
          id: b.id,
          bookingReference: b.bookingReference,
          listingTitle: b.listing.title,
          status: b.status,
          paymentStatus: b.paymentStatus,
          totalFormatted: formatPaiseInr(b.finalAmountPaise ?? b.totalAmountPaise),
          cancellationReason: b.cancellationReason,
          createdAt: b.createdAt.toISOString(),
        })),
        supportTickets: user.supportTicketsCreated.map((t) => ({
          id: t.id,
          ticketReference: t.ticketReference,
          subject: t.subject,
          category: t.category,
          status: t.status,
          priority: t.priority,
          createdAt: t.createdAt.toISOString(),
        })),
        disputes: user.disputesRaised.map((d) => ({
          id: d.id,
          disputeReference: d.disputeReference,
          bookingReference: d.booking.bookingReference,
          reason: d.reason,
          status: d.status,
          createdAt: d.createdAt.toISOString(),
        })),
        reportsAgainst: user.reportsAgainst.map((r) => ({
          id: r.id,
          category: r.category,
          status: r.status,
          description: r.description,
          createdAt: r.createdAt.toISOString(),
        })),
        accountActions: user.accountActionsReceived.map((a) => ({
          id: a.id,
          actionType: a.actionType,
          previousStatus: a.previousStatus,
          newStatus: a.newStatus,
          reason: a.reason,
          actorEmail: a.actor?.email ?? null,
          createdAt: a.createdAt.toISOString(),
        })),
      },
    }
  }
}
