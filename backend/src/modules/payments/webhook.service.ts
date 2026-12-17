import crypto from 'node:crypto'
import {
  OwnerSettlementStatus,
  OwnerTransferStatus,
  PaymentProviderType,
  Prisma,
  WebhookProcessingStatus,
  type PrismaClient,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { logger } from '../../utils/logger.js'
import type { PaymentGatewayProvider } from '../bookings/payment.provider.js'
import { formatPaise } from '../bookings/pricing.service.js'
import type { EmailService } from '../email/email.service.js'
import { isUuid } from '../parking/parking.validators.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { PaymentService } from './payment.service.js'
import type { RefundService } from './refund.service.js'
import type { SubscriptionService } from '../growth/subscription.service.js'

interface SanitizedWebhookExtract {
  eventType: string
  orderId: string | null
  paymentId: string | null
  refundId: string | null
  transferId: string | null
  paymentStatus: string | null
  paymentAmount: number | null
  paymentCurrency: string | null
  paymentErrorDescription: string | null
  refundStatus: string | null
  refundSpeedProcessed: string | null
  transferStatus: string | null
  settlementStatus: string | null
  settlementId: string | null
  sanitizedPayload: Prisma.InputJsonValue
}

function extractSanitizedWebhookPayload(rawJson: Record<string, unknown>): SanitizedWebhookExtract {
  const eventType = typeof rawJson.event === 'string' ? rawJson.event.trim() : 'unknown'
  const payload = (rawJson.payload ?? {}) as Record<string, Record<string, Record<string, unknown>>>

  const paymentEntity = payload.payment?.entity
  const orderEntity = payload.order?.entity
  const refundEntity = payload.refund?.entity
  const transferEntity = payload.transfer?.entity
  const settlementEntity = payload.settlement?.entity
  const subscriptionEntity = payload.subscription?.entity
  const invoiceEntity = payload.invoice?.entity

  const paymentId =
    (typeof paymentEntity?.id === 'string' ? paymentEntity.id : null) ??
    (typeof refundEntity?.payment_id === 'string' ? refundEntity.payment_id : null)
  const orderId =
    (typeof paymentEntity?.order_id === 'string' ? paymentEntity.order_id : null) ??
    (typeof orderEntity?.id === 'string' ? orderEntity.id : null)
  const refundId = typeof refundEntity?.id === 'string' ? refundEntity.id : null
  const transferId = typeof transferEntity?.id === 'string' ? transferEntity.id : null

  const paymentStatus = typeof paymentEntity?.status === 'string' ? paymentEntity.status : null
  const paymentAmount = typeof paymentEntity?.amount === 'number' ? paymentEntity.amount : null
  const paymentCurrency = typeof paymentEntity?.currency === 'string' ? paymentEntity.currency : null
  const paymentErrorDescription =
    typeof paymentEntity?.error_description === 'string' ? paymentEntity.error_description : null

  const refundStatus = typeof refundEntity?.status === 'string' ? refundEntity.status : null
  const refundSpeedProcessed =
    typeof refundEntity?.speed_processed === 'string' ? refundEntity.speed_processed : null

  const transferStatus = typeof transferEntity?.status === 'string' ? transferEntity.status : null
  const settlementStatus =
    (typeof transferEntity?.settlement_status === 'string'
      ? transferEntity.settlement_status
      : null) ?? (typeof settlementEntity?.status === 'string' ? settlementEntity.status : null)
  const settlementId =
    (typeof transferEntity?.recipient_settlement_id === 'string'
      ? transferEntity.recipient_settlement_id
      : null) ?? (typeof settlementEntity?.id === 'string' ? settlementEntity.id : null)

  // Store strictly redacted non-PII financial identifiers & statuses (never card/bank/secret payloads)
  const sanitizedPayload: Record<string, unknown> = {
    event: eventType,
    accountId: typeof rawJson.account_id === 'string' ? rawJson.account_id : null,
    createdAt: typeof rawJson.created_at === 'number' ? rawJson.created_at : null,
    orderId,
    paymentId,
    paymentStatus,
    paymentAmount,
    paymentCurrency,
    paymentErrorDescription,
    refundId,
    refundStatus,
    refundSpeedProcessed,
    transferId,
    transferStatus,
    settlementStatus,
    settlementId,
    subscription: subscriptionEntity
      ? {
          entity: {
            id: typeof subscriptionEntity.id === 'string' ? subscriptionEntity.id : null,
            status: typeof subscriptionEntity.status === 'string' ? subscriptionEntity.status : null,
            current_start:
              typeof subscriptionEntity.current_start === 'number'
                ? subscriptionEntity.current_start
                : null,
            current_end:
              typeof subscriptionEntity.current_end === 'number'
                ? subscriptionEntity.current_end
                : null,
          },
        }
      : undefined,
    invoice: invoiceEntity
      ? {
          entity: {
            id: typeof invoiceEntity.id === 'string' ? invoiceEntity.id : null,
            subscription_id:
              typeof invoiceEntity.subscription_id === 'string'
                ? invoiceEntity.subscription_id
                : null,
            status: typeof invoiceEntity.status === 'string' ? invoiceEntity.status : null,
          },
        }
      : undefined,
    payment: paymentEntity
      ? {
          entity: {
            id: paymentId,
            amount: paymentAmount,
            currency: paymentCurrency,
            status: paymentStatus,
            error_description: paymentErrorDescription,
          },
        }
      : undefined,
  }

  return {
    eventType,
    orderId,
    paymentId,
    refundId,
    transferId,
    paymentStatus,
    paymentAmount,
    paymentCurrency,
    paymentErrorDescription,
    refundStatus,
    refundSpeedProcessed,
    transferStatus,
    settlementStatus,
    settlementId,
    sanitizedPayload: sanitizedPayload as Prisma.InputJsonValue,
  }
}

export class PaymentWebhookService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly paymentService: PaymentService
  private readonly refundService: RefundService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService
  private subscriptionService?: SubscriptionService
  private readonly inFlight = new Map<string, Promise<WebhookProcessingStatus>>()

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    paymentProvider: PaymentGatewayProvider
    paymentService: PaymentService
    refundService: RefundService
    emailService: EmailService
    realtimeService: RealtimeService
    subscriptionService?: SubscriptionService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.paymentProvider = deps.paymentProvider
    this.paymentService = deps.paymentService
    this.refundService = deps.refundService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
    this.subscriptionService = deps.subscriptionService
  }

  setSubscriptionService(service: SubscriptionService) {
    this.subscriptionService = service
  }

  /**
   * 1. Validates raw-body HMAC-SHA256 signature with dedicated RAZORPAY_WEBHOOK_SECRET.
   * 2. Persists a verified, deduplicated PaymentWebhookEvent using x-razorpay-event-id.
   * 3. Schedules asynchronous processing so Razorpay receives a prompt HTTP 200 acknowledgement.
   */
  async receiveRazorpayWebhook(params: {
    rawBody: Buffer
    signatureHeader: string | undefined
    eventIdHeader: string | undefined
    processImmediately?: boolean
    useSubscriptionSecret?: boolean
  }) {
    if (!params.signatureHeader || !params.signatureHeader.trim()) {
      throw new AppError(400, 'WEBHOOK_SIGNATURE_INVALID', 'Missing X-Razorpay-Signature header.')
    }

    const signatureValid = params.useSubscriptionSecret
      ? this.paymentProvider.verifySubscriptionWebhookSignature({
          rawBody: params.rawBody,
          signature: params.signatureHeader,
        })
      : this.paymentProvider.verifyWebhookSignature({
          rawBody: params.rawBody,
          signature: params.signatureHeader,
        })

    if (!signatureValid) {
      throw new AppError(
        401,
        'WEBHOOK_SIGNATURE_INVALID',
        'Invalid Razorpay webhook signature.',
      )
    }

    let parsedBody: Record<string, unknown>
    try {
      parsedBody = JSON.parse(params.rawBody.toString('utf8')) as Record<string, unknown>
    } catch {
      throw new AppError(400, 'VALIDATION_ERROR', 'Malformed webhook JSON payload.')
    }

    if (!parsedBody || typeof parsedBody.event !== 'string' || !parsedBody.event.trim()) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Webhook payload is missing event type.')
    }

    const payloadHash = crypto.createHash('sha256').update(params.rawBody).digest('hex')
    const eventId =
      params.eventIdHeader?.trim() || `derived_${parsedBody.event}_${payloadHash.slice(0, 32)}`
    const extracted = extractSanitizedWebhookPayload(parsedBody)

    // Durable DB inbox with unique eventId deduplication
    let eventRecord
    let duplicate = false
    try {
      eventRecord = await this.prisma.paymentWebhookEvent.create({
        data: {
          provider: PaymentProviderType.RAZORPAY,
          eventId,
          eventType: extracted.eventType,
          razorpayOrderId: extracted.orderId,
          razorpayPaymentId: extracted.paymentId,
          razorpayRefundId: extracted.refundId,
          razorpayTransferId: extracted.transferId,
          signatureVerified: true,
          payloadHash,
          payloadSanitizedJson: extracted.sanitizedPayload,
          status: WebhookProcessingStatus.RECEIVED,
          attempts: 0,
          maxAttempts: 5,
        },
      })
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        duplicate = true
        eventRecord = await this.prisma.paymentWebhookEvent.findUniqueOrThrow({
          where: { eventId },
        })
      } else {
        throw error
      }
    }

    if (!duplicate) {
      if (params.processImmediately) {
        await this.processWebhookEventById(eventRecord.id)
      } else {
        const jobPromise = new Promise<WebhookProcessingStatus>((resolve) => {
          setImmediate(() => {
            this.processWebhookEventById(eventRecord.id)
              .then(resolve)
              .catch((err) => {
                logger.error('Async webhook processing failed; queued for retry', {
                  webhookEventId: eventRecord.id,
                  eventType: eventRecord.eventType,
                  errorMessage: err instanceof Error ? err.message : 'Unknown error',
                })
                resolve(WebhookProcessingStatus.FAILED)
              })
          })
        }).finally(() => {
          this.inFlight.delete(eventRecord.id)
        })
        this.inFlight.set(eventRecord.id, jobPromise)
      }
    }

    return {
      accepted: true,
      duplicate,
      webhookEventId: eventRecord.id,
      eventId: eventRecord.eventId,
      eventType: eventRecord.eventType,
    }
  }

  /**
   * Processes a single durable webhook event with idempotency, out-of-order protection,
   * exponential retry backoff, and DEAD_LETTER escalation after maxAttempts.
   */
  async processWebhookEventById(webhookEventId: string): Promise<WebhookProcessingStatus> {
    const event = await this.prisma.paymentWebhookEvent.findUnique({
      where: { id: webhookEventId },
    })
    if (!event) {
      throw new AppError(404, 'NOT_FOUND', 'Webhook event record not found.')
    }

    if (
      event.status === WebhookProcessingStatus.PROCESSED ||
      event.status === WebhookProcessingStatus.IGNORED
    ) {
      return event.status
    }

    const claimed = await this.prisma.paymentWebhookEvent.updateMany({
      where: {
        id: event.id,
        status: { in: [WebhookProcessingStatus.RECEIVED, WebhookProcessingStatus.FAILED, WebhookProcessingStatus.DEAD_LETTER] },
      },
      data: {
        status: WebhookProcessingStatus.PROCESSING,
        attempts: { increment: 1 },
      },
    })

    if (claimed.count === 0) {
      return event.status
    }

    const currentAttempt = event.attempts + 1

    try {
      const outcome = await this.dispatchEvent(event)
      await this.prisma.paymentWebhookEvent.update({
        where: { id: event.id },
        data: {
          status: outcome,
          processedAt: new Date(),
          lastError: null,
          nextRetryAt: null,
        },
      })
      return outcome
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Webhook processing error.'
      const exhausted = currentAttempt >= event.maxAttempts
      const backoffMs = Math.min(30 * 60_000, 15_000 * 2 ** (currentAttempt - 1))

      await this.prisma.paymentWebhookEvent.update({
        where: { id: event.id },
        data: {
          status: exhausted ? WebhookProcessingStatus.DEAD_LETTER : WebhookProcessingStatus.FAILED,
          lastError: errorMessage,
          nextRetryAt: exhausted ? null : new Date(Date.now() + backoffMs),
          deadLetteredAt: exhausted ? new Date() : null,
        },
      })

      if (exhausted && this.config.ADMIN_ALERT_EMAIL) {
        await this.emailService.sendPaymentNotificationSafe({
          to: this.config.ADMIN_ALERT_EMAIL,
          eventType: 'ADMIN_PAYMENT_EXCEPTION',
          details: {
            bookingReference: event.razorpayOrderId ?? event.eventId,
            razorpayPaymentId: event.razorpayPaymentId,
            amountFormatted: 'N/A',
            status: 'WEBHOOK_DEAD_LETTER',
            reason: `Webhook ${event.eventType} (${event.eventId}) exhausted ${event.maxAttempts} attempts: ${errorMessage}`,
          },
        })
      }

      return exhausted ? WebhookProcessingStatus.DEAD_LETTER : WebhookProcessingStatus.FAILED
    }
  }

  /**
   * Background worker sweep for pending/failed webhooks due for retry.
   */
  async processPendingWebhooks(now: Date = new Date()): Promise<number> {
    if (this.inFlight.size > 0) {
      await Promise.allSettled(this.inFlight.values())
    }
    const due = await this.prisma.paymentWebhookEvent.findMany({
      where: {
        OR: [
          { status: WebhookProcessingStatus.RECEIVED },
          {
            status: WebhookProcessingStatus.FAILED,
            nextRetryAt: { lte: now },
          },
        ],
      },
      orderBy: { receivedAt: 'asc' },
      take: 25,
    })

    let processed = 0
    for (const row of due) {
      await this.processWebhookEventById(row.id)
      processed += 1
    }
    return processed
  }

  async manualRetryWebhook(adminUserId: string, webhookId: string) {
    if (!isUuid(webhookId)) {
      throw new AppError(404, 'NOT_FOUND', 'Webhook event not found.')
    }
    const existing = await this.prisma.paymentWebhookEvent.findUnique({ where: { id: webhookId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Webhook event not found.')
    }

    await this.prisma.paymentWebhookEvent.update({
      where: { id: webhookId },
      data: {
        status: WebhookProcessingStatus.FAILED,
        attempts: Math.max(0, existing.maxAttempts - 1),
        nextRetryAt: new Date(),
      },
    })

    const nextStatus = await this.processWebhookEventById(webhookId)

    await this.prisma.paymentAuditLog.create({
      data: {
        actorUserId: adminUserId,
        actorRole: 'ADMIN',
        action: 'WEBHOOK_MANUAL_RETRY',
        entityType: 'PAYMENT_WEBHOOK_EVENT',
        entityId: webhookId,
        summary: `Admin retried webhook ${existing.eventType} (${existing.eventId}) -> ${nextStatus}.`,
      },
    })

    return this.prisma.paymentWebhookEvent.findUniqueOrThrow({ where: { id: webhookId } })
  }

  private async dispatchEvent(event: {
    id: string
    eventType: string
    razorpayOrderId: string | null
    razorpayPaymentId: string | null
    razorpayRefundId: string | null
    razorpayTransferId: string | null
    payloadSanitizedJson: Prisma.JsonValue
  }): Promise<WebhookProcessingStatus> {
    const data = (event.payloadSanitizedJson ?? {}) as Record<string, unknown>
    const eventType = event.eventType

    // 1. Payment events
    if (
      eventType === 'payment.authorized' ||
      eventType === 'payment.captured' ||
      eventType === 'payment.failed' ||
      eventType === 'order.paid'
    ) {
      const paymentRecord = await this.findPaymentRecordForWebhook(
        event.razorpayOrderId,
        event.razorpayPaymentId,
      )
      if (!paymentRecord) {
        return WebhookProcessingStatus.IGNORED
      }

      if (eventType === 'payment.authorized') {
        const paymentId = event.razorpayPaymentId
        if (!paymentId) return WebhookProcessingStatus.IGNORED
        const remote = await this.paymentProvider.fetchPayment(paymentId)
        if (remote.status === 'captured' || remote.captured) {
          await this.paymentService.finalizeCapturedPayment({
            paymentRecordId: paymentRecord.id,
            remotePayment: remote,
            source: 'WEBHOOK',
          })
        } else {
          await this.paymentService.markPaymentAuthorized({
            paymentRecordId: paymentRecord.id,
            remotePayment: remote,
            source: 'WEBHOOK',
          })
        }
        return WebhookProcessingStatus.PROCESSED
      }

      if (eventType === 'payment.captured') {
        const paymentId = event.razorpayPaymentId
        if (!paymentId) return WebhookProcessingStatus.IGNORED
        const remote = await this.paymentProvider.fetchPayment(paymentId)
        if (remote.status !== 'captured' && !remote.captured) {
          // Do not trust webhook blindly if provider state is not captured yet
          await this.paymentService.markPaymentAuthorized({
            paymentRecordId: paymentRecord.id,
            remotePayment: remote,
            source: 'WEBHOOK',
          })
          return WebhookProcessingStatus.PROCESSED
        }
        await this.paymentService.finalizeCapturedPayment({
          paymentRecordId: paymentRecord.id,
          remotePayment: remote,
          source: 'WEBHOOK',
        })
        return WebhookProcessingStatus.PROCESSED
      }

      if (eventType === 'order.paid') {
        const orderId = event.razorpayOrderId
        if (!orderId) return WebhookProcessingStatus.IGNORED
        const payments = await this.paymentProvider.fetchOrderPayments(orderId)
        const captured = payments.find((p) => p.status === 'captured' || p.captured)
        if (!captured) {
          throw new Error(`order.paid received for ${orderId} but no captured payment found yet.`)
        }
        await this.paymentService.finalizeCapturedPayment({
          paymentRecordId: paymentRecord.id,
          remotePayment: captured,
          source: 'WEBHOOK',
        })
        return WebhookProcessingStatus.PROCESSED
      }

      if (eventType === 'payment.failed') {
        const reason =
          typeof data.paymentErrorDescription === 'string' && data.paymentErrorDescription
            ? data.paymentErrorDescription
            : 'Razorpay reported payment.failed.'
        await this.paymentService.markPaymentFailed({
          paymentRecordId: paymentRecord.id,
          razorpayPaymentId: event.razorpayPaymentId,
          failureReason: reason,
          source: 'WEBHOOK',
        })
        return WebhookProcessingStatus.PROCESSED
      }
    }

    // 2. Refund events
    if (
      eventType === 'refund.created' ||
      eventType === 'refund.processed' ||
      eventType === 'refund.failed'
    ) {
      if (!event.razorpayRefundId) return WebhookProcessingStatus.IGNORED
      const nextProviderStatus =
        eventType === 'refund.processed'
          ? 'processed'
          : eventType === 'refund.failed'
            ? 'failed'
            : typeof data.refundStatus === 'string'
              ? data.refundStatus
              : 'pending'

      await this.refundService.applyProviderRefundUpdate({
        razorpayRefundId: event.razorpayRefundId,
        providerStatus: nextProviderStatus,
        speedProcessed:
          typeof data.refundSpeedProcessed === 'string' ? data.refundSpeedProcessed : null,
        source: 'WEBHOOK',
      })
      return WebhookProcessingStatus.PROCESSED
    }

    // 3. Razorpay Route transfer / settlement events
    if (
      eventType === 'transfer.processed' ||
      eventType === 'transfer.failed' ||
      eventType === 'transfer.reversed' ||
      eventType === 'transfer.settled' ||
      eventType === 'settlement.processed'
    ) {
      if (!event.razorpayTransferId) return WebhookProcessingStatus.IGNORED
      await this.handleRouteTransferWebhook(event.razorpayTransferId, eventType, data)
      return WebhookProcessingStatus.PROCESSED
    }

    // 4. Phase 8 Razorpay Subscription & Recurring Billing events
    if (
      this.subscriptionService &&
      (eventType.startsWith('subscription.') ||
        eventType === 'invoice.paid' ||
        eventType === 'invoice.payment_failed')
    ) {
      const subResult = await this.subscriptionService.handleSubscriptionWebhookEvent(
        eventType,
        data,
      )
      return subResult.handled
        ? WebhookProcessingStatus.PROCESSED
        : WebhookProcessingStatus.IGNORED
    }

    // Unknown/unsupported webhook events are safely ignored without erroring
    return WebhookProcessingStatus.IGNORED
  }

  private async findPaymentRecordForWebhook(
    orderId: string | null,
    paymentId: string | null,
  ) {
    if (orderId) {
      const byOrder = await this.prisma.paymentRecord.findUnique({
        where: { razorpayOrderId: orderId },
        select: { id: true },
      })
      if (byOrder) return byOrder
    }
    if (paymentId) {
      const byPayment = await this.prisma.paymentRecord.findUnique({
        where: { razorpayPaymentId: paymentId },
        select: { id: true },
      })
      if (byPayment) return byPayment
    }
    return null
  }

  private async handleRouteTransferWebhook(
    transferId: string,
    eventType: string,
    data: Record<string, unknown>,
  ) {
    const settlement = await this.prisma.ownerSettlement.findUnique({
      where: { razorpayTransferId: transferId },
      include: {
        booking: { select: { id: true, bookingReference: true, listing: { select: { title: true } } } },
        owner: { select: { id: true, email: true } },
      },
    })
    if (!settlement) return

    const now = new Date()
    let nextTransferStatus = settlement.transferStatus
    let nextSettlementStatus = settlement.settlementStatus
    let emailEvent:
      | 'OWNER_TRANSFER_COMPLETED'
      | 'OWNER_SETTLEMENT_COMPLETED'
      | 'OWNER_TRANSFER_FAILED'
      | null = null
    let socketEvent: 'owner.transfer.updated' | 'owner.settlement.updated' = 'owner.transfer.updated'

    if (eventType === 'transfer.processed') {
      nextTransferStatus = OwnerTransferStatus.PROCESSED
      if (nextSettlementStatus !== OwnerSettlementStatus.SETTLED) {
        nextSettlementStatus = OwnerSettlementStatus.PENDING
      }
      emailEvent = 'OWNER_TRANSFER_COMPLETED'
    } else if (eventType === 'transfer.settled' || eventType === 'settlement.processed') {
      nextTransferStatus = OwnerTransferStatus.PROCESSED
      nextSettlementStatus = OwnerSettlementStatus.SETTLED
      emailEvent = 'OWNER_SETTLEMENT_COMPLETED'
      socketEvent = 'owner.settlement.updated'
    } else if (eventType === 'transfer.failed') {
      nextTransferStatus = OwnerTransferStatus.FAILED
      nextSettlementStatus = OwnerSettlementStatus.FAILED
      emailEvent = 'OWNER_TRANSFER_FAILED'
    } else if (eventType === 'transfer.reversed') {
      nextTransferStatus = OwnerTransferStatus.REVERSED
      nextSettlementStatus = OwnerSettlementStatus.REVERSED
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.ownerSettlement.update({
        where: { id: settlement.id },
        data: {
          transferStatus: nextTransferStatus,
          settlementStatus: nextSettlementStatus,
          razorpaySettlementId:
            typeof data.settlementId === 'string'
              ? data.settlementId
              : settlement.razorpaySettlementId,
          settledAt:
            nextSettlementStatus === OwnerSettlementStatus.SETTLED
              ? settlement.settledAt ?? now
              : settlement.settledAt,
          reversedAt:
            nextTransferStatus === OwnerTransferStatus.REVERSED
              ? settlement.reversedAt ?? now
              : settlement.reversedAt,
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

    this.realtimeService.emitPaymentEvent({
      event: socketEvent,
      ownerId: settlement.ownerId,
      bookingId: settlement.bookingId,
      payload: {
        bookingId: settlement.bookingId,
        bookingReference: settlement.booking.bookingReference,
        settlementId: settlement.id,
        status: nextSettlementStatus,
        amountPaise: settlement.amountPaise,
        currency: settlement.currency,
        occurredAt: now.toISOString(),
      },
    })

    if (emailEvent) {
      await this.emailService.sendPaymentNotificationSafe({
        to: settlement.owner.email,
        eventType: emailEvent,
        details: {
          bookingReference: settlement.booking.bookingReference,
          listingTitle: settlement.booking.listing.title,
          razorpayTransferId: transferId,
          amountFormatted: formatPaise(settlement.amountPaise, settlement.currency),
          status: `${nextTransferStatus} / ${nextSettlementStatus}`,
        },
      })
    }
  }
}
