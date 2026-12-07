import {
  OwnerSettlementStatus,
  OwnerTransferStatus,
  PaymentAttemptStatus,
  PaymentProviderType,
  ReconciliationStatus,
  RefundStatus,
  WebhookProcessingStatus,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { PaymentGatewayProvider } from '../bookings/payment.provider.js'
import { formatPaise } from '../bookings/pricing.service.js'
import type { EmailService } from '../email/email.service.js'
import { isUuid } from '../parking/parking.validators.js'
import type { PaymentService } from './payment.service.js'
import { adminReconciliationQuerySchema } from './payment.validators.js'
import type { RefundService } from './refund.service.js'
import type { PaymentWebhookService } from './webhook.service.js'

type AdminReconciliationQuery = z.infer<typeof adminReconciliationQuerySchema>

export class PaymentReconciliationService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly paymentService: PaymentService
  private readonly refundService: RefundService
  private readonly webhookService: PaymentWebhookService
  private readonly emailService: EmailService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    paymentProvider: PaymentGatewayProvider
    paymentService: PaymentService
    refundService: RefundService
    webhookService: PaymentWebhookService
    emailService: EmailService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.paymentProvider = deps.paymentProvider
    this.paymentService = deps.paymentService
    this.refundService = deps.refundService
    this.webhookService = deps.webhookService
    this.emailService = deps.emailService
  }

  /**
   * Targeted authoritative reconciliation of a single PaymentRecord against Razorpay.
   * Safe: never invents captures, never downgrades captured payments, logs every discrepancy.
   */
  async reconcilePaymentRecord(
    paymentRecordId: string,
    options: { triggerSource: 'SCHEDULED' | 'ADMIN_MANUAL' | 'WEBHOOK_RECOVERY'; actorUserId?: string | null },
  ) {
    if (!isUuid(paymentRecordId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }

    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Payments are disabled; provider reconciliation cannot query Razorpay.',
      )
    }

    const record = await this.prisma.paymentRecord.findUnique({
      where: { id: paymentRecordId },
      include: { booking: { select: { id: true, bookingReference: true } } },
    })
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }

    const previousState = record.attemptStatus
    const now = new Date()

    if (record.provider !== PaymentProviderType.RAZORPAY || (!record.razorpayOrderId && !record.razorpayPaymentId)) {
      return this.prisma.paymentReconciliationRecord.create({
        data: {
          paymentRecordId: record.id,
          bookingId: record.bookingId,
          triggerSource: options.triggerSource,
          triggeredByUserId: options.actorUserId ?? null,
          previousState,
          providerState: 'NON_RAZORPAY',
          resultingState: previousState,
          status: ReconciliationStatus.MATCHED,
          resolutionAction: 'No external Razorpay reference to reconcile.',
        },
      })
    }

    try {
      let remotePayment = record.razorpayPaymentId
        ? await this.paymentProvider.fetchPayment(record.razorpayPaymentId)
        : null

      if (!remotePayment && record.razorpayOrderId) {
        const orderPayments = await this.paymentProvider.fetchOrderPayments(record.razorpayOrderId)
        remotePayment =
          orderPayments.find((p) => p.status === 'captured' || p.captured) ??
          orderPayments.find((p) => p.status === 'authorized') ??
          orderPayments[0] ??
          null
      }

      if (!remotePayment) {
        await this.prisma.paymentRecord.update({
          where: { id: record.id },
          data: { lastReconciledAt: now },
        })
        return this.prisma.paymentReconciliationRecord.create({
          data: {
            paymentRecordId: record.id,
            bookingId: record.bookingId,
            triggerSource: options.triggerSource,
            triggeredByUserId: options.actorUserId ?? null,
            previousState,
            providerState: 'NO_PAYMENT_ATTEMPT',
            resultingState: previousState,
            status: ReconciliationStatus.MATCHED,
            resolutionAction: 'Order has no payment attempt on Razorpay yet.',
          },
        })
      }

      // Check amount/currency discrepancy
      if (remotePayment.amount !== record.amountPaise || remotePayment.currency.toUpperCase() !== record.currency.toUpperCase()) {
        const exc = await this.prisma.paymentReconciliationRecord.create({
          data: {
            paymentRecordId: record.id,
            bookingId: record.bookingId,
            triggerSource: options.triggerSource,
            triggeredByUserId: options.actorUserId ?? null,
            previousState,
            providerState: `${remotePayment.status}:${remotePayment.amount}:${remotePayment.currency}`,
            resultingState: 'REQUIRES_REVIEW',
            status: ReconciliationStatus.EXCEPTION,
            discrepancyCode: 'AMOUNT_OR_CURRENCY_MISMATCH',
            discrepancyDetails: `Provider reported ${remotePayment.amount} ${remotePayment.currency} vs internal ${record.amountPaise} ${record.currency}.`,
            resolutionAction: 'Flagged for administrative review.',
          },
        })
        await this.notifyAdminException(record.booking.bookingReference, record.amountPaise, record.currency, exc.discrepancyDetails ?? '')
        return exc
      }

      let resultingState: string = previousState
      let reconStatus: ReconciliationStatus = ReconciliationStatus.MATCHED
      let resolutionAction = 'Internal record matches Razorpay authoritative state.'
      let discrepancyCode: string | null = null

      if (remotePayment.status === 'captured' || remotePayment.captured) {
        if (
          previousState !== PaymentAttemptStatus.CAPTURED &&
          previousState !== PaymentAttemptStatus.REFUND_PENDING &&
          previousState !== PaymentAttemptStatus.PARTIALLY_REFUNDED &&
          previousState !== PaymentAttemptStatus.REFUNDED
        ) {
          const finalized = await this.paymentService.finalizeCapturedPayment({
            paymentRecordId: record.id,
            remotePayment,
            source: 'RECONCILIATION',
          })
          resultingState = finalized.unfulfillableCapacity
            ? 'REQUIRES_REVIEW'
            : PaymentAttemptStatus.CAPTURED
          reconStatus = finalized.unfulfillableCapacity
            ? ReconciliationStatus.EXCEPTION
            : ReconciliationStatus.RESOLVED
          discrepancyCode = finalized.unfulfillableCapacity
            ? 'UNFULFILLABLE_EXPIRED_HOLD'
            : 'MISSED_CAPTURE_SYNC'
          resolutionAction = finalized.unfulfillableCapacity
            ? 'Captured after hold expired with no capacity; automatic refund workflow triggered.'
            : 'Synchronized missed Razorpay capture and finalized booking/obligation.'
        }
      } else if (remotePayment.status === 'authorized') {
        if (this.paymentProvider.isAutoCapture()) {
          try {
            const captured = await this.paymentProvider.capturePayment(
              remotePayment.id,
              record.amountPaise,
              record.currency,
            )
            if (captured.status === 'captured' || captured.captured) {
              await this.paymentService.finalizeCapturedPayment({
                paymentRecordId: record.id,
                remotePayment: captured,
                source: 'RECONCILIATION',
              })
              resultingState = PaymentAttemptStatus.CAPTURED
              reconStatus = ReconciliationStatus.RESOLVED
              discrepancyCode = 'AUTHORIZED_CAPTURED_BY_RECONCILE'
              resolutionAction = 'Captured authorized payment and finalized booking.'
            }
          } catch {
            await this.paymentService.markPaymentAuthorized({
              paymentRecordId: record.id,
              remotePayment,
              source: 'RECONCILIATION',
            })
            resultingState = PaymentAttemptStatus.AUTHORIZED
            reconStatus = ReconciliationStatus.RETRY_PENDING
            resolutionAction = 'Payment remains authorized; scheduled retry.'
          }
        } else {
          await this.paymentService.markPaymentAuthorized({
            paymentRecordId: record.id,
            remotePayment,
            source: 'RECONCILIATION',
          })
          resultingState = PaymentAttemptStatus.AUTHORIZED
        }
      } else if (remotePayment.status === 'failed') {
        // Safe non-regression: never downgrade CAPTURED to FAILED
        if (
          previousState !== PaymentAttemptStatus.CAPTURED &&
          previousState !== PaymentAttemptStatus.REFUNDED &&
          previousState !== PaymentAttemptStatus.PARTIALLY_REFUNDED &&
          previousState !== PaymentAttemptStatus.REFUND_PENDING
        ) {
          await this.paymentService.markPaymentFailed({
            paymentRecordId: record.id,
            razorpayPaymentId: remotePayment.id,
            failureReason: remotePayment.errorDescription ?? 'Reconciled as failed from Razorpay.',
            source: 'RECONCILIATION',
          })
          resultingState = PaymentAttemptStatus.FAILED
          reconStatus = ReconciliationStatus.RESOLVED
          discrepancyCode = 'STALE_PENDING_FAILED'
          resolutionAction = 'Marked stale pending payment as FAILED per Razorpay state.'
        }
      }

      await this.prisma.paymentRecord.update({
        where: { id: record.id },
        data: { lastReconciledAt: now },
      })

      return this.prisma.paymentReconciliationRecord.create({
        data: {
          paymentRecordId: record.id,
          bookingId: record.bookingId,
          triggerSource: options.triggerSource,
          triggeredByUserId: options.actorUserId ?? null,
          previousState,
          providerState: remotePayment.status,
          resultingState,
          status: reconStatus,
          discrepancyCode,
          resolutionAction,
          nextRetryAt:
            reconStatus === ReconciliationStatus.RETRY_PENDING
              ? new Date(now.getTime() + 5 * 60_000)
              : null,
        },
      })
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Reconciliation API lookup failed.'
      return this.prisma.paymentReconciliationRecord.create({
        data: {
          paymentRecordId: record.id,
          bookingId: record.bookingId,
          triggerSource: options.triggerSource,
          triggeredByUserId: options.actorUserId ?? null,
          previousState,
          providerState: 'LOOKUP_ERROR',
          resultingState: previousState,
          status: ReconciliationStatus.RETRY_PENDING,
          discrepancyCode: 'PROVIDER_LOOKUP_ERROR',
          discrepancyDetails: errMsg,
          retryCount: 1,
          nextRetryAt: new Date(now.getTime() + 5 * 60_000),
        },
      })
    }
  }

  /**
   * Reconciles a pending refund against Razorpay API.
   */
  async reconcilePendingRefund(
    refundId: string,
    triggerSource: 'SCHEDULED' | 'ADMIN_MANUAL',
    actorUserId?: string | null,
  ) {
    const refund = await this.prisma.paymentRefund.findUnique({
      where: { id: refundId },
      include: { paymentRecord: { select: { razorpayPaymentId: true } } },
    })
    if (!refund || !refund.razorpayRefundId || !refund.paymentRecord.razorpayPaymentId) {
      return null
    }

    const remote = await this.paymentProvider.fetchRefund(
      refund.paymentRecord.razorpayPaymentId,
      refund.razorpayRefundId,
    )

    const previousState = refund.status
    if (remote.status.toLowerCase() === 'processed' || remote.status.toLowerCase() === 'failed') {
      await this.refundService.applyProviderRefundUpdate({
        razorpayRefundId: refund.razorpayRefundId,
        providerStatus: remote.status,
        speedProcessed: remote.speedProcessed,
        source: 'RECONCILIATION',
      })
    }

    const updated = await this.prisma.paymentRefund.findUniqueOrThrow({ where: { id: refund.id } })
    const changed = updated.status !== previousState

    return this.prisma.paymentReconciliationRecord.create({
      data: {
        paymentRecordId: refund.paymentRecordId,
        refundId: refund.id,
        bookingId: refund.bookingId,
        triggerSource,
        triggeredByUserId: actorUserId ?? null,
        previousState,
        providerState: remote.status,
        resultingState: updated.status,
        status: changed ? ReconciliationStatus.RESOLVED : ReconciliationStatus.MATCHED,
        discrepancyCode: changed ? 'REFUND_STATUS_SYNC' : null,
        resolutionAction: changed
          ? `Refund updated from ${previousState} to ${updated.status} via Razorpay API.`
          : 'Refund remains pending at Razorpay.',
      },
    })
  }

  /**
   * Reconciles a pending/created Route transfer against Razorpay API (when Route is enabled).
   */
  async reconcileOwnerSettlement(
    settlementId: string,
    triggerSource: 'SCHEDULED' | 'ADMIN_MANUAL',
    actorUserId?: string | null,
  ) {
    if (!this.paymentProvider.isRouteEnabled()) return null

    const settlement = await this.prisma.ownerSettlement.findUnique({
      where: { id: settlementId },
    })
    if (!settlement || !settlement.razorpayTransferId) return null

    const remote = await this.paymentProvider.fetchTransfer(settlement.razorpayTransferId)
    const previousState = `${settlement.transferStatus}/${settlement.settlementStatus}`

    let nextTransferStatus = settlement.transferStatus
    let nextSettlementStatus = settlement.settlementStatus
    if (remote.status === 'processed') {
      nextTransferStatus = OwnerTransferStatus.PROCESSED
    } else if (remote.status === 'failed') {
      nextTransferStatus = OwnerTransferStatus.FAILED
      nextSettlementStatus = OwnerSettlementStatus.FAILED
    }

    if (remote.settlementStatus === 'settled') {
      nextSettlementStatus = OwnerSettlementStatus.SETTLED
    } else if (remote.onHold) {
      nextSettlementStatus = OwnerSettlementStatus.ON_HOLD
    }

    const changed =
      nextTransferStatus !== settlement.transferStatus ||
      nextSettlementStatus !== settlement.settlementStatus

    if (changed) {
      await this.prisma.$transaction(async (tx) => {
        await tx.ownerSettlement.update({
          where: { id: settlement.id },
          data: {
            transferStatus: nextTransferStatus,
            settlementStatus: nextSettlementStatus,
            razorpaySettlementId: remote.settlementId ?? settlement.razorpaySettlementId,
            settledAt:
              nextSettlementStatus === OwnerSettlementStatus.SETTLED
                ? settlement.settledAt ?? new Date()
                : settlement.settledAt,
          },
        })
        await tx.ownerEarningsLedger.update({
          where: { id: settlement.earningsLedgerId },
          data: {
            transferStatus: nextTransferStatus,
            settlementStatus: nextSettlementStatus,
          },
        })
      })
    }

    return this.prisma.paymentReconciliationRecord.create({
      data: {
        paymentRecordId: settlement.paymentRecordId,
        settlementId: settlement.id,
        bookingId: settlement.bookingId,
        triggerSource,
        triggeredByUserId: actorUserId ?? null,
        previousState,
        providerState: `${remote.status}/${remote.settlementStatus ?? 'pending'}`,
        resultingState: `${nextTransferStatus}/${nextSettlementStatus}`,
        status: changed ? ReconciliationStatus.RESOLVED : ReconciliationStatus.MATCHED,
        discrepancyCode: changed ? 'TRANSFER_STATUS_SYNC' : null,
        resolutionAction: changed
          ? 'Updated Route transfer/settlement status from Razorpay API.'
          : 'Route transfer matches provider state.',
      },
    })
  }

  /**
   * Scheduled bounded reconciliation sweep:
   * - Processes pending/failed webhooks due for retry
   * - Reconciles stale CREATED/PENDING/AUTHORIZED payments (older than staleThresholdMinutes)
   * - Reconciles PENDING refunds
   * - Reconciles pending Route transfers (when Route enabled)
   */
  async runScheduledReconciliation(now: Date = new Date()) {
    const webhooksProcessed = await this.webhookService.processPendingWebhooks(now)

    if (!this.paymentProvider.isEnabled()) {
      return {
        paymentsChecked: 0,
        refundsChecked: 0,
        settlementsChecked: 0,
        webhooksProcessed,
      }
    }

    const staleCutoff = new Date(
      now.getTime() - this.config.PAYMENT_RECONCILE_STALE_MINUTES * 60_000,
    )

    const stalePayments = await this.prisma.paymentRecord.findMany({
      where: {
        provider: PaymentProviderType.RAZORPAY,
        attemptStatus: {
          in: [
            PaymentAttemptStatus.CREATED,
            PaymentAttemptStatus.PENDING,
            PaymentAttemptStatus.AUTHORIZED,
          ],
        },
        createdAt: { lte: staleCutoff },
        OR: [{ lastReconciledAt: null }, { lastReconciledAt: { lte: staleCutoff } }],
      },
      select: { id: true },
      take: 25,
    })

    for (const p of stalePayments) {
      await this.reconcilePaymentRecord(p.id, { triggerSource: 'SCHEDULED' })
    }

    const pendingRefunds = await this.prisma.paymentRefund.findMany({
      where: {
        status: RefundStatus.PENDING,
        razorpayRefundId: { not: null },
      },
      select: { id: true },
      take: 25,
    })

    for (const r of pendingRefunds) {
      await this.reconcilePendingRefund(r.id, 'SCHEDULED')
    }

    let settlementsChecked = 0
    if (this.paymentProvider.isRouteEnabled()) {
      const openSettlements = await this.prisma.ownerSettlement.findMany({
        where: {
          razorpayTransferId: { not: null },
          settlementStatus: { in: [OwnerSettlementStatus.PENDING, OwnerSettlementStatus.ON_HOLD] },
        },
        select: { id: true },
        take: 25,
      })

      for (const s of openSettlements) {
        await this.reconcileOwnerSettlement(s.id, 'SCHEDULED')
        settlementsChecked += 1
      }
    }

    return {
      paymentsChecked: stalePayments.length,
      refundsChecked: pendingRefunds.length,
      settlementsChecked,
      webhooksProcessed,
    }
  }

  /**
   * Admin manual retry on an existing reconciliation record.
   */
  async retryReconciliationRecord(adminUserId: string, reconciliationId: string) {
    if (!isUuid(reconciliationId)) {
      throw new AppError(404, 'NOT_FOUND', 'Reconciliation record not found.')
    }
    const existing = await this.prisma.paymentReconciliationRecord.findUnique({
      where: { id: reconciliationId },
    })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Reconciliation record not found.')
    }

    if (existing.refundId) {
      return this.reconcilePendingRefund(existing.refundId, 'ADMIN_MANUAL', adminUserId)
    }
    if (existing.settlementId) {
      return this.reconcileOwnerSettlement(existing.settlementId, 'ADMIN_MANUAL', adminUserId)
    }
    if (existing.paymentRecordId) {
      return this.reconcilePaymentRecord(existing.paymentRecordId, {
        triggerSource: 'ADMIN_MANUAL',
        actorUserId: adminUserId,
      })
    }

    throw new AppError(
      400,
      'RECONCILIATION_FAILED',
      'This reconciliation record is not linked to a retryable payment, refund, or settlement.',
    )
  }

  async listAdminReconciliation(query: AdminReconciliationQuery) {
    const skip = (query.page - 1) * query.limit
    const where = query.status ? { status: query.status } : {}

    const [records, total, exceptionCount, retryPendingCount, deadLetterWebhooks] =
      await Promise.all([
        this.prisma.paymentReconciliationRecord.findMany({
          where,
          include: {
            booking: { select: { bookingReference: true } },
            paymentRecord: { select: { razorpayOrderId: true, razorpayPaymentId: true, amountPaise: true, currency: true } },
            refund: { select: { internalRefundReference: true, razorpayRefundId: true } },
            settlement: { select: { internalSettlementRef: true, razorpayTransferId: true } },
          },
          orderBy: { createdAt: 'desc' },
          skip,
          take: query.limit,
        }),
        this.prisma.paymentReconciliationRecord.count({ where }),
        this.prisma.paymentReconciliationRecord.count({
          where: { status: ReconciliationStatus.EXCEPTION },
        }),
        this.prisma.paymentReconciliationRecord.count({
          where: { status: ReconciliationStatus.RETRY_PENDING },
        }),
        this.prisma.paymentWebhookEvent.findMany({
          where: {
            status: { in: [WebhookProcessingStatus.FAILED, WebhookProcessingStatus.DEAD_LETTER] },
          },
          orderBy: { receivedAt: 'desc' },
          take: 25,
        }),
      ])

    return {
      summary: {
        exceptionCount,
        retryPendingCount,
        failedOrDeadLetterWebhooks: deadLetterWebhooks.length,
        paymentsEnabled: this.paymentProvider.isEnabled(),
      },
      records: records.map((r) => ({
        id: r.id,
        paymentRecordId: r.paymentRecordId,
        refundId: r.refundId,
        settlementId: r.settlementId,
        bookingId: r.bookingId,
        bookingReference: r.booking?.bookingReference ?? null,
        razorpayOrderId: r.paymentRecord?.razorpayOrderId ?? null,
        razorpayPaymentId: r.paymentRecord?.razorpayPaymentId ?? null,
        amountFormatted: r.paymentRecord
          ? formatPaise(r.paymentRecord.amountPaise, r.paymentRecord.currency)
          : null,
        triggerSource: r.triggerSource,
        previousState: r.previousState,
        providerState: r.providerState,
        resultingState: r.resultingState,
        status: r.status,
        discrepancyCode: r.discrepancyCode,
        discrepancyDetails: r.discrepancyDetails,
        resolutionAction: r.resolutionAction,
        retryCount: r.retryCount,
        createdAt: r.createdAt.toISOString(),
      })),
      failedWebhooks: deadLetterWebhooks.map((w) => ({
        id: w.id,
        eventId: w.eventId,
        eventType: w.eventType,
        razorpayOrderId: w.razorpayOrderId,
        razorpayPaymentId: w.razorpayPaymentId,
        status: w.status,
        attempts: w.attempts,
        lastError: w.lastError,
        receivedAt: w.receivedAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  private async notifyAdminException(
    bookingReference: string,
    amountPaise: number,
    currency: string,
    reason: string,
  ) {
    if (!this.config.ADMIN_ALERT_EMAIL) return
    await this.emailService.sendPaymentNotificationSafe({
      to: this.config.ADMIN_ALERT_EMAIL,
      eventType: 'ADMIN_PAYMENT_EXCEPTION',
      details: {
        bookingReference,
        amountFormatted: formatPaise(amountPaise, currency),
        status: 'RECONCILIATION_EXCEPTION',
        reason,
      },
    })
  }
}
