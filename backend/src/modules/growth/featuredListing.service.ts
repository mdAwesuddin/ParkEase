import {
  AccountStatus,
  FeaturedListingStatus,
  FeaturedPlacementType,
  ListingStatus,
  SubscriptionStatus,
  type FeaturedListing,
  type FeaturedListingPackage,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { PaymentGatewayProvider } from '../bookings/payment.provider.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

export function serializeFeaturedPackage(pkg: FeaturedListingPackage) {
  return {
    id: pkg.id,
    code: pkg.code,
    name: pkg.name,
    description: pkg.description,
    placementType: pkg.placementType,
    durationDays: pkg.durationDays,
    pricePaise: pkg.pricePaise,
    currency: pkg.currency,
    boostPriority: pkg.boostPriority,
    isActive: pkg.isActive,
    createdAt: pkg.createdAt.toISOString(),
    updatedAt: pkg.updatedAt.toISOString(),
  }
}

export function serializeFeaturedListing(
  fl: FeaturedListing & {
    pkg?: FeaturedListingPackage
    listing?: { id: string; title: string; city: string; status: ListingStatus }
  },
) {
  return {
    id: fl.id,
    listingId: fl.listingId,
    listingTitle: fl.listing?.title ?? null,
    listingCity: fl.listing?.city ?? null,
    listingStatus: fl.listing?.status ?? null,
    ownerId: fl.ownerId,
    packageId: fl.packageId,
    packageName: fl.pkg?.name ?? null,
    placementType: fl.placementType,
    status: fl.status,
    targetCity: fl.targetCity,
    startsAt: fl.startsAt.toISOString(),
    endsAt: fl.endsAt.toISOString(),
    amountPaise: fl.amountPaise,
    currency: fl.currency,
    fundedBySubscriptionEntitlement: fl.fundedBySubscriptionEntitlement,
    razorpayOrderId: fl.razorpayOrderId,
    razorpayPaymentId: fl.razorpayPaymentId,
    impressionsCount: fl.impressionsCount,
    clicksCount: fl.clicksCount,
    ctrPercent:
      fl.impressionsCount > 0 ? Number(((fl.clicksCount / fl.impressionsCount) * 100).toFixed(2)) : 0,
    pausedReason: fl.pausedReason,
    disclosureLabel:
      fl.placementType === FeaturedPlacementType.SPONSORED_SLOT ? 'Sponsored' : 'Featured',
    createdAt: fl.createdAt.toISOString(),
    updatedAt: fl.updatedAt.toISOString(),
  }
}

export class FeaturedListingService {
  private readonly prisma: PrismaClient
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly audit: AdminAuditService
  private readonly realtimeService?: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    paymentProvider: PaymentGatewayProvider
    audit: AdminAuditService
    realtimeService?: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.paymentProvider = deps.paymentProvider
    this.audit = deps.audit
    this.realtimeService = deps.realtimeService
  }

  async listActivePackages() {
    const pkgs = await this.prisma.featuredListingPackage.findMany({
      where: { isActive: true },
      orderBy: [{ pricePaise: 'asc' }, { durationDays: 'asc' }],
    })
    return pkgs.map(serializeFeaturedPackage)
  }

  async listOwnerFeaturedListings(ownerId: string) {
    const [items, packages, activeSub] = await Promise.all([
      this.prisma.featuredListing.findMany({
        where: { ownerId },
        include: {
          pkg: true,
          listing: { select: { id: true, title: true, city: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.listActivePackages(),
      this.prisma.ownerSubscription.findFirst({
        where: {
          ownerId,
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
        },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    const usedEntitlementSlots = items.filter(
      (i) => i.fundedBySubscriptionEntitlement && i.status === FeaturedListingStatus.ACTIVE && i.endsAt > new Date(),
    ).length
    const totalEntitlementSlots = activeSub?.plan.featuredListingSlots ?? 0

    return {
      paymentsEnabled: this.paymentProvider.isEnabled(),
      razorpayKeyId: this.paymentProvider.getPublicKeyId(),
      subscriptionEntitlement: {
        totalSlots: totalEntitlementSlots,
        usedSlots: usedEntitlementSlots,
        remainingSlots: Math.max(0, totalEntitlementSlots - usedEntitlementSlots),
      },
      packages,
      featuredListings: items.map(serializeFeaturedListing),
    }
  }

  /**
   * Initiates a featured listing placement via either:
   * 1) Owner's active subscription featuredListingSlots entitlement, OR
   * 2) Paid Razorpay Order (activated only after backend payment verification).
   * Enforces strict eligibility: listing must be APPROVED, owner account ACTIVE, no duplicate active placement.
   */
  async createFeaturedListing(
    ownerId: string,
    input: {
      listingId: string
      packageId: string
      targetCity?: string | null
      startsAt?: string
      useSubscriptionEntitlement: boolean
    },
  ) {
    const [listing, owner, pkg] = await Promise.all([
      this.prisma.parkingListing.findUnique({
        where: { id: input.listingId },
        select: { id: true, ownerId: true, title: true, city: true, status: true },
      }),
      this.prisma.user.findUnique({
        where: { id: ownerId },
        include: { ownerProfile: true },
      }),
      this.prisma.featuredListingPackage.findUnique({ where: { id: input.packageId } }),
    ])

    if (!listing || listing.ownerId !== ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found for your owner account.')
    }
    if (listing.status !== ListingStatus.APPROVED) {
      throw new AppError(
        400,
        'FEATURED_LISTING_INELIGIBLE',
        'Only APPROVED parking listings may be featured or sponsored.',
      )
    }
    if (!owner || owner.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError(
        403,
        'FEATURED_LISTING_INELIGIBLE',
        'Your owner account must be ACTIVE to promote parking listings.',
      )
    }
    if (!pkg || !pkg.isActive) {
      throw new AppError(
        404,
        'FEATURED_LISTING_INELIGIBLE',
        'Selected featured listing package is not available.',
      )
    }

    const now = new Date()
    const startsAt = input.startsAt ? new Date(input.startsAt) : now
    const endsAt = new Date(startsAt.getTime() + pkg.durationDays * 24 * 60 * 60 * 1000)

    // Prevent duplicate active or pending featured placement for the same listing & placementType
    const existing = await this.prisma.featuredListing.findFirst({
      where: {
        listingId: listing.id,
        placementType: pkg.placementType,
        status: { in: [FeaturedListingStatus.ACTIVE, FeaturedListingStatus.PENDING_PAYMENT] },
        endsAt: { gt: now },
      },
    })
    if (existing) {
      throw new AppError(
        409,
        'FEATURED_LISTING_ALREADY_ACTIVE',
        'This parking listing already has an active or pending featured placement of this type.',
      )
    }

    // Path A: Subscription entitlement slot
    if (input.useSubscriptionEntitlement) {
      const activeSub = await this.prisma.ownerSubscription.findFirst({
        where: {
          ownerId,
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
        },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      })

      if (!activeSub || activeSub.plan.featuredListingSlots <= 0) {
        throw new AppError(
          403,
          'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
          'Your current subscription plan does not include featured listing slots.',
        )
      }

      const usedSlots = await this.prisma.featuredListing.count({
        where: {
          ownerId,
          fundedBySubscriptionEntitlement: true,
          status: FeaturedListingStatus.ACTIVE,
          endsAt: { gt: now },
        },
      })

      if (usedSlots >= activeSub.plan.featuredListingSlots) {
        throw new AppError(
          403,
          'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
          `All ${activeSub.plan.featuredListingSlots} featured listing slots in your plan are currently in use.`,
        )
      }

      const created = await this.prisma.featuredListing.create({
        data: {
          listingId: listing.id,
          ownerId,
          packageId: pkg.id,
          placementType: pkg.placementType,
          status: FeaturedListingStatus.ACTIVE,
          targetCity: input.targetCity ?? listing.city,
          startsAt,
          endsAt,
          amountPaise: 0,
          currency: pkg.currency,
          fundedBySubscriptionEntitlement: true,
        },
        include: {
          pkg: true,
          listing: { select: { id: true, title: true, city: true, status: true } },
        },
      })

      this.realtimeService?.emitGrowthEvent({
        userId: ownerId,
        event: 'growth:promotion_activated',
        payload: { featuredListingId: created.id, listingId: listing.id, placementType: pkg.placementType },
      })

      return {
        requiresPayment: false,
        featuredListing: serializeFeaturedListing(created),
        checkout: null,
      }
    }

    // Path B: Zero-price admin package -> activate directly
    if (pkg.pricePaise === 0) {
      const created = await this.prisma.featuredListing.create({
        data: {
          listingId: listing.id,
          ownerId,
          packageId: pkg.id,
          placementType: pkg.placementType,
          status: FeaturedListingStatus.ACTIVE,
          targetCity: input.targetCity ?? listing.city,
          startsAt,
          endsAt,
          amountPaise: 0,
          currency: pkg.currency,
          fundedBySubscriptionEntitlement: false,
        },
        include: {
          pkg: true,
          listing: { select: { id: true, title: true, city: true, status: true } },
        },
      })
      return {
        requiresPayment: false,
        featuredListing: serializeFeaturedListing(created),
        checkout: null,
      }
    }

    // Path C: Paid placement -> Create Razorpay Order (status remains PENDING_PAYMENT until verified)
    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Online payments are disabled. Configure Razorpay credentials or use an eligible subscription slot.',
      )
    }

    const order = await this.paymentProvider.createOrder({
      amountPaise: pkg.pricePaise,
      currency: pkg.currency,
      receipt: `feat_${listing.id.slice(0, 8)}_${Date.now()}`,
      notes: {
        purpose: 'FEATURED_LISTING',
        listingId: listing.id,
        ownerId,
        packageId: pkg.id,
      },
    })

    const created = await this.prisma.featuredListing.create({
      data: {
        listingId: listing.id,
        ownerId,
        packageId: pkg.id,
        placementType: pkg.placementType,
        status: FeaturedListingStatus.PENDING_PAYMENT,
        targetCity: input.targetCity ?? listing.city,
        startsAt,
        endsAt,
        amountPaise: pkg.pricePaise,
        currency: pkg.currency,
        fundedBySubscriptionEntitlement: false,
        razorpayOrderId: order.id,
      },
      include: {
        pkg: true,
        listing: { select: { id: true, title: true, city: true, status: true } },
      },
    })

    return {
      requiresPayment: true,
      featuredListing: serializeFeaturedListing(created),
      checkout: {
        keyId: this.paymentProvider.getPublicKeyId(),
        razorpayOrderId: order.id,
        amountPaise: pkg.pricePaise,
        currency: pkg.currency,
        featuredListingId: created.id,
      },
    }
  }

  /**
   * Verifies Razorpay order payment signature + gateway capture before activating featured listing.
   */
  async verifyFeaturedListingPayment(
    ownerId: string,
    input: {
      featuredListingId: string
      razorpayOrderId: string
      razorpayPaymentId: string
      razorpaySignature: string
    },
  ) {
    const fl = await this.prisma.featuredListing.findUnique({
      where: { id: input.featuredListingId },
      include: {
        pkg: true,
        listing: { select: { id: true, title: true, city: true, status: true } },
      },
    })

    if (!fl || fl.ownerId !== ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Featured listing order not found.')
    }
    if (fl.status === FeaturedListingStatus.ACTIVE) {
      return { alreadyVerified: true, featuredListing: serializeFeaturedListing(fl) }
    }
    if (fl.razorpayOrderId !== input.razorpayOrderId) {
      throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'Order ID mismatch.')
    }
    if (fl.listing.status !== ListingStatus.APPROVED) {
      throw new AppError(
        400,
        'FEATURED_LISTING_INELIGIBLE',
        'Listing is no longer APPROVED and cannot be activated for featured placement.',
      )
    }

    const sigOk = this.paymentProvider.verifyCheckoutSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
    })
    if (!sigOk) {
      throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'Invalid Razorpay signature.')
    }

    const gwPayment = await this.paymentProvider.fetchPayment(input.razorpayPaymentId)
    if (gwPayment.amount !== fl.amountPaise) {
      throw new AppError(400, 'PAYMENT_AMOUNT_MISMATCH', 'Payment amount mismatch.')
    }
    if (!gwPayment.captured && gwPayment.status !== 'captured') {
      throw new AppError(400, 'PAYMENT_NOT_CAPTURED', 'Payment has not been captured.')
    }

    const activated = await this.prisma.featuredListing.update({
      where: { id: fl.id },
      data: {
        status: FeaturedListingStatus.ACTIVE,
        razorpayPaymentId: input.razorpayPaymentId,
      },
      include: {
        pkg: true,
        listing: { select: { id: true, title: true, city: true, status: true } },
      },
    })

    this.realtimeService?.emitGrowthEvent({
      userId: ownerId,
      event: 'growth:promotion_activated',
      payload: { featuredListingId: activated.id, listingId: activated.listingId },
    })

    return { alreadyVerified: false, featuredListing: serializeFeaturedListing(activated) }
  }

  /**
   * Returns a map of listingId -> active sponsored metadata for already-authorized APPROVED listings.
   * Never bypasses approval, owner status, suspension, availability, or search filters.
   */
  async getActiveFeaturedMapForListings(listingIds: string[], searchCity?: string | null) {
    if (listingIds.length === 0) return new Map<string, {
      featuredListingId: string
      placementType: FeaturedPlacementType
      badgeLabel: string
      boostPriority: number
    }>()

    const now = new Date()
    const rows = await this.prisma.featuredListing.findMany({
      where: {
        listingId: { in: listingIds },
        status: FeaturedListingStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
        listing: {
          status: ListingStatus.APPROVED,
          owner: { accountStatus: AccountStatus.ACTIVE },
        },
      },
      include: { pkg: true },
      orderBy: [{ pkg: { boostPriority: 'desc' } }, { createdAt: 'asc' }],
    })

    const map = new Map<
      string,
      {
        featuredListingId: string
        placementType: FeaturedPlacementType
        badgeLabel: string
        boostPriority: number
      }
    >()

    const normalizedCity = searchCity?.trim().toLowerCase() ?? null

    for (const row of rows) {
      if (
        row.placementType === FeaturedPlacementType.AREA_FEATURED &&
        row.targetCity &&
        normalizedCity &&
        row.targetCity.toLowerCase() !== normalizedCity
      ) {
        continue
      }
      if (!map.has(row.listingId)) {
        map.set(row.listingId, {
          featuredListingId: row.id,
          placementType: row.placementType,
          badgeLabel:
            row.placementType === FeaturedPlacementType.SPONSORED_SLOT ? 'Sponsored' : 'Featured',
          boostPriority: row.pkg.boostPriority,
        })
      }
    }

    // Increment impressions fire-and-forget safely
    const servedIds = [...map.values()].map((v) => v.featuredListingId)
    if (servedIds.length > 0) {
      await this.prisma.featuredListing
        .updateMany({
          where: { id: { in: servedIds } },
          data: { impressionsCount: { increment: 1 } },
        })
        .catch(() => {})
    }

    return map
  }

  async recordFeaturedClick(featuredListingId: string) {
    await this.prisma.featuredListing
      .updateMany({
        where: { id: featuredListingId, status: FeaturedListingStatus.ACTIVE },
        data: { clicksCount: { increment: 1 } },
      })
      .catch(() => {})
  }

  async expireElapsedFeaturedListings(now = new Date()) {
    const result = await this.prisma.featuredListing.updateMany({
      where: {
        status: FeaturedListingStatus.ACTIVE,
        endsAt: { lte: now },
      },
      data: { status: FeaturedListingStatus.EXPIRED },
    })
    return { expiredCount: result.count }
  }

  // ============================================================================
  // ADMIN PACKAGES & MODERATION
  // ============================================================================

  async adminListPackages() {
    const pkgs = await this.prisma.featuredListingPackage.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    })
    return pkgs.map(serializeFeaturedPackage)
  }

  async adminCreatePackage(
    adminUserId: string,
    input: {
      code: string
      name: string
      description?: string | null
      placementType: FeaturedPlacementType
      durationDays: number
      pricePaise: number
      currency: string
      boostPriority: number
      isActive: boolean
    },
  ) {
    const existing = await this.prisma.featuredListingPackage.findUnique({ where: { code: input.code } })
    if (existing) {
      throw new AppError(409, 'VALIDATION_ERROR', `Featured package code "${input.code}" already exists.`)
    }

    const pkg = await this.prisma.$transaction(async (tx) => {
      const created = await tx.featuredListingPackage.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          placementType: input.placementType,
          durationDays: input.durationDays,
          pricePaise: input.pricePaise,
          currency: input.currency,
          boostPriority: input.boostPriority,
          isActive: input.isActive,
          createdByAdminId: adminUserId,
        },
      })
      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'FEATURED_PACKAGE_CREATED',
          entityType: 'FEATURED_LISTING_PACKAGE',
          entityId: created.id,
          after: serializeFeaturedPackage(created),
        },
        tx,
      )
      return created
    })
    return serializeFeaturedPackage(pkg)
  }

  async adminUpdatePackage(
    adminUserId: string,
    packageId: string,
    input: Partial<{
      name: string
      description: string | null
      durationDays: number
      pricePaise: number
      boostPriority: number
      isActive: boolean
    }>,
  ) {
    const existing = await this.prisma.featuredListingPackage.findUnique({ where: { id: packageId } })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Featured package not found.')

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.featuredListingPackage.update({
        where: { id: packageId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
          ...(input.pricePaise !== undefined ? { pricePaise: input.pricePaise } : {}),
          ...(input.boostPriority !== undefined ? { boostPriority: input.boostPriority } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      })
      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'FEATURED_PACKAGE_UPDATED',
          entityType: 'FEATURED_LISTING_PACKAGE',
          entityId: packageId,
          before: serializeFeaturedPackage(existing),
          after: serializeFeaturedPackage(record),
        },
        tx,
      )
      return record
    })
    return serializeFeaturedPackage(updated)
  }

  async adminListFeaturedListings(query: {
    status?: FeaturedListingStatus
    ownerId?: string
    page: number
    limit: number
  }) {
    const where: Prisma.FeaturedListingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.ownerId ? { ownerId: query.ownerId } : {}),
    }
    const skip = (query.page - 1) * query.limit

    const [items, total] = await Promise.all([
      this.prisma.featuredListing.findMany({
        where,
        include: {
          pkg: true,
          listing: { select: { id: true, title: true, city: true, status: true } },
          owner: { select: { id: true, email: true, ownerProfile: { select: { businessName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.featuredListing.count({ where }),
    ])

    return {
      featuredListings: items.map((fl) => ({
        ...serializeFeaturedListing(fl),
        ownerEmail: fl.owner.email,
        ownerBusinessName: fl.owner.ownerProfile?.businessName ?? null,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async adminModerateFeaturedListing(
    adminUserId: string,
    id: string,
    action: 'PAUSE' | 'RESUME' | 'TERMINATE',
    reason: string,
  ) {
    const existing = await this.prisma.featuredListing.findUnique({
      where: { id },
      include: {
        pkg: true,
        listing: { select: { id: true, title: true, city: true, status: true } },
      },
    })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Featured listing not found.')

    const nextStatus =
      action === 'PAUSE'
        ? FeaturedListingStatus.PAUSED
        : action === 'RESUME'
          ? FeaturedListingStatus.ACTIVE
          : FeaturedListingStatus.TERMINATED

    if (nextStatus === FeaturedListingStatus.ACTIVE && existing.listing.status !== ListingStatus.APPROVED) {
      throw new AppError(
        400,
        'FEATURED_LISTING_INELIGIBLE',
        'Cannot resume featured placement for a listing that is not APPROVED.',
      )
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.featuredListing.update({
        where: { id },
        data: {
          status: nextStatus,
          pausedReason: action === 'RESUME' ? null : reason,
        },
        include: {
          pkg: true,
          listing: { select: { id: true, title: true, city: true, status: true } },
        },
      })
      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: `FEATURED_LISTING_${action}D`,
          entityType: 'FEATURED_LISTING',
          entityId: id,
          reason,
          before: { status: existing.status },
          after: { status: record.status, pausedReason: record.pausedReason },
        },
        tx,
      )
      return record
    })

    return serializeFeaturedListing(updated)
  }
}
