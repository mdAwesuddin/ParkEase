import {
  LoyaltyTransactionType,
  type LoyaltyProgramConfig,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

export interface LoyaltyTierDefinition {
  name: string
  minLifetimePoints: number
  bonusMultiplierBps: number
  perks: string[]
}

function parseTiers(tiersJson: unknown): LoyaltyTierDefinition[] {
  if (!Array.isArray(tiersJson)) return []
  return tiersJson
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: typeof item.name === 'string' ? item.name : 'Member',
      minLifetimePoints:
        typeof item.minLifetimePoints === 'number' && Number.isFinite(item.minLifetimePoints)
          ? Math.max(0, Math.floor(item.minLifetimePoints))
          : 0,
      bonusMultiplierBps:
        typeof item.bonusMultiplierBps === 'number' && Number.isFinite(item.bonusMultiplierBps)
          ? Math.max(10000, Math.floor(item.bonusMultiplierBps))
          : 10000,
      perks: Array.isArray(item.perks)
        ? item.perks.filter((p): p is string => typeof p === 'string')
        : [],
    }))
    .sort((a, b) => a.minLifetimePoints - b.minLifetimePoints)
}

export function resolveTierForPoints(
  lifetimeEarnedPoints: number,
  tiers: LoyaltyTierDefinition[],
): LoyaltyTierDefinition {
  const defaultTier: LoyaltyTierDefinition = {
    name: 'Member',
    minLifetimePoints: 0,
    bonusMultiplierBps: 10000,
    perks: [],
  }
  let matched = defaultTier
  for (const tier of tiers) {
    if (lifetimeEarnedPoints >= tier.minLifetimePoints) {
      matched = tier
    }
  }
  return matched
}

export function serializeLoyaltyConfig(cfg: LoyaltyProgramConfig) {
  return {
    id: cfg.id,
    isActive: cfg.isActive,
    pointsPer100Inr: cfg.pointsPer100Inr,
    earnBasis: cfg.earnBasis,
    pointRedemptionValuePaise: cfg.pointRedemptionValuePaise,
    minPointsToRedeem: cfg.minPointsToRedeem,
    maxRedemptionPctBps: cfg.maxRedemptionPctBps,
    pointsExpiryDays: cfg.pointsExpiryDays,
    tiers: parseTiers(cfg.tiersJson),
    updatedAt: cfg.updatedAt.toISOString(),
    disclaimer:
      'Parqorbit loyalty points are non-withdrawable, non-transferable promotional rewards redeemable only on eligible future bookings.',
  }
}

export class LoyaltyService {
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

  async getOrCreateConfig(tx?: Prisma.TransactionClient): Promise<LoyaltyProgramConfig> {
    const db = tx ?? this.prisma
    const existing = await db.loyaltyProgramConfig.findUnique({
      where: { configKey: 'default' },
    })
    if (existing) return existing

    // Default INACTIVE with 0 earn/redemption values until Admin explicitly configures program
    return db.loyaltyProgramConfig.upsert({
      where: { configKey: 'default' },
      update: {},
      create: {
        configKey: 'default',
        isActive: false,
        pointsPer100Inr: 0,
        earnBasis: 'DISCOUNTED_AMOUNT',
        pointRedemptionValuePaise: 0,
        minPointsToRedeem: 100,
        maxRedemptionPctBps: 2000,
        pointsExpiryDays: 180,
        tiersJson: [],
      },
    })
  }

  async getOrCreateAccount(customerId: string, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma
    return db.loyaltyAccount.upsert({
      where: { customerId },
      update: {},
      create: {
        customerId,
        pointsBalance: 0,
        lifetimeEarnedPoints: 0,
        lifetimeRedeemedPoints: 0,
        currentTier: 'Member',
      },
    })
  }

  async getCustomerSummary(customerId: string) {
    const [config, account, recentTransactions] = await Promise.all([
      this.getOrCreateConfig(),
      this.getOrCreateAccount(customerId),
      this.prisma.loyaltyTransaction.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ])

    const tiers = parseTiers(config.tiersJson)
    const nextTier = tiers.find((t) => t.minLifetimePoints > account.lifetimeEarnedPoints) ?? null
    const estimatedRedemptionValuePaise =
      config.isActive && config.pointRedemptionValuePaise > 0
        ? account.pointsBalance * config.pointRedemptionValuePaise
        : 0

    return {
      program: serializeLoyaltyConfig(config),
      account: {
        id: account.id,
        customerId: account.customerId,
        pointsBalance: account.pointsBalance,
        lifetimeEarnedPoints: account.lifetimeEarnedPoints,
        lifetimeRedeemedPoints: account.lifetimeRedeemedPoints,
        currentTier: account.currentTier,
        nextTier: nextTier
          ? {
              name: nextTier.name,
              pointsNeeded: Math.max(0, nextTier.minLifetimePoints - account.lifetimeEarnedPoints),
              minLifetimePoints: nextTier.minLifetimePoints,
            }
          : null,
        estimatedRedemptionValuePaise,
        canRedeem:
          config.isActive &&
          config.pointRedemptionValuePaise > 0 &&
          account.pointsBalance >= config.minPointsToRedeem,
        nonCashNotice:
          'Points are promotional booking rewards only and cannot be withdrawn or transferred as cash.',
      },
      recentTransactions: recentTransactions.map((t) => ({
        id: t.id,
        type: t.type,
        pointsDelta: t.pointsDelta,
        balanceAfter: t.balanceAfter,
        bookingId: t.bookingId,
        referralTransactionId: t.referralTransactionId,
        description: t.description,
        expiresAt: t.expiresAt ? t.expiresAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
      })),
    }
  }

  async listCustomerTransactions(customerId: string, page: number, limit: number) {
    const skip = (page - 1) * limit
    const [items, total] = await Promise.all([
      this.prisma.loyaltyTransaction.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.loyaltyTransaction.count({ where: { customerId } }),
    ])

    return {
      transactions: items.map((t) => ({
        id: t.id,
        type: t.type,
        pointsDelta: t.pointsDelta,
        balanceAfter: t.balanceAfter,
        bookingId: t.bookingId,
        referralTransactionId: t.referralTransactionId,
        description: t.description,
        expiresAt: t.expiresAt ? t.expiresAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }
  }

  /**
   * Authoritative server-side calculation of how much discount (in paise) a requested point redemption yields.
   * Never trusts client-submitted discount values.
   */
  async evaluateRedemption(
    params: {
      customerId: string
      pointsToRedeem: number
      payableAmountPaise: number
    },
    tx?: Prisma.TransactionClient,
  ): Promise<{
    pointsRedeemed: number
    discountPaise: number
    pointValuePaise: number
    remainingBalance: number
  }> {
    const db = tx ?? this.prisma
    const config = await this.getOrCreateConfig(db)

    if (!config.isActive || config.pointRedemptionValuePaise <= 0) {
      throw new AppError(
        400,
        'LOYALTY_PROGRAM_INACTIVE',
        'Loyalty point redemption is not currently active.',
      )
    }

    if (!Number.isInteger(params.pointsToRedeem) || params.pointsToRedeem <= 0) {
      throw new AppError(400, 'LOYALTY_REDEMPTION_INVALID', 'Points to redeem must be a positive integer.')
    }

    if (params.pointsToRedeem < config.minPointsToRedeem) {
      throw new AppError(
        400,
        'LOYALTY_REDEMPTION_INVALID',
        `At least ${config.minPointsToRedeem} points are required to redeem.`,
      )
    }

    const account = await this.getOrCreateAccount(params.customerId, db)
    if (account.pointsBalance < params.pointsToRedeem) {
      throw new AppError(
        400,
        'LOYALTY_INSUFFICIENT_POINTS',
        `Insufficient loyalty balance (${account.pointsBalance} points available).`,
      )
    }

    const maxDiscountByPct = Math.floor((params.payableAmountPaise * config.maxRedemptionPctBps) / 10000)
    const maxCapPaise = Math.min(params.payableAmountPaise, maxDiscountByPct)
    const requestedDiscountPaise = params.pointsToRedeem * config.pointRedemptionValuePaise

    if (requestedDiscountPaise > maxCapPaise) {
      const maxAllowedPoints = Math.floor(maxCapPaise / config.pointRedemptionValuePaise)
      throw new AppError(
        400,
        'LOYALTY_REDEMPTION_INVALID',
        `You can redeem at most ${maxAllowedPoints} points (up to ${(config.maxRedemptionPctBps / 100).toFixed(0)}% of the booking amount).`,
      )
    }

    return {
      pointsRedeemed: params.pointsToRedeem,
      discountPaise: requestedDiscountPaise,
      pointValuePaise: config.pointRedemptionValuePaise,
      remainingBalance: account.pointsBalance - params.pointsToRedeem,
    }
  }

  /**
   * Atomically credits points (idempotent via idempotencyKey).
   */
  async creditPointsInTx(
    tx: Prisma.TransactionClient,
    params: {
      customerId: string
      points: number
      type: LoyaltyTransactionType
      idempotencyKey: string
      description: string
      bookingId?: string | null
      referralTransactionId?: string | null
      expiryDays?: number | null
    },
  ) {
    if (params.points <= 0) return null

    const existing = await tx.loyaltyTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    })
    if (existing) {
      return existing
    }

    const account = await this.getOrCreateAccount(params.customerId, tx)
    await tx.$queryRaw`SELECT id FROM loyalty_accounts WHERE id = ${account.id}::uuid FOR UPDATE`
    const fresh = await tx.loyaltyAccount.findUniqueOrThrow({ where: { id: account.id } })

    const config = await this.getOrCreateConfig(tx)
    const tiers = parseTiers(config.tiersJson)

    const nextBalance = fresh.pointsBalance + params.points
    const nextLifetimeEarned =
      params.type === LoyaltyTransactionType.EARN
        ? fresh.lifetimeEarnedPoints + params.points
        : fresh.lifetimeEarnedPoints
    const nextTier = resolveTierForPoints(nextLifetimeEarned, tiers)

    await tx.loyaltyAccount.update({
      where: { id: fresh.id },
      data: {
        pointsBalance: nextBalance,
        lifetimeEarnedPoints: nextLifetimeEarned,
        currentTier: nextTier.name,
      },
    })

    const expiresAt =
      params.type === LoyaltyTransactionType.EARN
        ? new Date(Date.now() + (params.expiryDays ?? config.pointsExpiryDays) * 24 * 60 * 60 * 1000)
        : null

    return tx.loyaltyTransaction.create({
      data: {
        accountId: fresh.id,
        customerId: params.customerId,
        bookingId: params.bookingId ?? null,
        referralTransactionId: params.referralTransactionId ?? null,
        type: params.type,
        pointsDelta: params.points,
        balanceAfter: nextBalance,
        idempotencyKey: params.idempotencyKey,
        description: params.description,
        expiresAt,
      },
    })
  }

  /**
   * Atomically debits points (used for redemption, reversal, expiry, or admin deduction).
   * Guarantees non-negative balance for REDEEM; clamps at 0 for REVERSE/EXPIRE.
   */
  async debitPointsInTx(
    tx: Prisma.TransactionClient,
    params: {
      customerId: string
      points: number
      type: LoyaltyTransactionType
      idempotencyKey: string
      description: string
      bookingId?: string | null
      referralTransactionId?: string | null
      strictBalanceCheck?: boolean
    },
  ) {
    if (params.points <= 0) return null

    const existing = await tx.loyaltyTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    })
    if (existing) {
      return existing
    }

    const account = await this.getOrCreateAccount(params.customerId, tx)
    await tx.$queryRaw`SELECT id FROM loyalty_accounts WHERE id = ${account.id}::uuid FOR UPDATE`
    const fresh = await tx.loyaltyAccount.findUniqueOrThrow({ where: { id: account.id } })

    if (params.strictBalanceCheck && fresh.pointsBalance < params.points) {
      throw new AppError(
        400,
        'LOYALTY_INSUFFICIENT_POINTS',
        `Insufficient loyalty balance (${fresh.pointsBalance} points available).`,
      )
    }

    const actualDebit = Math.min(fresh.pointsBalance, params.points)
    if (actualDebit <= 0) {
      return null
    }

    const nextBalance = fresh.pointsBalance - actualDebit
    const nextLifetimeRedeemed =
      params.type === LoyaltyTransactionType.REDEEM
        ? fresh.lifetimeRedeemedPoints + actualDebit
        : fresh.lifetimeRedeemedPoints

    await tx.loyaltyAccount.update({
      where: { id: fresh.id },
      data: {
        pointsBalance: nextBalance,
        lifetimeRedeemedPoints: nextLifetimeRedeemed,
      },
    })

    return tx.loyaltyTransaction.create({
      data: {
        accountId: fresh.id,
        customerId: params.customerId,
        bookingId: params.bookingId ?? null,
        referralTransactionId: params.referralTransactionId ?? null,
        type: params.type,
        pointsDelta: -actualDebit,
        balanceAfter: nextBalance,
        idempotencyKey: params.idempotencyKey,
        description: params.description,
      },
    })
  }

  /**
   * Redeems loyalty points atomically inside booking creation.
   */
  async redeemForBookingInTx(
    tx: Prisma.TransactionClient,
    params: {
      customerId: string
      bookingId: string
      pointsToRedeem: number
      payableAmountPaise: number
    },
  ) {
    const evaluated = await this.evaluateRedemption(
      {
        customerId: params.customerId,
        pointsToRedeem: params.pointsToRedeem,
        payableAmountPaise: params.payableAmountPaise,
      },
      tx,
    )

    await this.debitPointsInTx(tx, {
      customerId: params.customerId,
      points: evaluated.pointsRedeemed,
      type: LoyaltyTransactionType.REDEEM,
      idempotencyKey: `redeem:booking:${params.bookingId}`,
      description: `Redeemed ${evaluated.pointsRedeemed} points on booking discount (₹${(evaluated.discountPaise / 100).toFixed(2)})`,
      bookingId: params.bookingId,
      strictBalanceCheck: true,
    })

    return evaluated
  }

  /**
   * Awards loyalty points once a booking is completed and paid (idempotent by bookingId).
   */
  async awardPointsForCompletedBooking(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: {
          select: {
            id: true,
            email: true,
            customerProfile: { select: { promotionalAlertsEnabled: true, marketingEmailsEnabled: true } },
          },
        },
      },
    })

    if (!booking || booking.status !== 'COMPLETED' || booking.paymentStatus !== 'PAID') {
      return null
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const config = await this.getOrCreateConfig(tx)
      if (!config.isActive || config.pointsPer100Inr <= 0) {
        return null
      }

      const account = await this.getOrCreateAccount(booking.customerId, tx)
      const tiers = parseTiers(config.tiersJson)
      const currentTier = resolveTierForPoints(account.lifetimeEarnedPoints, tiers)

      const qualifyingPaise =
        config.earnBasis === 'ORIGINAL_AMOUNT'
          ? booking.baseAmountPaise + booking.additionalChargesPaise
          : booking.totalAmountPaise

      // 100 INR = 10000 paise
      const basePoints = Math.floor((qualifyingPaise * config.pointsPer100Inr) / 10000)
      const boostedPoints = Math.floor((basePoints * currentTier.bonusMultiplierBps) / 10000)
      if (boostedPoints <= 0) return null

      const txRecord = await this.creditPointsInTx(tx, {
        customerId: booking.customerId,
        points: boostedPoints,
        type: LoyaltyTransactionType.EARN,
        idempotencyKey: `earn:booking:${booking.id}`,
        description: `Earned ${boostedPoints} points for completed booking ${booking.bookingReference}`,
        bookingId: booking.id,
        expiryDays: config.pointsExpiryDays,
      })

      return { txRecord, boostedPoints, previousTier: account.currentTier }
    })

    if (result?.txRecord) {
      this.realtimeService?.emitGrowthEvent({
        userId: booking.customerId,
        event: 'growth:loyalty_earned',
        payload: {
          bookingId: booking.id,
          pointsEarned: result.boostedPoints,
          balanceAfter: result.txRecord.balanceAfter,
        },
      })
      if (this.emailService && (booking.customer.customerProfile?.promotionalAlertsEnabled ?? true)) {
        await this.emailService.sendTrustOpsNotificationSafe({
          to: booking.customer.email,
          eventType: 'GROWTH_LOYALTY_EARNED',
          dedupeKey: `loyalty-earn:${booking.id}`,
          details: {
            subject: `You earned ${result.boostedPoints} Parqorbit loyalty points`,
            heading: 'Loyalty Points Credited',
            summary: `You earned ${result.boostedPoints} promotional loyalty points from booking ${booking.bookingReference}. Your balance is now ${result.txRecord.balanceAfter} points.`,
            reference: booking.bookingReference,
            status: 'EARNED',
          },
        })
      }
    }

    return result?.txRecord ?? null
  }

  /**
   * Restores redeemed points if a booking is cancelled or hold expires before consumption.
   */
  async restoreRedeemedPointsOnCancelInTx(tx: Prisma.TransactionClient, bookingId: string) {
    const redeemTx = await tx.loyaltyTransaction.findUnique({
      where: { idempotencyKey: `redeem:booking:${bookingId}` },
    })
    if (!redeemTx || redeemTx.pointsDelta >= 0) return null

    const pointsToRestore = Math.abs(redeemTx.pointsDelta)
    return this.creditPointsInTx(tx, {
      customerId: redeemTx.customerId,
      points: pointsToRestore,
      type: LoyaltyTransactionType.REVERSE,
      idempotencyKey: `restore-redeem:booking:${bookingId}`,
      description: `Restored ${pointsToRestore} redeemed loyalty points after booking cancellation`,
      bookingId,
    })
  }

  /**
   * Reverses earned loyalty points when a booking is refunded.
   */
  async reverseEarnedPointsForBooking(bookingId: string, reason = 'Booking refunded') {
    const earnTx = await this.prisma.loyaltyTransaction.findUnique({
      where: { idempotencyKey: `earn:booking:${bookingId}` },
    })
    if (!earnTx || earnTx.pointsDelta <= 0) return null

    return this.prisma.$transaction(async (tx) => {
      return this.debitPointsInTx(tx, {
        customerId: earnTx.customerId,
        points: earnTx.pointsDelta,
        type: LoyaltyTransactionType.REVERSE,
        idempotencyKey: `reverse-earn:booking:${bookingId}`,
        description: `Reversed ${earnTx.pointsDelta} loyalty points (${reason})`,
        bookingId,
        strictBalanceCheck: false,
      })
    })
  }

  /**
   * Expires un-processed EARN lots whose expiresAt has passed.
   */
  async expireDuePoints(now = new Date()) {
    const dueLots = await this.prisma.loyaltyTransaction.findMany({
      where: {
        type: LoyaltyTransactionType.EARN,
        expiredProcessed: false,
        expiresAt: { lte: now },
      },
      orderBy: { expiresAt: 'asc' },
      take: 100,
    })

    let expiredCount = 0
    for (const lot of dueLots) {
      await this.prisma.$transaction(async (tx) => {
        const freshLot = await tx.loyaltyTransaction.findUnique({ where: { id: lot.id } })
        if (!freshLot || freshLot.expiredProcessed) return

        await tx.loyaltyTransaction.update({
          where: { id: lot.id },
          data: { expiredProcessed: true },
        })

        if (freshLot.pointsDelta > 0) {
          await this.debitPointsInTx(tx, {
            customerId: freshLot.customerId,
            points: freshLot.pointsDelta,
            type: LoyaltyTransactionType.EXPIRE,
            idempotencyKey: `expire:lot:${freshLot.id}`,
            description: `Expired ${freshLot.pointsDelta} loyalty points from ${freshLot.createdAt.toISOString().slice(0, 10)}`,
            strictBalanceCheck: false,
          })
          expiredCount += 1
        }
      })
    }

    return { processedLots: dueLots.length, expiredCount }
  }

  // ============================================================================
  // ADMIN CONTROLS
  // ============================================================================

  async adminGetLoyaltyOverview(page: number, limit: number) {
    const config = await this.getOrCreateConfig()
    const skip = (page - 1) * limit
    const [accounts, totalAccounts, aggregates] = await Promise.all([
      this.prisma.loyaltyAccount.findMany({
        include: {
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
        },
        orderBy: { pointsBalance: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.loyaltyAccount.count(),
      this.prisma.loyaltyAccount.aggregate({
        _sum: {
          pointsBalance: true,
          lifetimeEarnedPoints: true,
          lifetimeRedeemedPoints: true,
        },
      }),
    ])

    return {
      config: serializeLoyaltyConfig(config),
      totals: {
        enrolledCustomers: totalAccounts,
        outstandingPoints: aggregates._sum.pointsBalance ?? 0,
        lifetimeEarnedPoints: aggregates._sum.lifetimeEarnedPoints ?? 0,
        lifetimeRedeemedPoints: aggregates._sum.lifetimeRedeemedPoints ?? 0,
      },
      accounts: accounts.map((a) => ({
        id: a.id,
        customerId: a.customerId,
        customerEmail: a.customer.email,
        customerName: a.customer.customerProfile?.displayName ?? null,
        pointsBalance: a.pointsBalance,
        lifetimeEarnedPoints: a.lifetimeEarnedPoints,
        lifetimeRedeemedPoints: a.lifetimeRedeemedPoints,
        currentTier: a.currentTier,
        updatedAt: a.updatedAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total: totalAccounts,
        totalPages: Math.max(1, Math.ceil(totalAccounts / limit)),
      },
    }
  }

  async adminUpdateConfig(
    adminUserId: string,
    input: Partial<{
      isActive: boolean
      pointsPer100Inr: number
      earnBasis: string
      pointRedemptionValuePaise: number
      minPointsToRedeem: number
      maxRedemptionPctBps: number
      pointsExpiryDays: number
      tiers: LoyaltyTierDefinition[]
      reason: string
    }>,
  ) {
    const before = await this.getOrCreateConfig()

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.loyaltyProgramConfig.update({
        where: { id: before.id },
        data: {
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.pointsPer100Inr !== undefined ? { pointsPer100Inr: input.pointsPer100Inr } : {}),
          ...(input.earnBasis !== undefined ? { earnBasis: input.earnBasis } : {}),
          ...(input.pointRedemptionValuePaise !== undefined
            ? { pointRedemptionValuePaise: input.pointRedemptionValuePaise }
            : {}),
          ...(input.minPointsToRedeem !== undefined ? { minPointsToRedeem: input.minPointsToRedeem } : {}),
          ...(input.maxRedemptionPctBps !== undefined
            ? { maxRedemptionPctBps: input.maxRedemptionPctBps }
            : {}),
          ...(input.pointsExpiryDays !== undefined ? { pointsExpiryDays: input.pointsExpiryDays } : {}),
          ...(input.tiers !== undefined ? { tiersJson: input.tiers as unknown as Prisma.InputJsonValue } : {}),
          updatedByAdminId: adminUserId,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'LOYALTY_CONFIG_UPDATED',
          entityType: 'LOYALTY_PROGRAM_CONFIG',
          entityId: record.id,
          reason: input.reason,
          before: serializeLoyaltyConfig(before),
          after: serializeLoyaltyConfig(record),
        },
        tx,
      )

      return record
    })

    return serializeLoyaltyConfig(updated)
  }

  async adminAdjustCustomerPoints(
    adminUserId: string,
    input: { customerId: string; pointsDelta: number; reason: string },
  ) {
    const customer = await this.prisma.user.findUnique({ where: { id: input.customerId } })
    if (!customer) {
      throw new AppError(404, 'NOT_FOUND', 'Customer user not found.')
    }

    const txRecord = await this.prisma.$transaction(async (tx) => {
      const key = `admin-adjust:${adminUserId}:${input.customerId}:${Date.now()}`
      const ledgerTx =
        input.pointsDelta > 0
          ? await this.creditPointsInTx(tx, {
              customerId: input.customerId,
              points: input.pointsDelta,
              type: LoyaltyTransactionType.ADMIN_ADJUST,
              idempotencyKey: key,
              description: `Admin adjustment: ${input.reason}`,
            })
          : await this.debitPointsInTx(tx, {
              customerId: input.customerId,
              points: Math.abs(input.pointsDelta),
              type: LoyaltyTransactionType.ADMIN_ADJUST,
              idempotencyKey: key,
              description: `Admin adjustment: ${input.reason}`,
              strictBalanceCheck: true,
            })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'LOYALTY_POINTS_ADJUSTED',
          entityType: 'LOYALTY_ACCOUNT',
          entityId: input.customerId,
          reason: input.reason,
          after: {
            pointsDelta: input.pointsDelta,
            balanceAfter: ledgerTx?.balanceAfter ?? null,
          },
        },
        tx,
      )

      return ledgerTx
    })

    return txRecord
  }
}
