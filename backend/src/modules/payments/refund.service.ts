import crypto from 'node:crypto'
import {
  OwnerSettlementStatus,
  OwnerTransferStatus,
  PaymentAttemptStatus,
  PaymentStatus,
  ReconciliationStatus,
  RefundReasonCategory,
  RefundStatus,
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
import type { OwnerEarningsAndRouteService } from './earnings.service.js'
import type { MonetizationService } from '../growth/monetization.service.js'
import { createRefundSchema, refundsListQuerySchema } from './payment.validators.js'

type CreateRefundInput = z.infer<typeof createRefundSchema>
type RefundsListQuery = z.infer<typeof refundsListQuerySchema>

function generateRefundReference(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
  return `RFD-${y}${m}${d}-${suffix}`
}

export class RefundService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly earningsService: OwnerEarningsAndRouteService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService
  private monetizationService?: MonetizationService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    paymentProvider: PaymentGatewayProvider
    earningsService: OwnerEarningsAndRouteService
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.paymentProvider = deps.paymentProvider
    this.earningsService = deps.earningsService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  setMonetizationService(service: MonetizationService) {
    this.monetizationService = service
  }

  /**
   * Evaluates cancellation policy eligibility for a customer refund.
   */
  evaluateCancellationRefundEligibility(params: {
    startTime: Date
    freeCancellationMinutes: number
    capturedAmountPaise: number
    alreadyRefundedPaise: number
    now?: Date
  }): { eligible: boolean; eligibleAmountPaise: number; reason: string } {
    const now = params.now ?? new Date()
    const refundable = Math.max(0, params.capturedAmountPaise - params.alreadyRefundedPaise)
    if (refundable <= 0) {
      return { eligible: false, eligibleAmountPaise: 0, reason: 'No refundable captured balance.' }
    }
    const freeCutoff = new Date(
      params.startTime.getTime() - params.freeCancellationMinutes * 60_000,
    )
    if (now.getTime() <= freeCutoff.getTime()) {
      return {
        eligible: true,
        eligibleAmountPaise: refundable,
        reason: `Cancelled within free cancellation window (${params.freeCancellationMinutes} mins before start).`,
      }
    }
    return {
      eligible: false,
      eligibleAmountPaise: 0,
      reason: `Free cancellation cutoff (${params.freeCancellationMinutes} mins before start) has passed.`,
    }
  }

  /**
   * Initiates a full or partial Razorpay refund against a CAPTURED payment.
   * Refund remains PENDING until verified PROCESSED/FAILED by webhook or reconciliation.
   */
  async initiateRefund(params: {
    paymentRecordId: string
    actorUserId: string | null
    actorRole: 'CUSTOMER' | 'ADMIN' | 'SYSTEM'
    input: CreateRefundInput
  }) {
    if (!isUuid(params.paymentRecordId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }

    const idempotencyKey =
      params.input.idempotencyKey?.trim() ||
      `rfd_${params.paymentRecordId}_${params.input.amountPaise ?? 'full'}_${params.input.reasonCategory ?? 'MANUAL'}_${crypto.randomBytes(6).toString('hex')}`

    // Fast-path idempotency check
    const existingByIdem = await this.prisma.paymentRefund.findUnique({
      where: { idempotencyKey },
    })
    if (existingByIdem) {
      return { refund: existingByIdem, replayed: true }
    }

    // Reserve and validate refundable amount under a PostgreSQL row lock on payment_records
    const reserved = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "payment_records" WHERE "id" = ${params.paymentRecordId}::uuid FOR UPDATE`

      const payment = await tx.paymentRecord.findUnique({
        where: { id: params.paymentRecordId },
        include: {
          booking: {
            include: {
              customer: { select: { id: true, email: true } },
              listing: {
                select: {
                  id: true,
                  title: true,
                  ownerId: true,
                  freeCancellationMinutes: true,
                  owner: { select: { email: true } },
                },
              },
            },
          },
          refunds: true,
          ownerSettlements: true,
        },
      })

      if (!payment) {
        throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
      }

      if (params.actorRole === 'CUSTOMER' && payment.booking.customerId !== params.actorUserId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to refund this payment.')
      }

      const refundableStatuses: PaymentAttemptStatus[] = [
        PaymentAttemptStatus.CAPTURED,
        PaymentAttemptStatus.PARTIALLY_REFUNDED,
        PaymentAttemptStatus.REFUND_PENDING,
      ]
      if (!refundableStatuses.includes(payment.attemptStatus) || !payment.razorpayPaymentId) {
        throw new AppError(
          409,
          'PAYMENT_NOT_CAPTURED',
          `Only verified CAPTURED payments can be refunded (current status: ${payment.attemptStatus}).`,
        )
      }

      const committedRefundPaise = payment.refunds
        .filter((r) => r.status === RefundStatus.PENDING || r.status === RefundStatus.PROCESSED)
        .reduce((sum, r) => sum + r.amountPaise, 0)

      const remainingRefundablePaise = Math.max(0, payment.amountPaise - committedRefundPaise)
      const requestedAmountPaise = params.input.amountPaise ?? remainingRefundablePaise

      if (requestedAmountPaise <= 0 || requestedAmountPaise > remainingRefundablePaise) {
        throw new AppError(
          400,
          'REFUND_AMOUNT_EXCEEDED',
          `Requested refund (${formatPaise(requestedAmountPaise, payment.currency)}) exceeds refundable balance (${formatPaise(remainingRefundablePaise, payment.currency)}).`,
        )
      }

      if (params.actorRole === 'CUSTOMER') {
        const policyEval = this.evaluateCancellationRefundEligibility({
          startTime: payment.booking.startTime,
          freeCancellationMinutes: payment.booking.listing.freeCancellationMinutes,
          capturedAmountPaise: payment.amountPaise,
          alreadyRefundedPaise: committedRefundPaise,
        })
        if (!policyEval.eligible) {
          throw new AppError(409, 'REFUND_NOT_ALLOWED', policyEval.reason)
        }
      }

      const activeTransfer = payment.ownerSettlements.find(
        (s) =>
          s.razorpayTransferId &&
          (s.transferStatus === OwnerTransferStatus.CREATED ||
            s.transferStatus === OwnerTransferStatus.PROCESSED ||
            s.settlementStatus === OwnerSettlementStatus.SETTLED) &&
          !s.razorpayReversalId,
      )

      return {
        payment,
        requestedAmountPaise,
        activeTransfer: activeTransfer ?? null,
      }
    })

    const { payment, requestedAmountPaise, activeTransfer } = reserved
    const razorpayPaymentId = payment.razorpayPaymentId!
    const reasonCategory =
      params.input.reasonCategory ??
      (params.actorRole === 'ADMIN'
        ? RefundReasonCategory.ADMIN_REFUND
        : RefundReasonCategory.CUSTOMER_CANCELLATION)

    // Step 1: If an owner Route transfer already exists, attempt transfer reversal first!
    let transferReversalRequired = Boolean(activeTransfer)
    let transferReversalStatus: string | null = null

    if (activeTransfer && activeTransfer.razorpayTransferId) {
      if (!this.paymentProvider.isRouteEnabled()) {
        transferReversalStatus = 'REVERSAL_PENDING_MANUAL'
      } else {
        try {
          const reversalAmount = Math.min(requestedAmountPaise, activeTransfer.amountPaise)
          const reversal = await this.paymentProvider.reverseTransfer(
            activeTransfer.razorpayTransferId,
            {
              amountPaise: reversalAmount,
              notes: {
                bookingRef: payment.booking.bookingReference,
                reason: reasonCategory,
              },
            },
          )
          transferReversalStatus = 'REVERSED'
          await this.prisma.$transaction(async (tx) => {
            await tx.ownerSettlement.update({
              where: { id: activeTransfer.id },
              data: {
                razorpayReversalId: reversal.id,
                transferStatus: OwnerTransferStatus.REVERSED,
                settlementStatus: OwnerSettlementStatus.REVERSED,
                reversedAt: new Date(),
              },
            })
            await tx.ownerEarningsLedger.update({
              where: { id: activeTransfer.earningsLedgerId },
              data: {
                transferStatus: OwnerTransferStatus.REVERSED,
                settlementStatus: OwnerSettlementStatus.REVERSED,
              },
            })
          })
        } catch (err) {
          const revErr = err instanceof Error ? err.message : 'Transfer reversal failed.'
          transferReversalStatus = 'REVERSAL_FAILED'
          await this.prisma.$transaction(async (tx) => {
            await tx.ownerSettlement.update({
              where: { id: activeTransfer.id },
              data: {
                transferStatus: OwnerTransferStatus.REVERSAL_FAILED,
                failureReason: `Transfer reversal failed prior to refund: ${revErr}`,
              },
            })
            await tx.paymentReconciliationRecord.create({
              data: {
                paymentRecordId: payment.id,
                settlementId: activeTransfer.id,
                bookingId: payment.bookingId,
                triggerSource: 'REFUND_PRECHECK',
                triggeredByUserId: params.actorUserId,
                previousState: activeTransfer.transferStatus,
                providerState: 'REVERSAL_FAILED',
                resultingState: 'EXCEPTION',
                status: ReconciliationStatus.EXCEPTION,
                discrepancyCode: 'TRANSFER_REVERSAL_FAILED',
                discrepancyDetails: `Failed to reverse owner transfer ${activeTransfer.razorpayTransferId}: ${revErr}`,
                resolutionAction: 'Admin must resolve owner linked-account balance and reverse transfer manually.',
              },
            })
          })

          if (this.config.ADMIN_ALERT_EMAIL) {
            await this.emailService.sendPaymentNotificationSafe({
              to: this.config.ADMIN_ALERT_EMAIL,
              eventType: 'ADMIN_PAYMENT_EXCEPTION',
              details: {
                bookingReference: payment.booking.bookingReference,
                razorpayPaymentId,
                razorpayTransferId: activeTransfer.razorpayTransferId,
                amountFormatted: formatPaise(requestedAmountPaise, payment.currency),
                status: 'TRANSFER_REVERSAL_FAILED',
                reason: revErr,
              },
            })
          }

          throw new AppError(
            409,
            'TRANSFER_REVERSAL_FAILED',
            `Owner transfer reversal failed (${revErr}). Logged as an admin reconciliation exception before issuing refund.`,
          )
        }
      }
    }

    // Step 2: Call Razorpay Refund API with X-Refund-Idempotency
    let gatewayRefund
    try {
      gatewayRefund = await this.paymentProvider.createRefund({
        paymentId: razorpayPaymentId,
        amountPaise: requestedAmountPaise,
        idempotencyKey,
        speed: params.input.speed ?? 'normal',
        notes: {
          bookingRef: payment.booking.bookingReference,
          reasonCategory,
        },
      })
    } catch (error) {
      const failReason = error instanceof Error ? error.message : 'Razorpay refund API failed.'
      const failedRecord = await this.prisma.paymentRefund.create({
        data: {
          internalRefundReference: generateRefundReference(),
          paymentRecordId: payment.id,
          bookingId: payment.bookingId,
          initiatedByUserId: params.actorUserId,
          initiatorRole: params.actorRole,
          amountPaise: requestedAmountPaise,
          currency: payment.currency,
          reasonCategory,
          reason: params.input.reason,
          status: RefundStatus.FAILED,
          idempotencyKey,
          providerStatus: 'failed',
          transferReversalRequired,
          transferReversalStatus,
          failureReason: failReason,
        },
      })

      await this.emailService.sendPaymentNotificationSafe({
        to: payment.booking.customer.email,
        eventType: 'CUSTOMER_REFUND_FAILED',
        details: {
          bookingReference: payment.booking.bookingReference,
          razorpayPaymentId,
          amountFormatted: formatPaise(requestedAmountPaise, payment.currency),
          status: 'FAILED',
          reason: failReason,
        },
      })

      if (this.config.ADMIN_ALERT_EMAIL) {
        await this.emailService.sendPaymentNotificationSafe({
          to: this.config.ADMIN_ALERT_EMAIL,
          eventType: 'ADMIN_PAYMENT_EXCEPTION',
          details: {
            bookingReference: payment.booking.bookingReference,
            razorpayPaymentId,
            amountFormatted: formatPaise(requestedAmountPaise, payment.currency),
            status: 'REFUND_FAILED',
            reason: failReason,
          },
        })
      }

      throw new AppError(502, 'REFUND_FAILED', failReason, { refundId: failedRecord.id })
    }

    // Step 3: Persist refund as PENDING (NEVER marked PROCESSED until confirmed by webhook or reconciliation!)
    const createdRefund = await this.prisma.$transaction(async (tx) => {
      const ref = await tx.paymentRefund.create({
        data: {
          internalRefundReference: generateRefundReference(),
          paymentRecordId: payment.id,
          bookingId: payment.bookingId,
          initiatedByUserId: params.actorUserId,
          initiatorRole: params.actorRole,
          amountPaise: requestedAmountPaise,
          currency: payment.currency,
          reasonCategory,
          reason: params.input.reason,
          status: RefundStatus.PENDING,
          razorpayRefundId: gatewayRefund.id,
          idempotencyKey,
          providerStatus: gatewayRefund.status,
          speedRequested: gatewayRefund.speedRequested ?? params.input.speed ?? 'normal',
          speedProcessed: gatewayRefund.speedProcessed,
          transferReversalRequired,
          transferReversalStatus,
        },
      })

      await tx.paymentRecord.update({
        where: { id: payment.id },
        data: {
          attemptStatus: PaymentAttemptStatus.REFUND_PENDING,
          status: PaymentStatus.REFUND_PENDING,
        },
      })

      await tx.booking.update({
        where: { id: payment.bookingId },
        data: {
          paymentStatus: PaymentStatus.REFUND_PENDING,
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorUserId: params.actorUserId,
          actorRole: params.actorRole,
          action: 'REFUND_INITIATED',
          entityType: 'PAYMENT_REFUND',
          entityId: ref.id,
          bookingId: payment.bookingId,
          paymentRecordId: payment.id,
          summary: `Refund ${ref.internalRefundReference} (${gatewayRefund.id}) initiated for ${formatPaise(requestedAmountPaise, payment.currency)}.`,
        },
      })

      return ref
    })

    this.realtimeService.emitPaymentEvent({
      event: 'payment.refunded',
      customerId: payment.booking.customerId,
      ownerId: payment.booking.listing.ownerId,
      bookingId: payment.bookingId,
      payload: {
        bookingId: payment.bookingId,
        bookingReference: payment.booking.bookingReference,
        paymentRecordId: payment.id,
        refundId: createdRefund.id,
        status: RefundStatus.PENDING,
        amountPaise: createdRefund.amountPaise,
        currency: createdRefund.currency,
        occurredAt: new Date().toISOString(),
      },
    })

    await this.emailService.sendPaymentNotificationSafe({
      to: payment.booking.customer.email,
      eventType: 'CUSTOMER_REFUND_INITIATED',
      details: {
        bookingReference: payment.booking.bookingReference,
        listingTitle: payment.booking.listing.title,
        razorpayPaymentId,
        razorpayRefundId: createdRefund.razorpayRefundId,
        amountFormatted: formatPaise(createdRefund.amountPaise, createdRefund.currency),
        status: 'PENDING',
        reason: createdRefund.reason,
      },
    })

    return { refund: createdRefund, replayed: false }
  }

  /**
   * Authoritatively transitions a PENDING refund to PROCESSED or FAILED upon webhook or API reconciliation.
   */
  async applyProviderRefundUpdate(params: {
    razorpayRefundId: string
    providerStatus: string
    speedProcessed?: string | null
    failureReason?: string | null
    source: 'WEBHOOK' | 'RECONCILIATION'
  }) {
    const normalized = params.providerStatus.toLowerCase()
    const now = new Date()

    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.paymentRefund.findUnique({
        where: { razorpayRefundId: params.razorpayRefundId },
        include: {
          paymentRecord: {
            include: {
              refunds: true,
              booking: {
                include: {
                  customer: { select: { id: true, email: true } },
                  listing: { select: { title: true, ownerId: true } },
                },
              },
            },
          },
        },
      })

      if (!existing) return null
      if (existing.status === RefundStatus.PROCESSED) {
        // Never regress a processed refund
        return { refund: existing, changed: false }
      }

      if (normalized === 'processed') {
        const updatedRefund = await tx.paymentRefund.update({
          where: { id: existing.id },
          data: {
            status: RefundStatus.PROCESSED,
            providerStatus: 'processed',
            speedProcessed: params.speedProcessed ?? existing.speedProcessed,
            processedAt: now,
          },
        })

        const totalProcessedPaise = existing.paymentRecord.refunds
          .map((r) => (r.id === existing.id ? existing.amountPaise : r.status === RefundStatus.PROCESSED ? r.amountPaise : 0))
          .reduce((a, b) => a + b, 0)

        const isFullRefund = totalProcessedPaise >= existing.paymentRecord.amountPaise
        const nextAttemptStatus = isFullRefund
          ? PaymentAttemptStatus.REFUNDED
          : PaymentAttemptStatus.PARTIALLY_REFUNDED
        const nextPaymentStatus = isFullRefund
          ? PaymentStatus.REFUNDED
          : PaymentStatus.PARTIALLY_REFUNDED

        await tx.paymentRecord.update({
          where: { id: existing.paymentRecordId },
          data: {
            refundedAmountPaise: Math.min(existing.paymentRecord.amountPaise, totalProcessedPaise),
            attemptStatus: nextAttemptStatus,
            status: nextPaymentStatus,
          },
        })

        await tx.booking.update({
          where: { id: existing.bookingId },
          data: { paymentStatus: nextPaymentStatus },
        })

        await this.earningsService.applyRefundDeductionInTx(tx, {
          paymentRecordId: existing.paymentRecordId,
          refundAmountPaise: existing.amountPaise,
        })

        await tx.paymentAuditLog.create({
          data: {
            actorRole: 'SYSTEM',
            action: 'REFUND_PROCESSED',
            entityType: 'PAYMENT_REFUND',
            entityId: existing.id,
            bookingId: existing.bookingId,
            paymentRecordId: existing.paymentRecordId,
            summary: `Refund ${existing.internalRefundReference} (${existing.razorpayRefundId}) confirmed PROCESSED via ${params.source}.`,
          },
        })

        return {
          refund: updatedRefund,
          changed: true,
          booking: existing.paymentRecord.booking,
          nextStatus: RefundStatus.PROCESSED,
          isFullRefund,
        }
      }

      if (normalized === 'failed') {
        const updatedRefund = await tx.paymentRefund.update({
          where: { id: existing.id },
          data: {
            status: RefundStatus.FAILED,
            providerStatus: 'failed',
            failureReason: params.failureReason ?? 'Razorpay reported refund failed.',
          },
        })

        const otherPending = existing.paymentRecord.refunds.some(
          (r) => r.id !== existing.id && r.status === RefundStatus.PENDING,
        )
        const restoredAttemptStatus = otherPending
          ? PaymentAttemptStatus.REFUND_PENDING
          : existing.paymentRecord.refundedAmountPaise > 0
            ? PaymentAttemptStatus.PARTIALLY_REFUNDED
            : PaymentAttemptStatus.CAPTURED
        const restoredPaymentStatus = otherPending
          ? PaymentStatus.REFUND_PENDING
          : existing.paymentRecord.refundedAmountPaise > 0
            ? PaymentStatus.PARTIALLY_REFUNDED
            : PaymentStatus.PAID

        await tx.paymentRecord.update({
          where: { id: existing.paymentRecordId },
          data: {
            attemptStatus: restoredAttemptStatus,
            status: restoredPaymentStatus,
          },
        })

        await tx.booking.update({
          where: { id: existing.bookingId },
          data: { paymentStatus: restoredPaymentStatus },
        })

        await tx.paymentAuditLog.create({
          data: {
            actorRole: 'SYSTEM',
            action: 'REFUND_FAILED',
            entityType: 'PAYMENT_REFUND',
            entityId: existing.id,
            bookingId: existing.bookingId,
            paymentRecordId: existing.paymentRecordId,
            summary: `Refund ${existing.internalRefundReference} failed via ${params.source}: ${params.failureReason ?? 'unknown'}.`,
          },
        })

        return {
          refund: updatedRefund,
          changed: true,
          booking: existing.paymentRecord.booking,
          nextStatus: RefundStatus.FAILED,
        }
      }

      return { refund: existing, changed: false }
    })

    if (!result || !result.changed || !result.booking) {
      return result?.refund ?? null
    }

    const { refund, booking, nextStatus } = result
    if (nextStatus === RefundStatus.PROCESSED && this.monetizationService) {
      await this.monetizationService.handleBookingRefunded(
        refund.bookingId,
        Boolean('isFullRefund' in result && result.isFullRefund),
      )
    }
    this.realtimeService.emitPaymentEvent({
      event: 'payment.refunded',
      customerId: booking.customerId,
      ownerId: booking.listing.ownerId,
      bookingId: booking.id,
      payload: {
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        paymentRecordId: refund.paymentRecordId,
        refundId: refund.id,
        status: nextStatus,
        amountPaise: refund.amountPaise,
        currency: refund.currency,
        occurredAt: now.toISOString(),
      },
    })

    await this.emailService.sendPaymentNotificationSafe({
      to: booking.customer.email,
      eventType:
        nextStatus === RefundStatus.PROCESSED
          ? 'CUSTOMER_REFUND_PROCESSED'
          : 'CUSTOMER_REFUND_FAILED',
      details: {
        bookingReference: booking.bookingReference,
        listingTitle: booking.listing.title,
        razorpayRefundId: refund.razorpayRefundId,
        amountFormatted: formatPaise(refund.amountPaise, refund.currency),
        status: nextStatus,
        reason: refund.failureReason ?? refund.reason,
      },
    })

    if (nextStatus === RefundStatus.FAILED && this.config.ADMIN_ALERT_EMAIL) {
      await this.emailService.sendPaymentNotificationSafe({
        to: this.config.ADMIN_ALERT_EMAIL,
        eventType: 'ADMIN_PAYMENT_EXCEPTION',
        details: {
          bookingReference: booking.bookingReference,
          razorpayRefundId: refund.razorpayRefundId,
          amountFormatted: formatPaise(refund.amountPaise, refund.currency),
          status: 'REFUND_FAILED',
          reason: refund.failureReason,
        },
      })
    }

    return refund
  }

  async listCustomerRefunds(customerId: string, query: RefundsListQuery) {
    const skip = (query.page - 1) * query.limit
    const where = {
      booking: { customerId },
      ...(query.status ? { status: query.status } : {}),
      ...(query.bookingId ? { bookingId: query.bookingId } : {}),
    }

    const [items, total] = await Promise.all([
      this.prisma.paymentRefund.findMany({
        where,
        include: {
          booking: { select: { bookingReference: true, listing: { select: { title: true } } } },
          paymentRecord: { select: { razorpayPaymentId: true, receiptReference: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.paymentRefund.count({ where }),
    ])

    return {
      refunds: items.map((r) => ({
        id: r.id,
        internalRefundReference: r.internalRefundReference,
        paymentRecordId: r.paymentRecordId,
        bookingId: r.bookingId,
        bookingReference: r.booking.bookingReference,
        listingTitle: r.booking.listing.title,
        razorpayPaymentId: r.paymentRecord.razorpayPaymentId,
        razorpayRefundId: r.razorpayRefundId,
        amountPaise: r.amountPaise,
        amountFormatted: formatPaise(r.amountPaise, r.currency),
        currency: r.currency,
        status: r.status,
        reasonCategory: r.reasonCategory,
        reason: r.reason,
        providerStatus: r.providerStatus,
        failureReason: r.failureReason,
        processedAt: r.processedAt?.toISOString() ?? null,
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

  async getRefundById(actorUserId: string, isAdmin: boolean, refundId: string) {
    if (!isUuid(refundId)) {
      throw new AppError(404, 'NOT_FOUND', 'Refund not found.')
    }
    const refund = await this.prisma.paymentRefund.findUnique({
      where: { id: refundId },
      include: {
        booking: {
          select: {
            id: true,
            customerId: true,
            bookingReference: true,
            listing: { select: { title: true, ownerId: true } },
          },
        },
        paymentRecord: { select: { id: true, razorpayPaymentId: true, receiptReference: true } },
      },
    })
    if (!refund) {
      throw new AppError(404, 'NOT_FOUND', 'Refund not found.')
    }
    if (!isAdmin && refund.booking.customerId !== actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this refund record.')
    }
    return {
      id: refund.id,
      internalRefundReference: refund.internalRefundReference,
      paymentRecordId: refund.paymentRecordId,
      bookingId: refund.bookingId,
      bookingReference: refund.booking.bookingReference,
      listingTitle: refund.booking.listing.title,
      razorpayPaymentId: refund.paymentRecord.razorpayPaymentId,
      razorpayRefundId: refund.razorpayRefundId,
      amountPaise: refund.amountPaise,
      amountFormatted: formatPaise(refund.amountPaise, refund.currency),
      currency: refund.currency,
      status: refund.status,
      reasonCategory: refund.reasonCategory,
      reason: refund.reason,
      providerStatus: refund.providerStatus,
      transferReversalRequired: refund.transferReversalRequired,
      transferReversalStatus: refund.transferReversalStatus,
      failureReason: refund.failureReason,
      processedAt: refund.processedAt?.toISOString() ?? null,
      createdAt: refund.createdAt.toISOString(),
    }
  }

  async listAdminRefunds(query: RefundsListQuery) {
    const skip = (query.page - 1) * query.limit
    const where = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.bookingId ? { bookingId: query.bookingId } : {}),
    }

    const [items, total, pendingCount, processedAgg] = await Promise.all([
      this.prisma.paymentRefund.findMany({
        where,
        include: {
          booking: {
            select: {
              bookingReference: true,
              customer: { select: { email: true } },
              listing: { select: { title: true } },
            },
          },
          paymentRecord: { select: { razorpayPaymentId: true, razorpayOrderId: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.paymentRefund.count({ where }),
      this.prisma.paymentRefund.count({ where: { status: RefundStatus.PENDING } }),
      this.prisma.paymentRefund.aggregate({
        where: { status: RefundStatus.PROCESSED },
        _count: { id: true },
        _sum: { amountPaise: true },
      }),
    ])

    const processedCount = processedAgg['_count'].id
    const totalProcessedRefundPaise = processedAgg['_sum'].amountPaise ?? 0

    return {
      summary: {
        pendingCount,
        processedCount,
        totalProcessedRefundPaise,
        totalProcessedRefundFormatted: formatPaise(totalProcessedRefundPaise, 'INR'),
      },
      refunds: items.map((r) => ({
        id: r.id,
        internalRefundReference: r.internalRefundReference,
        paymentRecordId: r.paymentRecordId,
        bookingId: r.bookingId,
        bookingReference: r.booking.bookingReference,
        customerEmail: r.booking.customer.email,
        listingTitle: r.booking.listing.title,
        razorpayPaymentId: r.paymentRecord.razorpayPaymentId,
        razorpayOrderId: r.paymentRecord.razorpayOrderId,
        razorpayRefundId: r.razorpayRefundId,
        initiatorRole: r.initiatorRole,
        amountPaise: r.amountPaise,
        amountFormatted: formatPaise(r.amountPaise, r.currency),
        currency: r.currency,
        status: r.status,
        reasonCategory: r.reasonCategory,
        reason: r.reason,
        providerStatus: r.providerStatus,
        transferReversalRequired: r.transferReversalRequired,
        transferReversalStatus: r.transferReversalStatus,
        failureReason: r.failureReason,
        processedAt: r.processedAt?.toISOString() ?? null,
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
}
