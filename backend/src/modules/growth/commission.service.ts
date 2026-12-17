import {
  CommissionBasis,
  CommissionType,
  type PaymentPolicy,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

export class CommissionService {
  private readonly prisma: PrismaClient
  private readonly audit: AdminAuditService

  constructor(deps: { prisma: PrismaClient; audit: AdminAuditService }) {
    this.prisma = deps.prisma
    this.audit = deps.audit
  }

  async listScopedCommissions() {
    const [configs, earningsSummary] = await Promise.all([
      this.prisma.platformCommissionConfig.findMany({
        include: {
          owner: {
            select: { id: true, email: true, ownerProfile: { select: { businessName: true } } },
          },
          subscriptionPlan: { select: { id: true, code: true, name: true } },
          listing: { select: { id: true, title: true, city: true } },
          configuredBy: { select: { id: true, email: true } },
        },
        orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.ownerEarningsLedger.aggregate({
        _sum: {
          grossAmountPaise: true,
          commissionAmountPaise: true,
          netEarningsPaise: true,
        },
        _count: { _all: true },
      }),
    ])

    return {
      defaultUnsetRatePercent: 0,
      commissionNote:
        'When no active rule applies, platform commission defaults to 0% (never invented). Changing a commission rule only affects future captured payments and never recalculates historical bookings.',
      financialImpact: {
        totalLedgerEntries: earningsSummary._count._all,
        totalGrossCapturedPaise: earningsSummary._sum.grossAmountPaise ?? 0,
        totalCommissionCollectedPaise: earningsSummary._sum.commissionAmountPaise ?? 0,
        totalOwnerNetEarningsPaise: earningsSummary._sum.netEarningsPaise ?? 0,
      },
      configs: configs.map((c) => ({
        id: c.id,
        name: c.name,
        isActive: c.isActive,
        commissionType: c.commissionType,
        commissionBasis: c.commissionBasis,
        percentageBps: c.percentageBps,
        percentageDisplay: c.percentageBps !== null ? c.percentageBps / 100 : 0,
        fixedAmountPaise: c.fixedAmountPaise,
        appliesToPolicy: c.appliesToPolicy,
        scope: c.listingId
          ? 'LISTING'
          : c.ownerId
            ? 'OWNER'
            : c.subscriptionPlanId
              ? 'SUBSCRIPTION_PLAN'
              : 'GLOBAL',
        ownerId: c.ownerId,
        ownerLabel: c.owner
          ? c.owner.ownerProfile?.businessName || c.owner.email
          : null,
        subscriptionPlanId: c.subscriptionPlanId,
        subscriptionPlanName: c.subscriptionPlan?.name ?? null,
        listingId: c.listingId,
        listingTitle: c.listing?.title ?? null,
        effectiveFrom: c.effectiveFrom.toISOString(),
        effectiveUntil: c.effectiveUntil ? c.effectiveUntil.toISOString() : null,
        configuredByEmail: c.configuredBy?.email ?? null,
        notes: c.notes,
        createdAt: c.createdAt.toISOString(),
      })),
    }
  }

  async createScopedCommission(
    adminUserId: string,
    input: {
      name: string
      commissionPercentBps: number
      fixedFeePaise: number
      appliesToPolicy?: PaymentPolicy | null
      ownerId?: string | null
      subscriptionPlanId?: string | null
      listingId?: string | null
      effectiveFrom?: string
      effectiveTo?: string | null
      isActive: boolean
      notes?: string | null
    },
  ) {
    if (input.ownerId) {
      const owner = await this.prisma.user.findUnique({ where: { id: input.ownerId } })
      if (!owner) throw new AppError(404, 'NOT_FOUND', 'Target owner user not found.')
    }
    if (input.subscriptionPlanId) {
      const plan = await this.prisma.subscriptionPlan.findUnique({
        where: { id: input.subscriptionPlanId },
      })
      if (!plan) throw new AppError(404, 'SUBSCRIPTION_PLAN_NOT_FOUND', 'Target subscription plan not found.')
    }
    if (input.listingId) {
      const listing = await this.prisma.parkingListing.findUnique({
        where: { id: input.listingId },
      })
      if (!listing) throw new AppError(404, 'NOT_FOUND', 'Target parking listing not found.')
    }

    const commissionType =
      input.commissionPercentBps === 0 && input.fixedFeePaise > 0
        ? CommissionType.FIXED
        : CommissionType.PERCENTAGE

    const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : new Date()
    const effectiveUntil = input.effectiveTo ? new Date(input.effectiveTo) : null
    if (effectiveUntil && effectiveUntil <= effectiveFrom) {
      throw new AppError(400, 'VALIDATION_ERROR', 'effectiveTo must be after effectiveFrom.')
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const record = await tx.platformCommissionConfig.create({
        data: {
          name: input.name,
          isActive: input.isActive,
          commissionType,
          commissionBasis: CommissionBasis.GROSS_BOOKING,
          percentageBps: input.commissionPercentBps,
          fixedAmountPaise: input.fixedFeePaise,
          appliesToPolicy: input.appliesToPolicy ?? null,
          ownerId: input.ownerId ?? null,
          subscriptionPlanId: input.subscriptionPlanId ?? null,
          listingId: input.listingId ?? null,
          effectiveFrom,
          effectiveUntil,
          configuredByAdminId: adminUserId,
          notes: input.notes ?? null,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'COMMISSION_RULE_CREATED',
          entityType: 'PLATFORM_COMMISSION_CONFIG',
          entityId: record.id,
          after: {
            name: record.name,
            percentageBps: record.percentageBps,
            fixedAmountPaise: record.fixedAmountPaise,
            ownerId: record.ownerId,
            subscriptionPlanId: record.subscriptionPlanId,
            listingId: record.listingId,
            isActive: record.isActive,
          },
        },
        tx,
      )

      return record
    })

    return created
  }

  async toggleCommissionActive(adminUserId: string, id: string, isActive: boolean, reason?: string) {
    const existing = await this.prisma.platformCommissionConfig.findUnique({ where: { id } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Commission configuration not found.')
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.platformCommissionConfig.update({
        where: { id },
        data: { isActive },
      })
      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: isActive ? 'COMMISSION_RULE_ACTIVATED' : 'COMMISSION_RULE_DEACTIVATED',
          entityType: 'PLATFORM_COMMISSION_CONFIG',
          entityId: id,
          reason,
          before: { isActive: existing.isActive },
          after: { isActive: updated.isActive },
        },
        tx,
      )
      return updated
    })
  }
}
