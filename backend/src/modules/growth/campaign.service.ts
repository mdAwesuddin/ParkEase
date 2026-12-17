import {
  AccountStatus,
  GrowthCampaignStatus,
  GrowthCampaignType,
  Role,
  type GrowthCampaign,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

export function serializeGrowthCampaign(
  c: GrowthCampaign & { linkedCoupon?: { id: string; code: string; name: string } | null },
) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    campaignType: c.campaignType,
    status: c.status,
    startsAt: c.startsAt.toISOString(),
    endsAt: c.endsAt.toISOString(),
    budgetCapPaise: c.budgetCapPaise,
    budgetSpentPaise: c.budgetSpentPaise,
    budgetUtilizationPercent:
      c.budgetCapPaise > 0
        ? Math.min(100, Number(((c.budgetSpentPaise / c.budgetCapPaise) * 100).toFixed(1)))
        : 0,
    targetAudience: c.targetAudienceJson,
    linkedCouponId: c.linkedCouponId,
    linkedCoupon: c.linkedCoupon ?? null,
    linkedConfig: c.linkedConfigJson,
    impressionsCount: c.impressionsCount,
    redemptionsCount: c.redemptionsCount,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  }
}

export class CampaignService {
  private readonly prisma: PrismaClient
  private readonly audit: AdminAuditService
  private readonly emailService?: EmailService
  private readonly realtimeService?: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    audit: AdminAuditService
    emailService?: EmailService
    realtimeService?: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.audit = deps.audit
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  async listPublicActiveCampaigns() {
    const now = new Date()
    const campaigns = await this.prisma.growthCampaign.findMany({
      where: {
        status: GrowthCampaignStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      include: {
        linkedCoupon: { select: { id: true, code: true, name: true } },
      },
      orderBy: { endsAt: 'asc' },
      take: 20,
    })

    return campaigns
      .filter((c) => c.budgetCapPaise === 0 || c.budgetSpentPaise < c.budgetCapPaise)
      .map(serializeGrowthCampaign)
  }

  async adminListCampaigns(query: {
    status?: GrowthCampaignStatus
    campaignType?: GrowthCampaignType
    page: number
    limit: number
  }) {
    const where: Prisma.GrowthCampaignWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.campaignType ? { campaignType: query.campaignType } : {}),
    }
    const skip = (query.page - 1) * query.limit

    const [items, total] = await Promise.all([
      this.prisma.growthCampaign.findMany({
        where,
        include: {
          linkedCoupon: { select: { id: true, code: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.growthCampaign.count({ where }),
    ])

    return {
      campaigns: items.map(serializeGrowthCampaign),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async adminCreateCampaign(
    adminUserId: string,
    input: {
      name: string
      description?: string | null
      campaignType: GrowthCampaignType
      startsAt: string
      endsAt: string
      budgetCapPaise: number
      targetAudience: Record<string, unknown>
      linkedCouponId?: string | null
      linkedConfig?: Record<string, unknown> | null
    },
  ) {
    if (input.linkedCouponId) {
      const coupon = await this.prisma.coupon.findUnique({ where: { id: input.linkedCouponId } })
      if (!coupon) throw new AppError(404, 'COUPON_NOT_FOUND', 'Linked coupon not found.')
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const record = await tx.growthCampaign.create({
        data: {
          name: input.name,
          description: input.description ?? null,
          campaignType: input.campaignType,
          status: GrowthCampaignStatus.DRAFT,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          budgetCapPaise: input.budgetCapPaise,
          targetAudienceJson: input.targetAudience as Prisma.InputJsonValue,
          linkedCouponId: input.linkedCouponId ?? null,
          linkedConfigJson: input.linkedConfig
            ? (input.linkedConfig as Prisma.InputJsonValue)
            : undefined,
          createdByAdminId: adminUserId,
        },
        include: {
          linkedCoupon: { select: { id: true, code: true, name: true } },
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'GROWTH_CAMPAIGN_CREATED',
          entityType: 'GROWTH_CAMPAIGN',
          entityId: record.id,
          after: serializeGrowthCampaign(record),
        },
        tx,
      )

      return record
    })

    return serializeGrowthCampaign(created)
  }

  async adminUpdateCampaign(
    adminUserId: string,
    campaignId: string,
    input: Partial<{
      name: string
      description: string | null
      startsAt: string
      endsAt: string
      budgetCapPaise: number
      targetAudience: Record<string, unknown>
      linkedCouponId: string | null
      linkedConfig: Record<string, unknown> | null
      reason: string
    }>,
  ) {
    const existing = await this.prisma.growthCampaign.findUnique({
      where: { id: campaignId },
      include: { linkedCoupon: { select: { id: true, code: true, name: true } } },
    })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Growth campaign not found.')

    if (
      input.budgetCapPaise !== undefined &&
      input.budgetCapPaise > 0 &&
      input.budgetCapPaise < existing.budgetSpentPaise
    ) {
      throw new AppError(
        400,
        'CAMPAIGN_BUDGET_EXCEEDED',
        'Campaign budget cap cannot be lower than already-spent budget.',
      )
    }

    const nextStart = input.startsAt ? new Date(input.startsAt) : existing.startsAt
    const nextEnd = input.endsAt ? new Date(input.endsAt) : existing.endsAt
    if (nextEnd <= nextStart) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Campaign end date must be after start date.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.growthCampaign.update({
        where: { id: campaignId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.startsAt !== undefined ? { startsAt: nextStart } : {}),
          ...(input.endsAt !== undefined ? { endsAt: nextEnd } : {}),
          ...(input.budgetCapPaise !== undefined ? { budgetCapPaise: input.budgetCapPaise } : {}),
          ...(input.targetAudience !== undefined
            ? { targetAudienceJson: input.targetAudience as Prisma.InputJsonValue }
            : {}),
          ...(input.linkedCouponId !== undefined ? { linkedCouponId: input.linkedCouponId } : {}),
          ...(input.linkedConfig !== undefined
            ? {
                linkedConfigJson: input.linkedConfig
                  ? (input.linkedConfig as Prisma.InputJsonValue)
                  : undefined,
              }
            : {}),
        },
        include: { linkedCoupon: { select: { id: true, code: true, name: true } } },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'GROWTH_CAMPAIGN_UPDATED',
          entityType: 'GROWTH_CAMPAIGN',
          entityId: campaignId,
          reason: input.reason,
          before: serializeGrowthCampaign(existing),
          after: serializeGrowthCampaign(record),
        },
        tx,
      )

      return record
    })

    return serializeGrowthCampaign(updated)
  }

  async adminTransitionCampaign(
    adminUserId: string,
    campaignId: string,
    input: {
      status: GrowthCampaignStatus
      notifyEligibleUsers: boolean
      reason?: string
    },
  ) {
    const existing = await this.prisma.growthCampaign.findUnique({
      where: { id: campaignId },
      include: { linkedCoupon: { select: { id: true, code: true, name: true } } },
    })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Growth campaign not found.')

    if (existing.status === GrowthCampaignStatus.ENDED) {
      throw new AppError(400, 'CAMPAIGN_INVALID_TRANSITION', 'Ended campaigns cannot be reactivated.')
    }
    if (existing.status === input.status) {
      throw new AppError(409, 'CAMPAIGN_INVALID_TRANSITION', `Campaign is already in status ${input.status}.`)
    }
    if (
      input.status === GrowthCampaignStatus.ACTIVE &&
      existing.budgetCapPaise > 0 &&
      existing.budgetSpentPaise >= existing.budgetCapPaise
    ) {
      throw new AppError(
        400,
        'CAMPAIGN_BUDGET_EXCEEDED',
        'Campaign budget has already been exhausted and cannot be activated.',
      )
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.growthCampaign.update({
        where: { id: campaignId },
        data: { status: input.status },
        include: { linkedCoupon: { select: { id: true, code: true, name: true } } },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: `GROWTH_CAMPAIGN_${input.status}`,
          entityType: 'GROWTH_CAMPAIGN',
          entityId: campaignId,
          reason: input.reason,
          before: { status: existing.status },
          after: { status: record.status },
        },
        tx,
      )

      return record
    })

    let notifiedCount = 0
    if (input.status === GrowthCampaignStatus.ACTIVE && input.notifyEligibleUsers) {
      notifiedCount = await this.notifyEligibleAudience(updated)
    }

    return {
      campaign: serializeGrowthCampaign(updated),
      notifiedCount,
    }
  }

  /**
   * Dispatches campaign announcement strictly to opted-in eligible users
   * (honoring CustomerProfile.marketingEmailsEnabled / OwnerProfile.campaignEmailsEnabled).
   */
  private async notifyEligibleAudience(
    campaign: GrowthCampaign & { linkedCoupon?: { id: string; code: string; name: string } | null },
  ): Promise<number> {
    if (!this.emailService) return 0

    const audience = (campaign.targetAudienceJson as Record<string, unknown> | null) ?? {}
    const roles = Array.isArray(audience.roles)
      ? audience.roles.filter((r): r is Role => r === Role.CUSTOMER || r === Role.OWNER)
      : [Role.CUSTOMER]

    const users = await this.prisma.user.findMany({
      where: {
        accountStatus: AccountStatus.ACTIVE,
        roles: { some: { role: { in: roles } } },
      },
      include: {
        customerProfile: { select: { marketingEmailsEnabled: true, promotionalAlertsEnabled: true } },
        ownerProfile: { select: { campaignEmailsEnabled: true } },
      },
      take: 200,
    })

    let sent = 0
    for (const user of users) {
      const customerOptIn =
        roles.includes(Role.CUSTOMER) && (user.customerProfile?.marketingEmailsEnabled ?? true)
      const ownerOptIn =
        roles.includes(Role.OWNER) && (user.ownerProfile?.campaignEmailsEnabled ?? true)

      if (!customerOptIn && !ownerOptIn) continue

      await this.emailService.sendTrustOpsNotificationSafe({
        to: user.email,
        eventType: 'GROWTH_CAMPAIGN_ANNOUNCEMENT',
        dedupeKey: `campaign:${campaign.id}:user:${user.id}`,
        details: {
          subject: `Parqorbit Offer: ${campaign.name}`,
          heading: campaign.name,
          summary:
            campaign.description ||
            (campaign.linkedCoupon
              ? `Use coupon code ${campaign.linkedCoupon.code} on your next eligible booking.`
              : 'A new promotional campaign is live on Parqorbit.'),
          reference: campaign.linkedCoupon?.code ?? campaign.id.slice(0, 8).toUpperCase(),
          status: campaign.status,
        },
      })
      this.realtimeService?.emitGrowthEvent({
        userId: user.id,
        event: 'growth:campaign_announced',
        payload: {
          campaignId: campaign.id,
          name: campaign.name,
          couponCode: campaign.linkedCoupon?.code ?? null,
        },
      })
      sent += 1
    }

    return sent
  }
}
