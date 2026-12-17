import {
  DiscountType,
  PromotionCampaignStatus,
  SubscriptionStatus,
  type Prisma,
  type PrismaClient,
  type PromotionCampaign,
  type VehicleType,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import { computeCouponDiscountPaise } from './coupon.service.js'

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

export function serializePromotion(promo: PromotionCampaign) {
  return {
    id: promo.id,
    ownerId: promo.ownerId,
    name: promo.name,
    description: promo.description,
    eligibleListingIds: asStringArray(promo.eligibleListingIdsJson),
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    discountPercent: promo.discountType === DiscountType.PERCENTAGE ? promo.discountValue / 100 : null,
    minBookingDurationMinutes: promo.minBookingDurationMinutes,
    maxDiscountPaise: promo.maxDiscountPaise,
    applicableVehicleTypes: asStringArray(promo.applicableVehicleTypesJson),
    startsAt: promo.startsAt.toISOString(),
    endsAt: promo.endsAt.toISOString(),
    usageLimit: promo.usageLimit,
    currentUsage: promo.currentUsage,
    budgetCapPaise: promo.budgetCapPaise,
    budgetSpentPaise: promo.budgetSpentPaise,
    stackableWithCoupons: promo.stackableWithCoupons,
    status: promo.status,
    adminDisabledReason: promo.adminDisabledReason,
    createdAt: promo.createdAt.toISOString(),
    updatedAt: promo.updatedAt.toISOString(),
  }
}

export interface EvaluatedOwnerPromotion {
  campaignId: string
  name: string
  discountType: DiscountType
  discountValue: number
  discountPaise: number
  stackableWithCoupons: boolean
}

export class PromotionService {
  private readonly prisma: PrismaClient
  private readonly audit: AdminAuditService

  constructor(deps: { prisma: PrismaClient; audit: AdminAuditService }) {
    this.prisma = deps.prisma
    this.audit = deps.audit
  }

  /**
   * Checks owner subscription entitlements for promotional campaigns.
   * If subscription plans exist on the platform, enforces active plan entitlement;
   * if an active subscription explicitly disables promotions or caps active count, rejects cleanly.
   */
  private async enforceOwnerPromotionEntitlement(ownerId: string, excludingCampaignId?: string) {
    const activePlansCount = await this.prisma.subscriptionPlan.count({
      where: { isActive: true },
    })

    const activeSub = await this.prisma.ownerSubscription.findFirst({
      where: {
        ownerId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    })

    if (activeSub) {
      if (!activeSub.plan.promotionsAllowed) {
        throw new AppError(
          403,
          'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
          `Your current subscription plan (${activeSub.plan.name}) does not include owner promotional campaigns.`,
        )
      }

      if (activeSub.plan.maxActivePromotions > 0) {
        const activeCount = await this.prisma.promotionCampaign.count({
          where: {
            ownerId,
            status: { in: [PromotionCampaignStatus.ACTIVE, PromotionCampaignStatus.SCHEDULED] },
            ...(excludingCampaignId ? { id: { not: excludingCampaignId } } : {}),
          },
        })
        if (activeCount >= activeSub.plan.maxActivePromotions) {
          throw new AppError(
            403,
            'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
            `Your plan (${activeSub.plan.name}) allows up to ${activeSub.plan.maxActivePromotions} active/scheduled promotional campaigns.`,
          )
        }
      }
      return
    }

    // If paid subscription plans are configured & active, require a subscription with promotionsAllowed
    if (activePlansCount > 0) {
      throw new AppError(
        403,
        'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
        'An active owner subscription plan with promotional campaign access is required to create promotions.',
      )
    }
  }

  async listOwnerPromotions(ownerId: string) {
    const promotions = await this.prisma.promotionCampaign.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
    })
    return promotions.map(serializePromotion)
  }

  async createOwnerPromotion(
    ownerId: string,
    input: {
      name: string
      description?: string | null
      eligibleListingIds: string[]
      discountType: DiscountType
      discountValue: number
      minBookingDurationMinutes: number
      maxDiscountPaise?: number | null
      applicableVehicleTypes: VehicleType[]
      startsAt: string
      endsAt: string
      usageLimit?: number | null
      budgetCapPaise?: number | null
      stackableWithCoupons: boolean
      activateImmediately: boolean
    },
  ) {
    await this.enforceOwnerPromotionEntitlement(ownerId)

    // Verify every eligible listing belongs to this owner
    const ownedListings = await this.prisma.parkingListing.findMany({
      where: {
        id: { in: input.eligibleListingIds },
        ownerId,
      },
      select: { id: true },
    })
    if (ownedListings.length !== input.eligibleListingIds.length) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'One or more selected listings do not belong to your owner account.',
      )
    }

    const startsAt = new Date(input.startsAt)
    const endsAt = new Date(input.endsAt)
    const now = new Date()

    const status = input.activateImmediately
      ? startsAt <= now
        ? PromotionCampaignStatus.ACTIVE
        : PromotionCampaignStatus.SCHEDULED
      : PromotionCampaignStatus.DRAFT

    const created = await this.prisma.promotionCampaign.create({
      data: {
        ownerId,
        name: input.name,
        description: input.description ?? null,
        eligibleListingIdsJson: input.eligibleListingIds,
        discountType: input.discountType,
        discountValue: input.discountValue,
        minBookingDurationMinutes: input.minBookingDurationMinutes,
        maxDiscountPaise: input.maxDiscountPaise ?? null,
        applicableVehicleTypesJson: input.applicableVehicleTypes,
        startsAt,
        endsAt,
        usageLimit: input.usageLimit ?? null,
        budgetCapPaise: input.budgetCapPaise ?? null,
        stackableWithCoupons: input.stackableWithCoupons,
        status,
      },
    })

    return serializePromotion(created)
  }

  async updateOwnerPromotion(
    ownerId: string,
    campaignId: string,
    input: Partial<{
      name: string
      description: string | null
      discountType: DiscountType
      discountValue: number
      minBookingDurationMinutes: number
      maxDiscountPaise: number | null
      applicableVehicleTypes: VehicleType[]
      startsAt: string
      endsAt: string
      usageLimit: number | null
      budgetCapPaise: number | null
      stackableWithCoupons: boolean
      status: PromotionCampaignStatus
    }>,
  ) {
    const existing = await this.prisma.promotionCampaign.findUnique({ where: { id: campaignId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Promotional campaign not found.')
    }
    if (existing.ownerId !== ownerId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not own this promotional campaign.')
    }
    if (existing.status === PromotionCampaignStatus.DISABLED_BY_ADMIN) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'This promotional campaign was disabled by an administrator and cannot be re-activated by the owner.',
      )
    }

    if (
      input.status === PromotionCampaignStatus.ACTIVE ||
      input.status === PromotionCampaignStatus.SCHEDULED
    ) {
      await this.enforceOwnerPromotionEntitlement(ownerId, campaignId)
    }

    const updated = await this.prisma.promotionCampaign.update({
      where: { id: campaignId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
        ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
        ...(input.minBookingDurationMinutes !== undefined
          ? { minBookingDurationMinutes: input.minBookingDurationMinutes }
          : {}),
        ...(input.maxDiscountPaise !== undefined ? { maxDiscountPaise: input.maxDiscountPaise } : {}),
        ...(input.applicableVehicleTypes !== undefined
          ? { applicableVehicleTypesJson: input.applicableVehicleTypes }
          : {}),
        ...(input.startsAt !== undefined ? { startsAt: new Date(input.startsAt) } : {}),
        ...(input.endsAt !== undefined ? { endsAt: new Date(input.endsAt) } : {}),
        ...(input.usageLimit !== undefined ? { usageLimit: input.usageLimit } : {}),
        ...(input.budgetCapPaise !== undefined ? { budgetCapPaise: input.budgetCapPaise } : {}),
        ...(input.stackableWithCoupons !== undefined
          ? { stackableWithCoupons: input.stackableWithCoupons }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    })

    return serializePromotion(updated)
  }

  /**
   * Finds the single best eligible active owner promotion for a listing & booking context.
   * Never stacks overlapping owner promotions together.
   */
  async findBestEligiblePromotion(
    params: {
      listingId: string
      ownerId: string
      vehicleType: VehicleType
      durationMinutes: number
      bookingAmountPaise: number
      promotionCampaignId?: string
      now?: Date
    },
    tx?: Prisma.TransactionClient,
  ): Promise<EvaluatedOwnerPromotion | null> {
    const db = tx ?? this.prisma
    const now = params.now ?? new Date()

    const candidates = await db.promotionCampaign.findMany({
      where: {
        ownerId: params.ownerId,
        status: PromotionCampaignStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
        ...(params.promotionCampaignId ? { id: params.promotionCampaignId } : {}),
      },
    })

    let best: EvaluatedOwnerPromotion | null = null

    for (const promo of candidates) {
      const listingIds = asStringArray(promo.eligibleListingIdsJson)
      if (!listingIds.includes(params.listingId)) continue

      if (params.durationMinutes < promo.minBookingDurationMinutes) continue

      const vehicleTypes = asStringArray(promo.applicableVehicleTypesJson)
      if (vehicleTypes.length > 0 && !vehicleTypes.includes(params.vehicleType)) continue

      if (promo.usageLimit !== null && promo.currentUsage >= promo.usageLimit) continue

      const discountPaise = computeCouponDiscountPaise({
        discountType: promo.discountType,
        discountValue: promo.discountValue,
        bookingAmountPaise: params.bookingAmountPaise,
        maxDiscountPaise: promo.maxDiscountPaise,
      })
      if (discountPaise <= 0) continue

      // Enforce campaign budget cap
      if (
        promo.budgetCapPaise !== null &&
        promo.budgetSpentPaise + discountPaise > promo.budgetCapPaise
      ) {
        continue
      }

      if (!best || discountPaise > best.discountPaise) {
        best = {
          campaignId: promo.id,
          name: promo.name,
          discountType: promo.discountType,
          discountValue: promo.discountValue,
          discountPaise,
          stackableWithCoupons: promo.stackableWithCoupons,
        }
      }
    }

    return best
  }

  /**
   * Atomically locks the PromotionCampaign row, enforces usageLimit & budgetCapPaise,
   * increments counters, and records PromotionRedemption.
   */
  async redeemPromotionInTx(
    tx: Prisma.TransactionClient,
    params: {
      campaignId: string
      bookingId: string
      customerId: string
      discountPaise: number
    },
  ) {
    await tx.$queryRaw`SELECT id FROM promotion_campaigns WHERE id = ${params.campaignId}::uuid FOR UPDATE`
    const promo = await tx.promotionCampaign.findUnique({ where: { id: params.campaignId } })
    if (!promo || promo.status !== PromotionCampaignStatus.ACTIVE) {
      throw new AppError(409, 'PROMOTION_NOT_ELIGIBLE', 'Promotional campaign is no longer active.')
    }
    if (promo.usageLimit !== null && promo.currentUsage >= promo.usageLimit) {
      throw new AppError(409, 'PROMOTION_LIMIT_EXCEEDED', 'Promotional campaign usage limit reached.')
    }
    if (promo.budgetCapPaise !== null && promo.budgetSpentPaise + params.discountPaise > promo.budgetCapPaise) {
      throw new AppError(409, 'PROMOTION_BUDGET_EXCEEDED', 'Promotional campaign budget limit reached.')
    }

    await tx.promotionCampaign.update({
      where: { id: promo.id },
      data: {
        currentUsage: { increment: 1 },
        budgetSpentPaise: { increment: params.discountPaise },
      },
    })

    return tx.promotionRedemption.create({
      data: {
        campaignId: promo.id,
        bookingId: params.bookingId,
        customerId: params.customerId,
        discountAppliedPaise: params.discountPaise,
        status: 'APPLIED',
      },
    })
  }

  async handleBookingCancelledInTx(tx: Prisma.TransactionClient, bookingId: string) {
    const redemption = await tx.promotionRedemption.findUnique({
      where: { bookingId },
    })
    if (!redemption || redemption.status !== 'APPLIED') return null

    await tx.$queryRaw`SELECT id FROM promotion_campaigns WHERE id = ${redemption.campaignId}::uuid FOR UPDATE`
    const promo = await tx.promotionCampaign.findUnique({ where: { id: redemption.campaignId } })

    await tx.promotionRedemption.update({
      where: { id: redemption.id },
      data: { status: 'RELEASED' },
    })

    if (promo) {
      await tx.promotionCampaign.update({
        where: { id: promo.id },
        data: {
          currentUsage: Math.max(0, promo.currentUsage - 1),
          budgetSpentPaise: Math.max(0, promo.budgetSpentPaise - redemption.discountAppliedPaise),
        },
      })
    }

    return { released: true, campaignId: redemption.campaignId }
  }

  // ============================================================================
  // ADMIN MONITORING & MODERATION
  // ============================================================================

  async adminListPromotions(query: {
    status?: PromotionCampaignStatus
    ownerId?: string
    page: number
    limit: number
  }) {
    const where: Prisma.PromotionCampaignWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.ownerId ? { ownerId: query.ownerId } : {}),
    }
    const skip = (query.page - 1) * query.limit
    const [items, total] = await Promise.all([
      this.prisma.promotionCampaign.findMany({
        where,
        include: {
          owner: { select: { id: true, email: true, ownerProfile: { select: { businessName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.promotionCampaign.count({ where }),
    ])

    return {
      promotions: items.map((p) => ({
        ...serializePromotion(p),
        ownerEmail: p.owner.email,
        ownerBusinessName: p.owner.ownerProfile?.businessName ?? null,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async adminDisablePromotion(adminUserId: string, campaignId: string, reason: string) {
    const existing = await this.prisma.promotionCampaign.findUnique({ where: { id: campaignId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Promotional campaign not found.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.promotionCampaign.update({
        where: { id: campaignId },
        data: {
          status: PromotionCampaignStatus.DISABLED_BY_ADMIN,
          adminDisabledReason: reason,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'OWNER_PROMOTION_DISABLED',
          entityType: 'PROMOTION_CAMPAIGN',
          entityId: campaignId,
          reason,
          before: { status: existing.status },
          after: { status: record.status, adminDisabledReason: reason },
        },
        tx,
      )

      return record
    })

    return serializePromotion(updated)
  }
}
