import crypto from 'node:crypto'
import {
  BookingStatus,
  LoyaltyTransactionType,
  PaymentStatus,
  ReferralStatus,
  RiskSeverity,
  RiskSignalType,
  type Prisma,
  type PrismaClient,
  type ReferralProgramConfig,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import type { OperationalRiskService } from '../trust-ops/risk.service.js'
import type { LoyaltyService } from './loyalty.service.js'

export function serializeReferralConfig(cfg: ReferralProgramConfig) {
  return {
    id: cfg.id,
    isActive: cfg.isActive,
    referrerRewardType: cfg.referrerRewardType,
    referrerRewardValue: cfg.referrerRewardValue,
    referredRewardType: cfg.referredRewardType,
    referredRewardValue: cfg.referredRewardValue,
    minQualifyingBookingPaise: cfg.minQualifyingBookingPaise,
    qualifyingBookingStatus: cfg.qualifyingBookingStatus,
    requirePaidBooking: cfg.requirePaidBooking,
    maxReferralsPerCustomer: cfg.maxReferralsPerCustomer,
    referralExpiryDays: cfg.referralExpiryDays,
    rewardExpiryDays: cfg.rewardExpiryDays,
    startsAt: cfg.startsAt ? cfg.startsAt.toISOString() : null,
    expiresAt: cfg.expiresAt ? cfg.expiresAt.toISOString() : null,
    updatedAt: cfg.updatedAt.toISOString(),
  }
}

function generateReferralCodeCandidate(): string {
  const token = crypto.randomBytes(4).toString('hex').toUpperCase()
  return `PQ${token}`
}

export class ReferralService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly loyaltyService: LoyaltyService
  private readonly audit: AdminAuditService
  private readonly riskService?: OperationalRiskService
  private readonly emailService?: EmailService
  private readonly realtimeService?: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    loyaltyService: LoyaltyService
    audit: AdminAuditService
    riskService?: OperationalRiskService
    emailService?: EmailService
    realtimeService?: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.loyaltyService = deps.loyaltyService
    this.audit = deps.audit
    this.riskService = deps.riskService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  async getOrCreateConfig(tx?: Prisma.TransactionClient): Promise<ReferralProgramConfig> {
    const db = tx ?? this.prisma
    const existing = await db.referralProgramConfig.findUnique({
      where: { configKey: 'default' },
    })
    if (existing) return existing

    // Default INACTIVE with 0 rewards until Admin explicitly activates and configures the program
    return db.referralProgramConfig.upsert({
      where: { configKey: 'default' },
      update: {},
      create: {
        configKey: 'default',
        isActive: false,
        referrerRewardType: 'LOYALTY_POINTS',
        referrerRewardValue: 0,
        referredRewardType: 'LOYALTY_POINTS',
        referredRewardValue: 0,
        minQualifyingBookingPaise: 0,
        qualifyingBookingStatus: 'COMPLETED',
        requirePaidBooking: true,
        maxReferralsPerCustomer: 20,
        referralExpiryDays: 30,
        rewardExpiryDays: 90,
      },
    })
  }

  private isProgramCurrentlyOpen(cfg: ReferralProgramConfig, now = new Date()): boolean {
    if (!cfg.isActive) return false
    if (cfg.startsAt && now < cfg.startsAt) return false
    if (cfg.expiresAt && now > cfg.expiresAt) return false
    return true
  }

  async getOrCreateCustomerCode(customerId: string) {
    const existing = await this.prisma.referralCode.findUnique({
      where: { customerId },
    })
    if (existing) return existing

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = generateReferralCodeCandidate()
      try {
        return await this.prisma.referralCode.create({
          data: {
            customerId,
            code,
            isActive: true,
          },
        })
      } catch {
        // Retry on rare unique collision
      }
    }
    throw new AppError(500, 'INTERNAL_ERROR', 'Unable to provision referral code. Please retry.')
  }

  async getCustomerReferralDashboard(customerId: string) {
    const [programConfig, codeRecord, sentReferrals, receivedReferral] = await Promise.all([
      this.getOrCreateConfig(),
      this.getOrCreateCustomerCode(customerId),
      this.prisma.referralTransaction.findMany({
        where: { referrerUserId: customerId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          referred: { select: { id: true, email: true } },
        },
      }),
      this.prisma.referralTransaction.findUnique({
        where: { referredUserId: customerId },
        include: {
          referralCode: { select: { code: true } },
        },
      }),
    ])

    const shareUrl = `${this.config.PUBLIC_SITE_URL.replace(/\/$/, '')}/login?ref=${encodeURIComponent(codeRecord.code)}`

    const totalRewarded = sentReferrals.filter((r) => r.status === ReferralStatus.REWARDED).length
    const totalPointsEarned = sentReferrals
      .filter((r) => r.status === ReferralStatus.REWARDED)
      .reduce((acc, r) => acc + r.referrerRewardValue, 0)

    return {
      program: serializeReferralConfig(programConfig),
      referralCode: codeRecord.code,
      shareUrl,
      stats: {
        totalSignups: codeRecord.totalSignups,
        totalQualified: codeRecord.totalQualified,
        totalRewarded,
        totalPointsEarned,
        remainingQuota: Math.max(0, programConfig.maxReferralsPerCustomer - codeRecord.totalSignups),
      },
      referredBy: receivedReferral
        ? {
            code: receivedReferral.referralCode.code,
            status: receivedReferral.status,
            rewardValue: receivedReferral.referredRewardValue,
            rewardUnit: receivedReferral.rewardUnit,
            expiresAt: receivedReferral.expiresAt ? receivedReferral.expiresAt.toISOString() : null,
            rewardedAt: receivedReferral.rewardedAt ? receivedReferral.rewardedAt.toISOString() : null,
          }
        : null,
      recentReferrals: sentReferrals.map((r) => ({
        id: r.id,
        referredEmailMasked: r.referred.email.replace(/(^.).*(@.*$)/, '$1***$2'),
        status: r.status,
        referrerRewardValue: r.referrerRewardValue,
        rewardUnit: r.rewardUnit,
        qualifiedAt: r.qualifiedAt ? r.qualifiedAt.toISOString() : null,
        rewardedAt: r.rewardedAt ? r.rewardedAt.toISOString() : null,
        expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }

  async getCustomerReferralHistory(customerId: string, page: number, limit: number) {
    const skip = (page - 1) * limit
    const [items, total] = await Promise.all([
      this.prisma.referralTransaction.findMany({
        where: { referrerUserId: customerId },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          referred: { select: { email: true } },
        },
      }),
      this.prisma.referralTransaction.count({ where: { referrerUserId: customerId } }),
    ])

    return {
      referrals: items.map((r) => ({
        id: r.id,
        referredEmailMasked: r.referred.email.replace(/(^.).*(@.*$)/, '$1***$2'),
        status: r.status,
        referrerRewardValue: r.referrerRewardValue,
        referredRewardValue: r.referredRewardValue,
        rewardUnit: r.rewardUnit,
        qualifyingBookingId: r.qualifyingBookingId,
        qualifiedAt: r.qualifiedAt ? r.qualifiedAt.toISOString() : null,
        rewardedAt: r.rewardedAt ? r.rewardedAt.toISOString() : null,
        reversedAt: r.reversedAt ? r.reversedAt.toISOString() : null,
        expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }
  }

  async validateReferralCode(code: string, currentUserId?: string | null) {
    const normalized = code.trim().toUpperCase()
    const programConfig = await this.getOrCreateConfig()
    if (!this.isProgramCurrentlyOpen(programConfig)) {
      throw new AppError(
        400,
        'REFERRAL_PROGRAM_INACTIVE',
        'The referral program is not currently active.',
      )
    }

    const referralCode = await this.prisma.referralCode.findUnique({
      where: { code: normalized },
      include: { customer: { select: { id: true, accountStatus: true } } },
    })

    if (!referralCode || !referralCode.isActive || referralCode.customer.accountStatus !== 'ACTIVE') {
      throw new AppError(404, 'REFERRAL_INVALID', `Referral code "${normalized}" is invalid or inactive.`)
    }

    if (currentUserId && referralCode.customerId === currentUserId) {
      throw new AppError(400, 'REFERRAL_SELF_FORBIDDEN', 'You cannot use your own referral code.')
    }

    if (referralCode.totalSignups >= programConfig.maxReferralsPerCustomer) {
      throw new AppError(
        409,
        'REFERRAL_LIMIT_EXCEEDED',
        'This referral code has reached its maximum number of invitations.',
      )
    }

    return {
      valid: true,
      code: referralCode.code,
      referredRewardType: programConfig.referredRewardType,
      referredRewardValue: programConfig.referredRewardValue,
      minQualifyingBookingPaise: programConfig.minQualifyingBookingPaise,
      qualifyingBookingStatus: programConfig.qualifyingBookingStatus,
    }
  }

  /**
   * Attributes a newly registered customer to a referrer.
   * Never awards rewards upon account creation — strictly creates a PENDING ReferralTransaction
   * that unlocks only after the configured qualifying completed/paid booking.
   */
  async attributeNewCustomerSignup(params: {
    referredUserId: string
    referredEmail: string
    referralCode: string
  }) {
    const normalized = params.referralCode.trim().toUpperCase()
    const programConfig = await this.getOrCreateConfig()
    if (!this.isProgramCurrentlyOpen(programConfig)) {
      throw new AppError(400, 'REFERRAL_PROGRAM_INACTIVE', 'Referral program is not active.')
    }

    const codeRecord = await this.prisma.referralCode.findUnique({
      where: { code: normalized },
      include: { customer: { select: { id: true, email: true, accountStatus: true } } },
    })

    if (!codeRecord || !codeRecord.isActive || codeRecord.customer.accountStatus !== 'ACTIVE') {
      throw new AppError(404, 'REFERRAL_INVALID', 'Invalid referral code.')
    }

    // Strict self-referral prevention (same user ID or same normalized email alias base)
    if (
      codeRecord.customerId === params.referredUserId ||
      codeRecord.customer.email.toLowerCase() === params.referredEmail.toLowerCase()
    ) {
      await this.riskService?.raiseFlagIfThresholdMet({
        entityType: 'USER',
        entityId: params.referredUserId,
        userId: params.referredUserId,
        signalType: RiskSignalType.SUSPICIOUS_RESERVATION_PATTERN,
        severity: RiskSeverity.MEDIUM,
        score: 70,
        summary: 'Blocked self-referral attempt during registration.',
        details: { code: normalized, source: 'PHASE_8_REFERRAL_SELF' },
      })
      throw new AppError(400, 'REFERRAL_SELF_FORBIDDEN', 'Self-referrals are not permitted.')
    }

    // Prevent duplicate attribution for same referred customer
    const existingAttribution = await this.prisma.referralTransaction.findUnique({
      where: { referredUserId: params.referredUserId },
    })
    if (existingAttribution) {
      throw new AppError(
        409,
        'REFERRAL_ALREADY_ATTRIBUTED',
        'A referral attribution already exists for this account.',
      )
    }

    if (codeRecord.totalSignups >= programConfig.maxReferralsPerCustomer) {
      throw new AppError(
        409,
        'REFERRAL_LIMIT_EXCEEDED',
        'Referrer has reached the maximum referral limit.',
      )
    }

    const expiresAt = new Date(Date.now() + programConfig.referralExpiryDays * 24 * 60 * 60 * 1000)

    const txRecord = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM referral_codes WHERE id = ${codeRecord.id}::uuid FOR UPDATE`
      const freshCode = await tx.referralCode.findUniqueOrThrow({ where: { id: codeRecord.id } })
      if (freshCode.totalSignups >= programConfig.maxReferralsPerCustomer) {
        throw new AppError(409, 'REFERRAL_LIMIT_EXCEEDED', 'Referrer has reached the maximum referral limit.')
      }

      const created = await tx.referralTransaction.create({
        data: {
          referralCodeId: freshCode.id,
          referrerUserId: freshCode.customerId,
          referredUserId: params.referredUserId,
          status: ReferralStatus.PENDING,
          referrerRewardValue: programConfig.referrerRewardValue,
          referredRewardValue: programConfig.referredRewardValue,
          rewardUnit: 'POINTS',
          expiresAt,
        },
      })

      await tx.referralCode.update({
        where: { id: freshCode.id },
        data: { totalSignups: { increment: 1 } },
      })

      await tx.customerAcquisitionEvent.create({
        data: {
          userId: params.referredUserId,
          eventType: 'REFERRAL_SIGNUP',
          source: 'REFERRAL',
          metadataJson: { referralCode: freshCode.code, referralTransactionId: created.id },
        },
      })

      return created
    })

    // Velocity fraud check: >5 signups under same referrer in 24 hours flags admin for review
    const recentSignups = await this.prisma.referralTransaction.count({
      where: {
        referrerUserId: codeRecord.customerId,
        createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    })
    if (recentSignups >= 5) {
      await this.riskService?.raiseFlagIfThresholdMet({
        entityType: 'USER',
        entityId: codeRecord.customerId,
        userId: codeRecord.customerId,
        signalType: RiskSignalType.SUSPICIOUS_RESERVATION_PATTERN,
        severity: RiskSeverity.HIGH,
        score: 85,
        summary: `Referrer generated ${recentSignups} referral signups within 24 hours.`,
        details: { recentSignups, referralCode: codeRecord.code, source: 'PHASE_8_REFERRAL_VELOCITY' },
      })
    }

    return txRecord
  }

  /**
   * Evaluates whether a booking qualifies a PENDING referral and atomically awards both parties
   * using idempotent LoyaltyTransaction keys. Safe against duplicate webhook/completion calls.
   */
  async evaluateAndRewardQualifyingBooking(bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { id: true, email: true } },
      },
    })
    if (!booking) return null

    // Ignore failed, cancelled, or no-show bookings
    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.EXPIRED ||
      booking.status === BookingStatus.NO_SHOW ||
      booking.status === BookingStatus.PENDING_PAYMENT
    ) {
      return null
    }

    const referralTx = await this.prisma.referralTransaction.findUnique({
      where: { referredUserId: booking.customerId },
      include: {
        referrer: { select: { id: true, email: true } },
      },
    })

    if (!referralTx || referralTx.status !== ReferralStatus.PENDING) {
      return null
    }

    const programConfig = await this.getOrCreateConfig()
    const now = new Date()

    // Check expiry
    if (referralTx.expiresAt && now > referralTx.expiresAt) {
      await this.prisma.referralTransaction.update({
        where: { id: referralTx.id },
        data: { status: ReferralStatus.EXPIRED },
      })
      return null
    }

    // Check configured qualifying status (default COMPLETED)
    const statusSatisfied =
      programConfig.qualifyingBookingStatus === 'CONFIRMED'
        ? booking.status === BookingStatus.CONFIRMED ||
          booking.status === BookingStatus.ACTIVE ||
          booking.status === BookingStatus.COMPLETED
        : booking.status === BookingStatus.COMPLETED

    if (!statusSatisfied) return null

    // Check paid requirement
    if (programConfig.requirePaidBooking && booking.paymentStatus !== PaymentStatus.PAID) {
      return null
    }

    // Check minimum qualifying booking value
    if (booking.totalAmountPaise < programConfig.minQualifyingBookingPaise) {
      return null
    }

    // Fraud check: repeated failed bookings by referred customer before this booking
    const recentFailedOrCancelled = await this.prisma.booking.count({
      where: {
        customerId: booking.customerId,
        status: { in: [BookingStatus.CANCELLED, BookingStatus.NO_SHOW] },
        createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    })
    if (recentFailedOrCancelled >= 5) {
      await this.prisma.referralTransaction.update({
        where: { id: referralTx.id },
        data: {
          status: ReferralStatus.REJECTED_FRAUD,
          fraudFlagReason: `Abusive pattern detected: ${recentFailedOrCancelled} cancelled/no-show bookings within 7 days.`,
        },
      })
      await this.riskService?.raiseFlagIfThresholdMet({
        entityType: 'USER',
        entityId: booking.customerId,
        userId: booking.customerId,
        signalType: RiskSignalType.SUSPICIOUS_RESERVATION_PATTERN,
        severity: RiskSeverity.HIGH,
        score: 80,
        summary: `Referral reward rejected due to ${recentFailedOrCancelled} cancelled/no-show bookings in 7 days.`,
        details: { referralTransactionId: referralTx.id, bookingId },
      })
      return null
    }

    // Atomically lock referral row, transition to REWARDED, and credit both loyalty accounts idempotently
    const rewarded = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM referral_transactions WHERE id = ${referralTx.id}::uuid FOR UPDATE`
      const fresh = await tx.referralTransaction.findUniqueOrThrow({ where: { id: referralTx.id } })
      if (fresh.status !== ReferralStatus.PENDING) {
        return null
      }

      const referrerReward = fresh.referrerRewardValue
      const referredReward = fresh.referredRewardValue

      if (referrerReward > 0) {
        await this.loyaltyService.creditPointsInTx(tx, {
          customerId: fresh.referrerUserId,
          points: referrerReward,
          type: LoyaltyTransactionType.EARN,
          idempotencyKey: `referral:referrer:${fresh.id}`,
          description: `Referral reward earned (${referrerReward} points) for qualifying booking`,
          bookingId: booking.id,
          referralTransactionId: fresh.id,
          expiryDays: programConfig.rewardExpiryDays,
        })
      }

      if (referredReward > 0) {
        await this.loyaltyService.creditPointsInTx(tx, {
          customerId: fresh.referredUserId,
          points: referredReward,
          type: LoyaltyTransactionType.EARN,
          idempotencyKey: `referral:referred:${fresh.id}`,
          description: `Welcome referral reward earned (${referredReward} points) for completing your first qualifying booking`,
          bookingId: booking.id,
          referralTransactionId: fresh.id,
          expiryDays: programConfig.rewardExpiryDays,
        })
      }

      await tx.referralCode.update({
        where: { id: fresh.referralCodeId },
        data: { totalQualified: { increment: 1 } },
      })

      return tx.referralTransaction.update({
        where: { id: fresh.id },
        data: {
          qualifyingBookingId: booking.id,
          status: ReferralStatus.REWARDED,
          qualifiedAt: now,
          rewardedAt: now,
        },
      })
    })

    if (rewarded) {
      this.realtimeService?.emitGrowthEvent({
        userId: rewarded.referrerUserId,
        event: 'growth:referral_rewarded',
        payload: {
          referralTransactionId: rewarded.id,
          pointsAwarded: rewarded.referrerRewardValue,
        },
      })
      this.realtimeService?.emitGrowthEvent({
        userId: rewarded.referredUserId,
        event: 'growth:referral_rewarded',
        payload: {
          referralTransactionId: rewarded.id,
          pointsAwarded: rewarded.referredRewardValue,
        },
      })
      if (this.emailService) {
        await this.emailService.sendTrustOpsNotificationSafe({
          to: referralTx.referrer.email,
          eventType: 'GROWTH_REFERRAL_REWARDED',
          dedupeKey: `ref-reward:referrer:${rewarded.id}`,
          details: {
            subject: 'Your Parqorbit referral reward has been credited',
            heading: 'Referral Reward Unlocked',
            summary: `Your invited driver completed a qualifying booking. ${rewarded.referrerRewardValue} loyalty points have been added to your rewards account.`,
            reference: rewarded.id.slice(0, 8).toUpperCase(),
            status: 'REWARDED',
          },
        })
      }
    }

    return rewarded
  }

  /**
   * Reverses referral rewards if the qualifying booking is fully refunded.
   */
  async reverseReferralForRefundedBooking(bookingId: string) {
    const referralTx = await this.prisma.referralTransaction.findUnique({
      where: { qualifyingBookingId: bookingId },
    })
    if (!referralTx || referralTx.status !== ReferralStatus.REWARDED) {
      return null
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM referral_transactions WHERE id = ${referralTx.id}::uuid FOR UPDATE`
      const fresh = await tx.referralTransaction.findUniqueOrThrow({ where: { id: referralTx.id } })
      if (fresh.status !== ReferralStatus.REWARDED) return null

      if (fresh.referrerRewardValue > 0) {
        await this.loyaltyService.debitPointsInTx(tx, {
          customerId: fresh.referrerUserId,
          points: fresh.referrerRewardValue,
          type: LoyaltyTransactionType.REVERSE,
          idempotencyKey: `referral-reverse:referrer:${fresh.id}`,
          description: 'Referral reward reversed after qualifying booking refund',
          bookingId,
          referralTransactionId: fresh.id,
          strictBalanceCheck: false,
        })
      }

      if (fresh.referredRewardValue > 0) {
        await this.loyaltyService.debitPointsInTx(tx, {
          customerId: fresh.referredUserId,
          points: fresh.referredRewardValue,
          type: LoyaltyTransactionType.REVERSE,
          idempotencyKey: `referral-reverse:referred:${fresh.id}`,
          description: 'Welcome referral reward reversed after qualifying booking refund',
          bookingId,
          referralTransactionId: fresh.id,
          strictBalanceCheck: false,
        })
      }

      return tx.referralTransaction.update({
        where: { id: fresh.id },
        data: {
          status: ReferralStatus.REVERSED,
          reversedAt: new Date(),
        },
      })
    })
  }

  // ============================================================================
  // ADMIN CONTROLS
  // ============================================================================

  async adminGetReferrals(query: {
    status?: ReferralStatus
    referrerUserId?: string
    page: number
    limit: number
  }) {
    const config = await this.getOrCreateConfig()
    const where: Prisma.ReferralTransactionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.referrerUserId ? { referrerUserId: query.referrerUserId } : {}),
    }
    const skip = (query.page - 1) * query.limit

    const [items, total, statusGroups] = await Promise.all([
      this.prisma.referralTransaction.findMany({
        where,
        include: {
          referralCode: { select: { code: true } },
          referrer: { select: { id: true, email: true } },
          referred: { select: { id: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.referralTransaction.count({ where }),
      this.prisma.referralTransaction.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ])

    const countsByStatus: Record<string, number> = {}
    for (const row of statusGroups) {
      countsByStatus[row.status] = row._count._all
    }

    return {
      config: serializeReferralConfig(config),
      summary: {
        totalReferrals: Object.values(countsByStatus).reduce((a, b) => a + b, 0),
        countsByStatus,
      },
      referrals: items.map((r) => ({
        id: r.id,
        code: r.referralCode.code,
        referrerUserId: r.referrerUserId,
        referrerEmail: r.referrer.email,
        referredUserId: r.referredUserId,
        referredEmail: r.referred.email,
        qualifyingBookingId: r.qualifyingBookingId,
        status: r.status,
        referrerRewardValue: r.referrerRewardValue,
        referredRewardValue: r.referredRewardValue,
        rewardUnit: r.rewardUnit,
        fraudFlagReason: r.fraudFlagReason,
        qualifiedAt: r.qualifiedAt ? r.qualifiedAt.toISOString() : null,
        rewardedAt: r.rewardedAt ? r.rewardedAt.toISOString() : null,
        reversedAt: r.reversedAt ? r.reversedAt.toISOString() : null,
        expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async adminUpdateConfig(
    adminUserId: string,
    input: Partial<{
      isActive: boolean
      referrerRewardType: string
      referrerRewardValue: number
      referredRewardType: string
      referredRewardValue: number
      minQualifyingBookingPaise: number
      qualifyingBookingStatus: string
      requirePaidBooking: boolean
      maxReferralsPerCustomer: number
      referralExpiryDays: number
      rewardExpiryDays: number
      startsAt: string | null
      expiresAt: string | null
      reason: string
    }>,
  ) {
    const before = await this.getOrCreateConfig()

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.referralProgramConfig.update({
        where: { id: before.id },
        data: {
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.referrerRewardType !== undefined
            ? { referrerRewardType: input.referrerRewardType }
            : {}),
          ...(input.referrerRewardValue !== undefined
            ? { referrerRewardValue: input.referrerRewardValue }
            : {}),
          ...(input.referredRewardType !== undefined
            ? { referredRewardType: input.referredRewardType }
            : {}),
          ...(input.referredRewardValue !== undefined
            ? { referredRewardValue: input.referredRewardValue }
            : {}),
          ...(input.minQualifyingBookingPaise !== undefined
            ? { minQualifyingBookingPaise: input.minQualifyingBookingPaise }
            : {}),
          ...(input.qualifyingBookingStatus !== undefined
            ? { qualifyingBookingStatus: input.qualifyingBookingStatus }
            : {}),
          ...(input.requirePaidBooking !== undefined
            ? { requirePaidBooking: input.requirePaidBooking }
            : {}),
          ...(input.maxReferralsPerCustomer !== undefined
            ? { maxReferralsPerCustomer: input.maxReferralsPerCustomer }
            : {}),
          ...(input.referralExpiryDays !== undefined
            ? { referralExpiryDays: input.referralExpiryDays }
            : {}),
          ...(input.rewardExpiryDays !== undefined ? { rewardExpiryDays: input.rewardExpiryDays } : {}),
          ...(input.startsAt !== undefined
            ? { startsAt: input.startsAt ? new Date(input.startsAt) : null }
            : {}),
          ...(input.expiresAt !== undefined
            ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
            : {}),
          updatedByAdminId: adminUserId,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'REFERRAL_CONFIG_UPDATED',
          entityType: 'REFERRAL_PROGRAM_CONFIG',
          entityId: record.id,
          reason: input.reason,
          before: serializeReferralConfig(before),
          after: serializeReferralConfig(record),
        },
        tx,
      )

      return record
    })

    return serializeReferralConfig(updated)
  }
}
