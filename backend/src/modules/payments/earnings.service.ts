import crypto from 'node:crypto'
import {
  BookingStatus,
  LinkedAccountStatus,
  OwnerSettlementStatus,
  OwnerTransferStatus,
  PaymentAttemptStatus,
  PaymentPolicy,
  PaymentProviderType,
  Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { PaymentGatewayProvider } from '../bookings/payment.provider.js'
import { formatPaise } from '../bookings/pricing.service.js'
import type { EmailService } from '../email/email.service.js'
import { isUuid } from '../parking/parking.validators.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import {
  calculateCommissionPaise,
  commissionConfigSchema,
  initiateOwnerTransferSchema,
  onboardLinkedAccountSchema,
  ownerFinanceQuerySchema,
} from './payment.validators.js'

type OwnerFinanceQuery = z.infer<typeof ownerFinanceQuerySchema>
type OnboardLinkedAccountInput = z.infer<typeof onboardLinkedAccountSchema>
type InitiateOwnerTransferInput = z.infer<typeof initiateOwnerTransferSchema>
type CommissionConfigInput = z.infer<typeof commissionConfigSchema>

function generateSettlementRef(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
  return `STL-${y}${m}${d}-${suffix}`
}

function mapProviderLinkedAccountStatus(raw: string): LinkedAccountStatus {
  const normalized = raw.toLowerCase()
  if (normalized === 'activated' || normalized === 'active') return LinkedAccountStatus.ACTIVE
  if (normalized === 'needs_clarification') return LinkedAccountStatus.NEEDS_CLARIFICATION
  if (normalized === 'suspended') return LinkedAccountStatus.SUSPENDED
  if (normalized === 'rejected') return LinkedAccountStatus.REJECTED
  return LinkedAccountStatus.PENDING_VERIFICATION
}

export class OwnerEarningsAndRouteService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    paymentProvider: PaymentGatewayProvider
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.paymentProvider = deps.paymentProvider
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  /**
   * Resolves the currently active commission rule (if any) with Phase 8 scoped precedence:
   * 1) Listing-specific override
   * 2) Owner-specific override
   * 3) Active Owner Subscription Plan override
   * 4) Global platform rule
   * Returns null when no authorized commission config is active (0% applied; never invents a rate).
   */
  async getActiveCommissionRule(
    tx: Prisma.TransactionClient | PrismaClient,
    policy: PaymentPolicy,
    at: Date = new Date(),
    scope?: { ownerId?: string; listingId?: string },
  ) {
    const baseWhere: Prisma.PlatformCommissionConfigWhereInput = {
      isActive: true,
      effectiveFrom: { lte: at },
      OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: at } }],
      AND: [{ OR: [{ appliesToPolicy: null }, { appliesToPolicy: policy }] }],
    }

    if (scope?.listingId) {
      const listingRule = await tx.platformCommissionConfig.findFirst({
        where: { ...baseWhere, listingId: scope.listingId },
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      })
      if (listingRule) return listingRule
    }

    if (scope?.ownerId) {
      const ownerRule = await tx.platformCommissionConfig.findFirst({
        where: { ...baseWhere, ownerId: scope.ownerId, listingId: null },
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
      })
      if (ownerRule) return ownerRule

      // Check owner's active subscription plan override
      const activeSub = await tx.ownerSubscription.findFirst({
        where: {
          ownerId: scope.ownerId,
          status: { in: ['ACTIVE', 'TRIALING'] },
        },
        select: { planId: true },
        orderBy: { createdAt: 'desc' },
      })
      if (activeSub) {
        const planRule = await tx.platformCommissionConfig.findFirst({
          where: {
            ...baseWhere,
            subscriptionPlanId: activeSub.planId,
            ownerId: null,
            listingId: null,
          },
          orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
        })
        if (planRule) return planRule
      }
    }

    return tx.platformCommissionConfig.findFirst({
      where: {
        ...baseWhere,
        ownerId: null,
        subscriptionPlanId: null,
        listingId: null,
      },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    })
  }

  /**
   * Idempotently records an auditable OwnerEarningsLedger entry once a payment is CAPTURED.
   */
  async recordCapturedPaymentEarningsInTx(
    tx: Prisma.TransactionClient,
    params: {
      paymentRecordId: string
      bookingId: string
      ownerId: string
      policy: PaymentPolicy
      grossAmountPaise: number
      baseAmountPaise: number
      gatewayFeePaise: number
      gatewayTaxPaise: number
      currency: string
      bookingCompleted: boolean
      now?: Date
    },
  ) {
    const existing = await tx.ownerEarningsLedger.findUnique({
      where: { paymentRecordId: params.paymentRecordId },
    })
    if (existing) {
      return existing
    }

    const now = params.now ?? new Date()
    const bookingRef = await tx.booking.findUnique({
      where: { id: params.bookingId },
      select: { listingId: true },
    })
    const rule = await this.getActiveCommissionRule(tx, params.policy, now, {
      ownerId: params.ownerId,
      listingId: bookingRef?.listingId,
    })
    const { commissionAmountPaise, commissionLabel } = calculateCommissionPaise({
      grossAmountPaise: params.grossAmountPaise,
      baseAmountPaise: params.baseAmountPaise,
      rule,
    })

    const netEarningsPaise = Math.max(
      0,
      params.grossAmountPaise - commissionAmountPaise - params.gatewayFeePaise - params.gatewayTaxPaise,
    )

    const routeEnabled = this.paymentProvider.isRouteEnabled()
    const settlementStatus = routeEnabled
      ? params.bookingCompleted
        ? OwnerSettlementStatus.PENDING
        : OwnerSettlementStatus.ON_HOLD
      : OwnerSettlementStatus.NOT_CONFIGURED
    const transferStatus = routeEnabled
      ? params.bookingCompleted
        ? OwnerTransferStatus.NOT_INITIATED
        : OwnerTransferStatus.PENDING_HOLD
      : OwnerTransferStatus.NOT_INITIATED

    return tx.ownerEarningsLedger.create({
      data: {
        bookingId: params.bookingId,
        paymentRecordId: params.paymentRecordId,
        ownerId: params.ownerId,
        currency: params.currency,
        grossAmountPaise: params.grossAmountPaise,
        commissionConfigId: rule?.id ?? null,
        commissionAmountPaise,
        commissionLabel,
        gatewayFeePaise: params.gatewayFeePaise,
        gatewayTaxPaise: params.gatewayTaxPaise,
        refundDeductionPaise: 0,
        netEarningsPaise,
        transferStatus,
        settlementStatus,
        eligibleForTransferAt: params.bookingCompleted ? now : null,
        notes: routeEnabled
          ? params.bookingCompleted
            ? 'Eligible for Razorpay Route transfer.'
            : 'Held until parking session completes and refund exposure is evaluated.'
          : 'Automatic settlement via Razorpay Route is not configured/activated in this environment.',
      },
    })
  }

  /**
   * Adjusts owner earnings ledger when a refund is confirmed PROCESSED.
   */
  async applyRefundDeductionInTx(
    tx: Prisma.TransactionClient,
    params: { paymentRecordId: string; refundAmountPaise: number },
  ) {
    const ledger = await tx.ownerEarningsLedger.findUnique({
      where: { paymentRecordId: params.paymentRecordId },
    })
    if (!ledger) return null

    const nextRefundDeduction = Math.min(
      ledger.grossAmountPaise,
      ledger.refundDeductionPaise + params.refundAmountPaise,
    )
    const nextNet = Math.max(
      0,
      ledger.grossAmountPaise -
        ledger.commissionAmountPaise -
        ledger.gatewayFeePaise -
        ledger.gatewayTaxPaise -
        nextRefundDeduction,
    )

    return tx.ownerEarningsLedger.update({
      where: { id: ledger.id },
      data: {
        refundDeductionPaise: nextRefundDeduction,
        netEarningsPaise: nextNet,
        ...(nextNet === 0 && ledger.transferStatus === OwnerTransferStatus.NOT_INITIATED
          ? {
              settlementStatus: OwnerSettlementStatus.REVERSED,
              transferStatus: OwnerTransferStatus.REVERSED,
            }
          : {}),
      },
    })
  }

  /**
   * Marks upfront earnings ledger entries eligible once a parking session completes.
   */
  async markBookingEarningsEligibleAfterCompletion(bookingId: string, now: Date = new Date()) {
    if (!this.paymentProvider.isRouteEnabled()) return
    await this.prisma.ownerEarningsLedger.updateMany({
      where: {
        bookingId,
        transferStatus: OwnerTransferStatus.PENDING_HOLD,
      },
      data: {
        transferStatus: OwnerTransferStatus.NOT_INITIATED,
        settlementStatus: OwnerSettlementStatus.PENDING,
        eligibleForTransferAt: now,
        notes: 'Parking session completed; earnings eligible for Razorpay Route transfer.',
      },
    })
  }

  // ============================================================================
  // OWNER EARNINGS & SETTLEMENTS QUERIES
  // ============================================================================

  async getOwnerEarnings(ownerId: string, query: OwnerFinanceQuery) {
    const skip = (query.page - 1) * query.limit
    const [entries, total, aggregate, linkedAccount, activeCommission] = await Promise.all([
      this.prisma.ownerEarningsLedger.findMany({
        where: { ownerId },
        include: {
          booking: {
            select: {
              id: true,
              bookingReference: true,
              status: true,
              listing: { select: { id: true, title: true } },
            },
          },
          paymentRecord: {
            select: {
              id: true,
              razorpayPaymentId: true,
              capturedAt: true,
              attemptStatus: true,
            },
          },
          settlements: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.ownerEarningsLedger.count({ where: { ownerId } }),
      this.prisma.ownerEarningsLedger.findMany({
        where: { ownerId },
        select: {
          grossAmountPaise: true,
          commissionAmountPaise: true,
          gatewayFeePaise: true,
          gatewayTaxPaise: true,
          refundDeductionPaise: true,
          netEarningsPaise: true,
          transferStatus: true,
          settlementStatus: true,
        },
      }),
      this.prisma.ownerLinkedAccount.findUnique({ where: { ownerId } }),
      this.getActiveCommissionRule(this.prisma, PaymentPolicy.BOTH),
    ])

    let grossCapturedPaise = 0
    let totalCommissionPaise = 0
    let totalGatewayFeesPaise = 0
    let totalRefundDeductionsPaise = 0
    let totalNetEarningsPaise = 0
    let pendingEarningsPaise = 0
    let transferredAmountPaise = 0
    let settledAmountPaise = 0

    for (const row of aggregate) {
      grossCapturedPaise += row.grossAmountPaise
      totalCommissionPaise += row.commissionAmountPaise
      totalGatewayFeesPaise += row.gatewayFeePaise + row.gatewayTaxPaise
      totalRefundDeductionsPaise += row.refundDeductionPaise
      totalNetEarningsPaise += row.netEarningsPaise

      if (row.settlementStatus === OwnerSettlementStatus.SETTLED) {
        settledAmountPaise += row.netEarningsPaise
        transferredAmountPaise += row.netEarningsPaise
      } else if (
        row.transferStatus === OwnerTransferStatus.CREATED ||
        row.transferStatus === OwnerTransferStatus.PROCESSED
      ) {
        transferredAmountPaise += row.netEarningsPaise
        pendingEarningsPaise += row.netEarningsPaise
      } else if (row.settlementStatus !== OwnerSettlementStatus.REVERSED) {
        pendingEarningsPaise += row.netEarningsPaise
      }
    }

    const routeEnabled = this.paymentProvider.isRouteEnabled()

    return {
      routeEnabled,
      routeStatusMessage: routeEnabled
        ? 'Razorpay Route is enabled for eligible linked accounts.'
        : 'Automatic payouts via Razorpay Route are not activated in this environment. Earnings are tracked in your auditable ledger as pending/not configured.',
      commissionConfigured: Boolean(activeCommission),
      commissionSummary: activeCommission
        ? activeCommission.commissionType === 'PERCENTAGE'
          ? `${activeCommission.name} (${((activeCommission.percentageBps ?? 0) / 100).toFixed(2)}%)`
          : `${activeCommission.name} (${formatPaise(activeCommission.fixedAmountPaise ?? 0, 'INR')})`
        : 'Not configured (0% applied until platform configures an authorized rate)',
      linkedAccount: linkedAccount
        ? {
            id: linkedAccount.id,
            razorpayAccountId: linkedAccount.razorpayAccountId,
            status: linkedAccount.status,
            legalBusinessName: linkedAccount.legalBusinessName,
            businessType: linkedAccount.businessType,
            statusReason: linkedAccount.statusReason,
            lastSyncedAt: linkedAccount.lastSyncedAt?.toISOString() ?? null,
          }
        : null,
      summary: {
        currency: 'INR',
        grossCapturedPaise,
        grossCapturedFormatted: formatPaise(grossCapturedPaise, 'INR'),
        totalCommissionPaise,
        totalCommissionFormatted: formatPaise(totalCommissionPaise, 'INR'),
        totalGatewayFeesPaise,
        totalGatewayFeesFormatted: formatPaise(totalGatewayFeesPaise, 'INR'),
        totalRefundDeductionsPaise,
        totalRefundDeductionsFormatted: formatPaise(totalRefundDeductionsPaise, 'INR'),
        netEarningsPaise: totalNetEarningsPaise,
        netEarningsFormatted: formatPaise(totalNetEarningsPaise, 'INR'),
        pendingEarningsPaise,
        pendingEarningsFormatted: formatPaise(pendingEarningsPaise, 'INR'),
        transferredAmountPaise,
        transferredAmountFormatted: formatPaise(transferredAmountPaise, 'INR'),
        settledAmountPaise,
        settledAmountFormatted: formatPaise(settledAmountPaise, 'INR'),
      },
      entries: entries.map((e) => ({
        id: e.id,
        bookingId: e.bookingId,
        bookingReference: e.booking.bookingReference,
        bookingStatus: e.booking.status,
        listingTitle: e.booking.listing.title,
        paymentRecordId: e.paymentRecordId,
        razorpayPaymentId: e.paymentRecord.razorpayPaymentId,
        grossAmountPaise: e.grossAmountPaise,
        grossFormatted: formatPaise(e.grossAmountPaise, e.currency),
        commissionAmountPaise: e.commissionAmountPaise,
        commissionFormatted: formatPaise(e.commissionAmountPaise, e.currency),
        commissionLabel: e.commissionLabel,
        gatewayFeePaise: e.gatewayFeePaise,
        gatewayTaxPaise: e.gatewayTaxPaise,
        refundDeductionPaise: e.refundDeductionPaise,
        netEarningsPaise: e.netEarningsPaise,
        netEarningsFormatted: formatPaise(e.netEarningsPaise, e.currency),
        transferStatus: e.transferStatus,
        settlementStatus: e.settlementStatus,
        eligibleForTransferAt: e.eligibleForTransferAt?.toISOString() ?? null,
        latestSettlement: e.settlements[0]
          ? {
              id: e.settlements[0].id,
              internalSettlementRef: e.settlements[0].internalSettlementRef,
              razorpayTransferId: e.settlements[0].razorpayTransferId,
              transferStatus: e.settlements[0].transferStatus,
              settlementStatus: e.settlements[0].settlementStatus,
              settledAt: e.settlements[0].settledAt?.toISOString() ?? null,
            }
          : null,
        notes: e.notes,
        createdAt: e.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async listOwnerSettlements(ownerId: string, query: OwnerFinanceQuery) {
    const skip = (query.page - 1) * query.limit
    const [items, total, linkedAccount] = await Promise.all([
      this.prisma.ownerSettlement.findMany({
        where: { ownerId },
        include: {
          booking: {
            select: {
              id: true,
              bookingReference: true,
              listing: { select: { title: true } },
            },
          },
          linkedAccount: { select: { razorpayAccountId: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.ownerSettlement.count({ where: { ownerId } }),
      this.prisma.ownerLinkedAccount.findUnique({ where: { ownerId } }),
    ])

    return {
      routeEnabled: this.paymentProvider.isRouteEnabled(),
      linkedAccount: linkedAccount
        ? {
            id: linkedAccount.id,
            razorpayAccountId: linkedAccount.razorpayAccountId,
            status: linkedAccount.status,
            legalBusinessName: linkedAccount.legalBusinessName,
            lastSyncedAt: linkedAccount.lastSyncedAt?.toISOString() ?? null,
          }
        : null,
      settlements: items.map((s) => ({
        id: s.id,
        internalSettlementRef: s.internalSettlementRef,
        bookingId: s.bookingId,
        bookingReference: s.booking.bookingReference,
        listingTitle: s.booking.listing.title,
        earningsLedgerId: s.earningsLedgerId,
        amountPaise: s.amountPaise,
        amountFormatted: formatPaise(s.amountPaise, s.currency),
        currency: s.currency,
        razorpayTransferId: s.razorpayTransferId,
        razorpaySettlementId: s.razorpaySettlementId,
        razorpayReversalId: s.razorpayReversalId,
        linkedAccountStatus: s.linkedAccount?.status ?? LinkedAccountStatus.NOT_STARTED,
        transferStatus: s.transferStatus,
        settlementStatus: s.settlementStatus,
        onHoldUntil: s.onHoldUntil?.toISOString() ?? null,
        settledAt: s.settledAt?.toISOString() ?? null,
        reversedAt: s.reversedAt?.toISOString() ?? null,
        failureReason: s.failureReason,
        createdAt: s.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getOwnerSettlementById(ownerId: string, settlementId: string) {
    if (!isUuid(settlementId)) {
      throw new AppError(404, 'NOT_FOUND', 'Settlement record not found.')
    }
    const s = await this.prisma.ownerSettlement.findFirst({
      where: { id: settlementId, ownerId },
      include: {
        booking: {
          select: {
            id: true,
            bookingReference: true,
            status: true,
            listing: { select: { title: true } },
          },
        },
        earningsLedger: true,
        linkedAccount: true,
      },
    })
    if (!s) {
      throw new AppError(404, 'NOT_FOUND', 'Settlement record not found.')
    }

    return {
      id: s.id,
      internalSettlementRef: s.internalSettlementRef,
      bookingId: s.bookingId,
      bookingReference: s.booking.bookingReference,
      listingTitle: s.booking.listing.title,
      amountPaise: s.amountPaise,
      amountFormatted: formatPaise(s.amountPaise, s.currency),
      currency: s.currency,
      razorpayTransferId: s.razorpayTransferId,
      razorpaySettlementId: s.razorpaySettlementId,
      razorpayReversalId: s.razorpayReversalId,
      transferStatus: s.transferStatus,
      settlementStatus: s.settlementStatus,
      onHoldUntil: s.onHoldUntil?.toISOString() ?? null,
      settledAt: s.settledAt?.toISOString() ?? null,
      reversedAt: s.reversedAt?.toISOString() ?? null,
      failureReason: s.failureReason,
      linkedAccount: s.linkedAccount
        ? {
            razorpayAccountId: s.linkedAccount.razorpayAccountId,
            status: s.linkedAccount.status,
            legalBusinessName: s.linkedAccount.legalBusinessName,
          }
        : null,
      earningsBreakdown: {
        grossAmountPaise: s.earningsLedger.grossAmountPaise,
        commissionAmountPaise: s.earningsLedger.commissionAmountPaise,
        commissionLabel: s.earningsLedger.commissionLabel,
        gatewayFeePaise: s.earningsLedger.gatewayFeePaise,
        gatewayTaxPaise: s.earningsLedger.gatewayTaxPaise,
        refundDeductionPaise: s.earningsLedger.refundDeductionPaise,
        netEarningsPaise: s.earningsLedger.netEarningsPaise,
      },
      createdAt: s.createdAt.toISOString(),
    }
  }

  // ============================================================================
  // RAZORPAY ROUTE LINKED ACCOUNT & TRANSFER MANAGEMENT (FEATURE-FLAGGED)
  // ============================================================================

  async onboardOwnerLinkedAccount(ownerId: string, input: OnboardLinkedAccountInput) {
    if (!this.paymentProvider.isRouteEnabled()) {
      throw new AppError(
        503,
        'ROUTE_NOT_ENABLED',
        'Razorpay Route is not activated for this merchant account. Automatic owner settlements are currently unavailable.',
      )
    }

    const owner = await this.prisma.user.findUnique({
      where: { id: ownerId },
      include: { ownerProfile: true },
    })
    if (!owner || !owner.ownerProfile) {
      throw new AppError(404, 'NOT_FOUND', 'Owner profile not found.')
    }

    const existing = await this.prisma.ownerLinkedAccount.findUnique({ where: { ownerId } })
    if (existing?.razorpayAccountId) {
      return this.syncOwnerLinkedAccount(ownerId)
    }

    const contactEmail = input.contactEmail ?? owner.email
    const createdAccount = await this.paymentProvider.createLinkedAccount({
      email: contactEmail,
      legalBusinessName: input.legalBusinessName,
      businessType: input.businessType,
      referenceId: `parqorbit_owner_${ownerId.slice(0, 12)}`,
    })

    const mappedStatus = mapProviderLinkedAccountStatus(createdAccount.status)

    const saved = await this.prisma.ownerLinkedAccount.upsert({
      where: { ownerId },
      update: {
        razorpayAccountId: createdAccount.id,
        status: mappedStatus,
        legalBusinessName: input.legalBusinessName,
        businessType: input.businessType,
        contactEmail,
        tncAccepted: input.tncAccepted,
        routeEnabledSnapshot: true,
        lastSyncedAt: new Date(),
      },
      create: {
        ownerId,
        provider: PaymentProviderType.RAZORPAY,
        razorpayAccountId: createdAccount.id,
        status: mappedStatus,
        legalBusinessName: input.legalBusinessName,
        businessType: input.businessType,
        contactEmail,
        tncAccepted: input.tncAccepted,
        routeEnabledSnapshot: true,
        lastSyncedAt: new Date(),
      },
    })

    await this.prisma.paymentAuditLog.create({
      data: {
        actorUserId: ownerId,
        actorRole: 'OWNER',
        action: 'ROUTE_LINKED_ACCOUNT_CREATED',
        entityType: 'OWNER_LINKED_ACCOUNT',
        entityId: saved.id,
        summary: `Razorpay Route linked account ${saved.razorpayAccountId} created (${saved.status}).`,
      },
    })

    return saved
  }

  async syncOwnerLinkedAccount(ownerId: string) {
    if (!this.paymentProvider.isRouteEnabled()) {
      throw new AppError(
        503,
        'ROUTE_NOT_ENABLED',
        'Razorpay Route is not activated for this merchant account.',
      )
    }

    const existing = await this.prisma.ownerLinkedAccount.findUnique({ where: { ownerId } })
    if (!existing || !existing.razorpayAccountId) {
      throw new AppError(404, 'NOT_FOUND', 'Owner has no linked Razorpay Route account yet.')
    }

    const remote = await this.paymentProvider.fetchLinkedAccount(existing.razorpayAccountId)
    const nextStatus = mapProviderLinkedAccountStatus(remote.status)

    return this.prisma.ownerLinkedAccount.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        lastSyncedAt: new Date(),
      },
    })
  }

  /**
   * Initiates a Razorpay Route transfer for an eligible OwnerEarningsLedger entry.
   * Enforces: Route enabled, linked account ACTIVE, payment CAPTURED, booking COMPLETED (unless explicitly held),
   * positive net earnings, and strict duplicate transfer prevention.
   */
  async initiateRouteTransferForLedger(
    actorUserId: string,
    earningsLedgerId: string,
    input: InitiateOwnerTransferInput = {},
  ) {
    if (!this.paymentProvider.isRouteEnabled()) {
      throw new AppError(
        503,
        'ROUTE_NOT_ENABLED',
        'Razorpay Route is disabled. Enable and activate Route before creating owner transfers.',
      )
    }
    if (!isUuid(earningsLedgerId)) {
      throw new AppError(404, 'NOT_FOUND', 'Earnings ledger entry not found.')
    }

    const ledger = await this.prisma.ownerEarningsLedger.findUnique({
      where: { id: earningsLedgerId },
      include: {
        booking: {
          include: {
            listing: { select: { title: true } },
          },
        },
        paymentRecord: true,
        owner: {
          select: { id: true, email: true, ownerLinkedAccount: true },
        },
        settlements: true,
      },
    })

    if (!ledger) {
      throw new AppError(404, 'NOT_FOUND', 'Earnings ledger entry not found.')
    }

    if (
      ledger.paymentRecord.attemptStatus !== PaymentAttemptStatus.CAPTURED ||
      !ledger.paymentRecord.razorpayPaymentId
    ) {
      throw new AppError(
        409,
        'PAYMENT_NOT_CAPTURED',
        'Cannot transfer earnings for a payment that is not verified CAPTURED.',
      )
    }

    // Duplicate transfer protection
    const existingActiveTransfer = ledger.settlements.find(
      (s) =>
        s.transferStatus === OwnerTransferStatus.CREATED ||
        s.transferStatus === OwnerTransferStatus.PROCESSED ||
        s.settlementStatus === OwnerSettlementStatus.SETTLED,
    )
    if (existingActiveTransfer) {
      return existingActiveTransfer
    }

    if (ledger.netEarningsPaise <= 0) {
      throw new AppError(
        409,
        'TRANSFER_FAILED',
        'Net owner earnings after deductions must be greater than zero to transfer.',
      )
    }

    const linkedAccount = ledger.owner.ownerLinkedAccount
    if (
      !linkedAccount ||
      !linkedAccount.razorpayAccountId ||
      linkedAccount.status !== LinkedAccountStatus.ACTIVE
    ) {
      throw new AppError(
        409,
        'LINKED_ACCOUNT_NOT_ACTIVE',
        `Owner linked account is not ACTIVE (current status: ${linkedAccount?.status ?? 'NOT_STARTED'}).`,
      )
    }

    // Settlement timing rule: for upfront bookings not yet completed, enforce settlement hold
    const bookingCompleted = ledger.booking.status === BookingStatus.COMPLETED
    const onHold = input.onHold ?? !bookingCompleted
    const onHoldUntilDate = onHold
      ? new Date(Date.now() + (input.onHoldHours ?? 24) * 60 * 60_000)
      : null

    let transferResult
    try {
      transferResult = await this.paymentProvider.createTransfer(
        ledger.paymentRecord.razorpayPaymentId,
        {
          linkedAccountId: linkedAccount.razorpayAccountId,
          amountPaise: ledger.netEarningsPaise,
          currency: ledger.currency,
          onHold,
          onHoldUntilEpochSeconds: onHoldUntilDate
            ? Math.floor(onHoldUntilDate.getTime() / 1000)
            : undefined,
          notes: {
            bookingRef: ledger.booking.bookingReference,
            ledgerId: ledger.id,
          },
        },
      )
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Razorpay transfer call failed.'
      const failedSettlement = await this.prisma.$transaction(async (tx) => {
        const failed = await tx.ownerSettlement.create({
          data: {
            internalSettlementRef: generateSettlementRef(),
            earningsLedgerId: ledger.id,
            ownerId: ledger.ownerId,
            linkedAccountId: linkedAccount.id,
            bookingId: ledger.bookingId,
            paymentRecordId: ledger.paymentRecordId,
            amountPaise: ledger.netEarningsPaise,
            currency: ledger.currency,
            transferStatus: OwnerTransferStatus.FAILED,
            settlementStatus: OwnerSettlementStatus.FAILED,
            failureReason: reason,
          },
        })
        await tx.ownerEarningsLedger.update({
          where: { id: ledger.id },
          data: {
            transferStatus: OwnerTransferStatus.FAILED,
            settlementStatus: OwnerSettlementStatus.FAILED,
            notes: `Route transfer failed: ${reason}`,
          },
        })
        await tx.paymentAuditLog.create({
          data: {
            actorUserId,
            actorRole: 'ADMIN',
            action: 'ROUTE_TRANSFER_FAILED',
            entityType: 'OWNER_SETTLEMENT',
            entityId: failed.id,
            bookingId: ledger.bookingId,
            paymentRecordId: ledger.paymentRecordId,
            summary: `Route transfer failed for ${ledger.booking.bookingReference}: ${reason}`,
          },
        })
        return failed
      })

      await this.emailService.sendPaymentNotificationSafe({
        to: ledger.owner.email,
        eventType: 'OWNER_TRANSFER_FAILED',
        details: {
          bookingReference: ledger.booking.bookingReference,
          listingTitle: ledger.booking.listing.title,
          amountFormatted: formatPaise(ledger.netEarningsPaise, ledger.currency),
          status: 'FAILED',
          reason,
        },
      })

      if (this.config.ADMIN_ALERT_EMAIL) {
        await this.emailService.sendPaymentNotificationSafe({
          to: this.config.ADMIN_ALERT_EMAIL,
          eventType: 'ADMIN_PAYMENT_EXCEPTION',
          details: {
            bookingReference: ledger.booking.bookingReference,
            amountFormatted: formatPaise(ledger.netEarningsPaise, ledger.currency),
            status: 'TRANSFER_FAILED',
            reason,
          },
        })
      }

      throw new AppError(502, 'TRANSFER_FAILED', `Razorpay Route transfer failed: ${reason}`, {
        settlementId: failedSettlement.id,
      })
    }

    // Never mark SETTLED merely because a transfer was created!
    const nextTransferStatus =
      transferResult.status === 'processed'
        ? OwnerTransferStatus.PROCESSED
        : OwnerTransferStatus.CREATED
    const nextSettlementStatus = onHold
      ? OwnerSettlementStatus.ON_HOLD
      : OwnerSettlementStatus.PENDING

    const settlement = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ownerSettlement.create({
        data: {
          internalSettlementRef: generateSettlementRef(),
          earningsLedgerId: ledger.id,
          ownerId: ledger.ownerId,
          linkedAccountId: linkedAccount.id,
          bookingId: ledger.bookingId,
          paymentRecordId: ledger.paymentRecordId,
          amountPaise: ledger.netEarningsPaise,
          currency: ledger.currency,
          razorpayTransferId: transferResult.id,
          razorpaySettlementId: transferResult.settlementId,
          transferStatus: nextTransferStatus,
          settlementStatus: nextSettlementStatus,
          onHoldUntil: onHoldUntilDate,
        },
      })

      await tx.ownerEarningsLedger.update({
        where: { id: ledger.id },
        data: {
          transferStatus: nextTransferStatus,
          settlementStatus: nextSettlementStatus,
          notes: `Route transfer ${transferResult.id} created (settlement ${nextSettlementStatus}).`,
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorUserId,
          actorRole: 'ADMIN',
          action: 'ROUTE_TRANSFER_CREATED',
          entityType: 'OWNER_SETTLEMENT',
          entityId: created.id,
          bookingId: ledger.bookingId,
          paymentRecordId: ledger.paymentRecordId,
          summary: `Created Route transfer ${transferResult.id} for ${formatPaise(ledger.netEarningsPaise, ledger.currency)}.`,
        },
      })

      return created
    })

    this.realtimeService.emitPaymentEvent({
      event: 'owner.transfer.updated',
      ownerId: ledger.ownerId,
      bookingId: ledger.bookingId,
      payload: {
        bookingId: ledger.bookingId,
        bookingReference: ledger.booking.bookingReference,
        settlementId: settlement.id,
        status: settlement.transferStatus,
        amountPaise: settlement.amountPaise,
        currency: settlement.currency,
        occurredAt: new Date().toISOString(),
      },
    })

    await this.emailService.sendPaymentNotificationSafe({
      to: ledger.owner.email,
      eventType: 'OWNER_TRANSFER_INITIATED',
      details: {
        bookingReference: ledger.booking.bookingReference,
        listingTitle: ledger.booking.listing.title,
        razorpayTransferId: settlement.razorpayTransferId,
        amountFormatted: formatPaise(settlement.amountPaise, settlement.currency),
        status: `${settlement.transferStatus} / Settlement ${settlement.settlementStatus}`,
      },
    })

    return settlement
  }

  // ============================================================================
  // ADMIN SETTLEMENTS & COMMISSION CONFIGURATION
  // ============================================================================

  async listAdminSettlements(query: OwnerFinanceQuery) {
    const skip = (query.page - 1) * query.limit
    const [settlements, total, ledgersCount, pendingLedgers] = await Promise.all([
      this.prisma.ownerSettlement.findMany({
        include: {
          booking: { select: { bookingReference: true, listing: { select: { title: true } } } },
          owner: {
            select: {
              id: true,
              email: true,
              ownerProfile: { select: { businessName: true } },
            },
          },
          linkedAccount: { select: { razorpayAccountId: true, status: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.ownerSettlement.count(),
      this.prisma.ownerEarningsLedger.count(),
      this.prisma.ownerEarningsLedger.findMany({
        where: {
          transferStatus: { in: [OwnerTransferStatus.NOT_INITIATED, OwnerTransferStatus.PENDING_HOLD] },
          netEarningsPaise: { gt: 0 },
        },
        include: {
          booking: { select: { bookingReference: true, status: true, listing: { select: { title: true } } } },
          owner: {
            select: {
              id: true,
              email: true,
              ownerLinkedAccount: { select: { status: true, razorpayAccountId: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ])

    return {
      routeEnabled: this.paymentProvider.isRouteEnabled(),
      totalLedgerEntries: ledgersCount,
      pendingEarnings: pendingLedgers.map((l) => ({
        earningsLedgerId: l.id,
        bookingId: l.bookingId,
        bookingReference: l.booking.bookingReference,
        bookingStatus: l.booking.status,
        listingTitle: l.booking.listing.title,
        ownerId: l.ownerId,
        ownerEmail: l.owner.email,
        linkedAccountStatus: l.owner.ownerLinkedAccount?.status ?? LinkedAccountStatus.NOT_STARTED,
        grossAmountPaise: l.grossAmountPaise,
        commissionAmountPaise: l.commissionAmountPaise,
        netEarningsPaise: l.netEarningsPaise,
        netEarningsFormatted: formatPaise(l.netEarningsPaise, l.currency),
        transferStatus: l.transferStatus,
        settlementStatus: l.settlementStatus,
        createdAt: l.createdAt.toISOString(),
      })),
      settlements: settlements.map((s) => ({
        id: s.id,
        internalSettlementRef: s.internalSettlementRef,
        earningsLedgerId: s.earningsLedgerId,
        bookingId: s.bookingId,
        bookingReference: s.booking.bookingReference,
        listingTitle: s.booking.listing.title,
        ownerEmail: s.owner.email,
        ownerBusinessName: s.owner.ownerProfile?.businessName ?? null,
        amountPaise: s.amountPaise,
        amountFormatted: formatPaise(s.amountPaise, s.currency),
        currency: s.currency,
        razorpayTransferId: s.razorpayTransferId,
        razorpaySettlementId: s.razorpaySettlementId,
        razorpayReversalId: s.razorpayReversalId,
        linkedAccountStatus: s.linkedAccount?.status ?? LinkedAccountStatus.NOT_STARTED,
        transferStatus: s.transferStatus,
        settlementStatus: s.settlementStatus,
        settledAt: s.settledAt?.toISOString() ?? null,
        failureReason: s.failureReason,
        createdAt: s.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async listCommissionConfigs() {
    return this.prisma.platformCommissionConfig.findMany({
      orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
    })
  }

  async createCommissionConfig(adminUserId: string, input: CommissionConfigInput) {
    const created = await this.prisma.platformCommissionConfig.create({
      data: {
        name: input.name,
        isActive: input.isActive,
        commissionType: input.commissionType,
        commissionBasis: input.commissionBasis,
        percentageBps: input.percentageBps ?? null,
        fixedAmountPaise: input.fixedAmountPaise ?? null,
        effectiveFrom: input.effectiveFrom,
        effectiveUntil: input.effectiveUntil ?? null,
        appliesToPolicy: input.appliesToPolicy ?? null,
        configuredByAdminId: adminUserId,
        notes: input.notes ?? null,
      },
    })

    await this.prisma.paymentAuditLog.create({
      data: {
        actorUserId: adminUserId,
        actorRole: 'ADMIN',
        action: 'COMMISSION_CONFIG_CREATED',
        entityType: 'PLATFORM_COMMISSION_CONFIG',
        entityId: created.id,
        summary: `Commission config "${created.name}" created (active=${created.isActive}).`,
      },
    })

    return created
  }
}
