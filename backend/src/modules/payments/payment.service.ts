import crypto from 'node:crypto'
import {
  AccessCredentialStatus,
  BookingStatus,
  HoldStatus,
  PaymentAttemptStatus,
  PaymentMethodChoice,
  PaymentProviderType,
  PaymentPurpose,
  PaymentStatus,
  Prisma,
  ReconciliationStatus,
  RefundReasonCategory,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { AvailabilityService } from '../bookings/availability.service.js'
import type {
  GatewayPaymentResult,
  PaymentGatewayProvider,
} from '../bookings/payment.provider.js'
import { formatPaise } from '../bookings/pricing.service.js'
import type { QrCredentialService } from '../bookings/qr.service.js'
import type { EmailService } from '../email/email.service.js'
import { isUuid } from '../parking/parking.validators.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { OwnerEarningsAndRouteService } from './earnings.service.js'
import {
  PAYMENT_RECORD_DETAIL_INCLUDE,
  adminPaymentsQuerySchema,
  customerObligationsQuerySchema,
  customerPaymentsQuerySchema,
  serializePaymentRecord,
  verifyCheckoutSchema,
} from './payment.validators.js'
import type { RefundService } from './refund.service.js'
import type { MonetizationService } from '../growth/monetization.service.js'

type VerifyCheckoutInput = z.infer<typeof verifyCheckoutSchema>
type CustomerPaymentsQuery = z.infer<typeof customerPaymentsQuerySchema>
type CustomerObligationsQuery = z.infer<typeof customerObligationsQuerySchema>
type AdminPaymentsQuery = z.infer<typeof adminPaymentsQuerySchema>

function generateReceiptRef(bookingRef: string): string {
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `RCPT-${bookingRef.slice(-10)}-${suffix}`.slice(0, 40)
}

export class PaymentService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly availabilityService: AvailabilityService
  private readonly qrService: QrCredentialService
  private readonly earningsService: OwnerEarningsAndRouteService
  private readonly refundService: RefundService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService
  private monetizationService?: MonetizationService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    paymentProvider: PaymentGatewayProvider
    availabilityService: AvailabilityService
    qrService: QrCredentialService
    earningsService: OwnerEarningsAndRouteService
    refundService: RefundService
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.paymentProvider = deps.paymentProvider
    this.availabilityService = deps.availabilityService
    this.qrService = deps.qrService
    this.earningsService = deps.earningsService
    this.refundService = deps.refundService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  setMonetizationService(service: MonetizationService) {
    this.monetizationService = service
  }

  /**
   * Public non-secret payment gateway configuration for frontend Standard Checkout initialization.
   * NEVER exposes Key Secret or Webhook Secret.
   */
  getPublicCheckoutConfig() {
    return {
      paymentsEnabled: this.paymentProvider.isEnabled(),
      provider: 'RAZORPAY',
      mode: this.paymentProvider.getMode(),
      keyId: this.paymentProvider.getPublicKeyId(),
      currency: 'INR',
      routeEnabled: this.paymentProvider.isRouteEnabled(),
    }
  }

  // ============================================================================
  // 1. RAZORPAY ORDER CREATION — UPFRONT BOOKING
  // ============================================================================

  async createBookingRazorpayOrder(customerId: string, bookingId: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Online Razorpay payments are currently disabled in this environment.',
      )
    }

    const now = new Date()

    const prep = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid FOR UPDATE`

      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          customer: {
            select: {
              id: true,
              email: true,
              customerProfile: { select: { displayName: true } },
            },
          },
          listing: { select: { id: true, title: true, ownerId: true } },
          reservationHold: true,
          paymentObligation: true,
          paymentRecords: { orderBy: { createdAt: 'desc' } },
        },
      })

      if (!booking) {
        throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (booking.customerId !== customerId) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to pay for this booking.')
      }

      if (booking.selectedPaymentMode !== PaymentMethodChoice.UPFRONT) {
        throw new AppError(
          409,
          'PAYMENT_POLICY_VIOLATION',
          'This booking uses AFTER_PARKING payment policy. Pay the payment obligation after checkout.',
        )
      }

      if (booking.paymentStatus === PaymentStatus.PAID || booking.status === BookingStatus.CONFIRMED) {
        throw new AppError(409, 'PAYMENT_ALREADY_CAPTURED', 'This booking has already been paid and confirmed.')
      }

      if (booking.status !== BookingStatus.PENDING_PAYMENT) {
        throw new AppError(
          409,
          'INVALID_BOOKING_TRANSITION',
          `Cannot initiate upfront payment for booking in ${booking.status} status.`,
        )
      }

      if (booking.holdExpiresAt && booking.holdExpiresAt.getTime() <= now.getTime()) {
        throw new AppError(
          409,
          'HOLD_EXPIRED',
          'Reservation hold has expired. Please create a fresh reservation to confirm availability.',
        )
      }

      const amountPaise = booking.amountPayableNowPaise || booking.totalAmountPaise
      if (amountPaise <= 0 || booking.currency.toUpperCase() !== 'INR') {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Only positive INR amounts are supported for Razorpay Checkout.',
        )
      }

      // Reuse an existing active Razorpay order for this exact booking + amount to avoid uncontrolled duplicates
      const reusableOrder = booking.paymentRecords.find(
        (pr) =>
          pr.provider === PaymentProviderType.RAZORPAY &&
          pr.purpose === PaymentPurpose.UPFRONT_BOOKING &&
          pr.razorpayOrderId &&
          pr.amountPaise === amountPaise &&
          (pr.attemptStatus === PaymentAttemptStatus.CREATED ||
            pr.attemptStatus === PaymentAttemptStatus.PENDING),
      )

      if (reusableOrder) {
        return { booking, reusableOrder, amountPaise }
      }

      return { booking, reusableOrder: null, amountPaise }
    })

    const { booking, reusableOrder, amountPaise } = prep

    if (reusableOrder) {
      return {
        reused: true,
        paymentRecordId: reusableOrder.id,
        receiptReference: reusableOrder.receiptReference,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        checkout: {
          keyId: this.paymentProvider.getPublicKeyId()!,
          orderId: reusableOrder.razorpayOrderId!,
          amountPaise: reusableOrder.amountPaise,
          amountFormatted: formatPaise(reusableOrder.amountPaise, reusableOrder.currency),
          currency: reusableOrder.currency,
          name: 'Parqorbit',
          description: `Parking Reservation ${booking.bookingReference} — ${booking.listing.title}`,
          prefill: {
            name: booking.customer.customerProfile?.displayName ?? undefined,
            email: booking.customer.email,
          },
        },
      }
    }

    const receiptReference = generateReceiptRef(booking.bookingReference)
    const order = await this.paymentProvider.createOrder({
      amountPaise,
      currency: 'INR',
      receipt: receiptReference,
      notes: {
        bookingRef: booking.bookingReference,
        purpose: PaymentPurpose.UPFRONT_BOOKING,
      },
    })

    if (order.amount !== amountPaise) {
      throw new AppError(
        502,
        'PAYMENT_AMOUNT_MISMATCH',
        'Gateway returned an order amount that does not match the authoritative booking amount.',
      )
    }

    const createdRecord = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.paymentRecord.create({
        data: {
          bookingId: booking.id,
          customerId,
          paymentObligationId: booking.paymentObligation?.id ?? null,
          provider: PaymentProviderType.RAZORPAY,
          purpose: PaymentPurpose.UPFRONT_BOOKING,
          attemptStatus: PaymentAttemptStatus.CREATED,
          status: PaymentStatus.PENDING,
          receiptReference,
          externalReference: order.id,
          razorpayOrderId: order.id,
          providerStatus: order.status,
          amountPaise,
          currency: 'INR',
          metadataJson: {
            mode: this.paymentProvider.getMode(),
            orderCreatedAt: order.createdAt,
          },
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorUserId: customerId,
          actorRole: 'CUSTOMER',
          action: 'RAZORPAY_ORDER_CREATED',
          entityType: 'PAYMENT_RECORD',
          entityId: rec.id,
          bookingId: booking.id,
          paymentRecordId: rec.id,
          summary: `Created Razorpay order ${order.id} for UPFRONT booking ${booking.bookingReference} (${formatPaise(amountPaise, 'INR')}).`,
        },
      })

      return rec
    })

    this.realtimeService.emitPaymentEvent({
      event: 'payment.initiated',
      customerId,
      ownerId: booking.listing.ownerId,
      bookingId: booking.id,
      payload: {
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        paymentRecordId: createdRecord.id,
        status: PaymentAttemptStatus.CREATED,
        amountPaise,
        currency: 'INR',
        occurredAt: new Date().toISOString(),
      },
    })

    await this.emailService.sendPaymentNotificationSafe({
      to: booking.customer.email,
      eventType: 'CUSTOMER_PAYMENT_INITIATED',
      details: {
        bookingReference: booking.bookingReference,
        receiptReference,
        listingTitle: booking.listing.title,
        amountFormatted: formatPaise(amountPaise, 'INR'),
        status: 'CREATED',
      },
    })

    return {
      reused: false,
      paymentRecordId: createdRecord.id,
      receiptReference,
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      checkout: {
        keyId: this.paymentProvider.getPublicKeyId()!,
        orderId: order.id,
        amountPaise,
        amountFormatted: formatPaise(amountPaise, 'INR'),
        currency: 'INR',
        name: 'Parqorbit',
        description: `Parking Reservation ${booking.bookingReference} — ${booking.listing.title}`,
        prefill: {
          name: booking.customer.customerProfile?.displayName ?? undefined,
          email: booking.customer.email,
        },
      },
    }
  }

  // ============================================================================
  // 2. RAZORPAY ORDER CREATION — POST-PARKING / OVERTIME PAYMENT OBLIGATION
  // ============================================================================

  async createObligationRazorpayOrder(customerId: string, obligationId: string) {
    if (!isUuid(obligationId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment obligation not found.')
    }

    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Online Razorpay payments are currently disabled in this environment.',
      )
    }

    const prep = await this.prisma.$transaction(async (tx) => {
      // Row-lock obligation to prevent concurrent order/collection race conditions
      await tx.$queryRaw`SELECT "id" FROM "payment_obligations" WHERE "id" = ${obligationId}::uuid FOR UPDATE`

      const obligation = await tx.paymentObligation.findUnique({
        where: { id: obligationId },
        include: {
          booking: {
            include: {
              customer: {
                select: {
                  id: true,
                  email: true,
                  customerProfile: { select: { displayName: true } },
                },
              },
              listing: { select: { id: true, title: true, ownerId: true } },
            },
          },
          paymentRecords: { orderBy: { createdAt: 'desc' } },
        },
      })

      if (!obligation) {
        throw new AppError(404, 'NOT_FOUND', 'Payment obligation not found.')
      }

      if (obligation.customerId !== customerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to pay this payment obligation.',
        )
      }

      if (
        obligation.booking.status === BookingStatus.CANCELLED ||
        obligation.booking.status === BookingStatus.EXPIRED
      ) {
        throw new AppError(
          409,
          'OBLIGATION_NOT_PAYABLE',
          `Payment obligation is not payable because booking is ${obligation.booking.status}.`,
        )
      }

      const authoritativeTotal = obligation.finalAmountPaise ?? obligation.estimatedAmountPaise
      const outstandingPaise = Math.max(0, authoritativeTotal - obligation.paidAmountPaise)

      if (obligation.status === PaymentStatus.PAID || outstandingPaise <= 0) {
        throw new AppError(
          409,
          'OBLIGATION_ALREADY_PAID',
          'This payment obligation is already settled in full.',
        )
      }

      if (obligation.currency.toUpperCase() !== 'INR') {
        throw new AppError(400, 'PAYMENT_CURRENCY_MISMATCH', 'Only INR obligations are supported.')
      }

      const purpose =
        obligation.booking.selectedPaymentMode === PaymentMethodChoice.UPFRONT &&
        obligation.paidAmountPaise > 0
          ? PaymentPurpose.OVERTIME_BALANCE
          : PaymentPurpose.POST_PARKING_OBLIGATION

      // Reuse an existing active order for this exact remaining balance
      const reusableOrder = obligation.paymentRecords.find(
        (pr) =>
          pr.provider === PaymentProviderType.RAZORPAY &&
          pr.razorpayOrderId &&
          pr.amountPaise === outstandingPaise &&
          (pr.attemptStatus === PaymentAttemptStatus.CREATED ||
            pr.attemptStatus === PaymentAttemptStatus.PENDING),
      )

      return { obligation, outstandingPaise, purpose, reusableOrder: reusableOrder ?? null }
    })

    const { obligation, outstandingPaise, purpose, reusableOrder } = prep

    if (reusableOrder) {
      return {
        reused: true,
        paymentRecordId: reusableOrder.id,
        receiptReference: reusableOrder.receiptReference,
        obligationId: obligation.id,
        bookingId: obligation.bookingId,
        bookingReference: obligation.booking.bookingReference,
        checkout: {
          keyId: this.paymentProvider.getPublicKeyId()!,
          orderId: reusableOrder.razorpayOrderId!,
          amountPaise: reusableOrder.amountPaise,
          amountFormatted: formatPaise(reusableOrder.amountPaise, reusableOrder.currency),
          currency: reusableOrder.currency,
          name: 'Parqorbit',
          description: `Parking Charges ${obligation.booking.bookingReference} — ${obligation.booking.listing.title}`,
          prefill: {
            name: obligation.booking.customer.customerProfile?.displayName ?? undefined,
            email: obligation.booking.customer.email,
          },
        },
      }
    }

    const receiptReference = generateReceiptRef(obligation.booking.bookingReference)
    const order = await this.paymentProvider.createOrder({
      amountPaise: outstandingPaise,
      currency: 'INR',
      receipt: receiptReference,
      notes: {
        bookingRef: obligation.booking.bookingReference,
        obligationId: obligation.id,
        purpose,
      },
    })

    if (order.amount !== outstandingPaise) {
      throw new AppError(
        502,
        'PAYMENT_AMOUNT_MISMATCH',
        'Gateway returned an order amount that does not match the outstanding obligation.',
      )
    }

    const createdRecord = await this.prisma.$transaction(async (tx) => {
      const rec = await tx.paymentRecord.create({
        data: {
          bookingId: obligation.bookingId,
          customerId,
          paymentObligationId: obligation.id,
          provider: PaymentProviderType.RAZORPAY,
          purpose,
          attemptStatus: PaymentAttemptStatus.CREATED,
          status: PaymentStatus.PENDING,
          receiptReference,
          externalReference: order.id,
          razorpayOrderId: order.id,
          providerStatus: order.status,
          amountPaise: outstandingPaise,
          currency: 'INR',
          metadataJson: {
            mode: this.paymentProvider.getMode(),
            obligationId: obligation.id,
          },
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorUserId: customerId,
          actorRole: 'CUSTOMER',
          action: 'RAZORPAY_OBLIGATION_ORDER_CREATED',
          entityType: 'PAYMENT_RECORD',
          entityId: rec.id,
          bookingId: obligation.bookingId,
          paymentRecordId: rec.id,
          summary: `Created Razorpay order ${order.id} for obligation ${obligation.id} (${formatPaise(outstandingPaise, 'INR')}).`,
        },
      })

      return rec
    })

    this.realtimeService.emitPaymentEvent({
      event: 'payment.initiated',
      customerId,
      ownerId: obligation.ownerId,
      bookingId: obligation.bookingId,
      payload: {
        bookingId: obligation.bookingId,
        bookingReference: obligation.booking.bookingReference,
        paymentRecordId: createdRecord.id,
        status: PaymentAttemptStatus.CREATED,
        amountPaise: outstandingPaise,
        currency: 'INR',
        occurredAt: new Date().toISOString(),
      },
    })

    return {
      reused: false,
      paymentRecordId: createdRecord.id,
      receiptReference,
      obligationId: obligation.id,
      bookingId: obligation.bookingId,
      bookingReference: obligation.booking.bookingReference,
      checkout: {
        keyId: this.paymentProvider.getPublicKeyId()!,
        orderId: order.id,
        amountPaise: outstandingPaise,
        amountFormatted: formatPaise(outstandingPaise, 'INR'),
        currency: 'INR',
        name: 'Parqorbit',
        description: `Parking Charges ${obligation.booking.bookingReference} — ${obligation.booking.listing.title}`,
        prefill: {
          name: obligation.booking.customer.customerProfile?.displayName ?? undefined,
          email: obligation.booking.customer.email,
        },
      },
    }
  }

  // ============================================================================
  // 3. SERVER-SIDE CHECKOUT SIGNATURE & INDEPENDENT PROVIDER VERIFICATION
  // ============================================================================

  async verifyCheckoutPayment(customerId: string, input: VerifyCheckoutInput) {
    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Online Razorpay payments are disabled in this environment.',
      )
    }

    // Step 1: Timing-safe HMAC-SHA256 verification of razorpay_order_id + "|" + razorpay_payment_id
    const signatureValid = this.paymentProvider.verifyCheckoutSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
    })

    if (!signatureValid) {
      throw new AppError(
        400,
        'PAYMENT_SIGNATURE_INVALID',
        'Razorpay payment signature verification failed.',
      )
    }

    // Step 2: Locate internal payment record and validate ownership & booking binding
    const paymentRecord = await this.prisma.paymentRecord.findUnique({
      where: { razorpayOrderId: input.razorpayOrderId },
      include: {
        booking: {
          include: {
            customer: { select: { id: true, email: true } },
            listing: { select: { id: true, title: true, ownerId: true } },
          },
        },
      },
    })

    if (!paymentRecord) {
      throw new AppError(
        404,
        'PAYMENT_VERIFICATION_FAILED',
        'No internal payment record found for the supplied Razorpay order ID.',
      )
    }

    if (paymentRecord.booking.customerId !== customerId) {
      throw new AppError(403, 'FORBIDDEN', 'This payment order does not belong to your account.')
    }

    if (input.bookingId && paymentRecord.bookingId !== input.bookingId) {
      throw new AppError(
        400,
        'PAYMENT_VERIFICATION_FAILED',
        'Supplied payment order does not match the specified booking.',
      )
    }

    if (input.paymentRecordId && paymentRecord.id !== input.paymentRecordId) {
      throw new AppError(
        400,
        'PAYMENT_VERIFICATION_FAILED',
        'Supplied payment order does not match the specified payment record.',
      )
    }

    // Prevent attaching a payment ID already bound to another payment record
    const otherWithSamePaymentId = await this.prisma.paymentRecord.findFirst({
      where: {
        razorpayPaymentId: input.razorpayPaymentId,
        id: { not: paymentRecord.id },
      },
      select: { id: true },
    })
    if (otherWithSamePaymentId) {
      throw new AppError(
        409,
        'PAYMENT_VERIFICATION_FAILED',
        'This Razorpay payment ID is already associated with another payment record.',
      )
    }

    // Idempotent replay: if already captured, return authoritative record without duplicate side effects
    if (
      paymentRecord.attemptStatus === PaymentAttemptStatus.CAPTURED ||
      paymentRecord.attemptStatus === PaymentAttemptStatus.REFUNDED ||
      paymentRecord.attemptStatus === PaymentAttemptStatus.PARTIALLY_REFUNDED
    ) {
      const full = await this.prisma.paymentRecord.findUniqueOrThrow({
        where: { id: paymentRecord.id },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })
      return {
        verified: true,
        captured: true,
        replayed: true,
        payment: serializePaymentRecord(full, 'CUSTOMER'),
      }
    }

    // Step 3: Independently fetch authoritative payment state from Razorpay
    let remotePayment = await this.paymentProvider.fetchPayment(input.razorpayPaymentId)

    if (remotePayment.orderId && remotePayment.orderId !== paymentRecord.razorpayOrderId) {
      throw new AppError(
        400,
        'PAYMENT_VERIFICATION_FAILED',
        'Razorpay payment does not belong to the expected order.',
      )
    }

    if (remotePayment.amount !== paymentRecord.amountPaise) {
      throw new AppError(
        400,
        'PAYMENT_AMOUNT_MISMATCH',
        'Captured payment amount does not match the authoritative order amount.',
      )
    }

    if (remotePayment.currency.toUpperCase() !== paymentRecord.currency.toUpperCase()) {
      throw new AppError(
        400,
        'PAYMENT_CURRENCY_MISMATCH',
        'Payment currency does not match the expected INR currency.',
      )
    }

    // Step 4: If authorized and auto-capture is enabled, attempt capture; NEVER confirm uncaptured authorized payments!
    if (remotePayment.status === 'authorized' && !remotePayment.captured) {
      if (this.paymentProvider.isAutoCapture()) {
        try {
          remotePayment = await this.paymentProvider.capturePayment(
            remotePayment.id,
            paymentRecord.amountPaise,
            paymentRecord.currency,
          )
        } catch {
          // Leave as AUTHORIZED; webhook/reconciliation will confirm once captured
        }
      }
    }

    if (remotePayment.status === 'captured' || remotePayment.captured) {
      const finalized = await this.finalizeCapturedPayment({
        paymentRecordId: paymentRecord.id,
        remotePayment,
        signatureVerified: true,
        source: 'CHECKOUT_VERIFY',
      })
      return {
        verified: true,
        captured: true,
        replayed: finalized.alreadyCaptured,
        exceptionRefundInitiated: finalized.exceptionRefundInitiated,
        payment: serializePaymentRecord(finalized.paymentRecord, 'CUSTOMER'),
      }
    }

    if (remotePayment.status === 'authorized') {
      const updated = await this.markPaymentAuthorized({
        paymentRecordId: paymentRecord.id,
        remotePayment,
        signatureVerified: true,
        source: 'CHECKOUT_VERIFY',
      })
      return {
        verified: true,
        captured: false,
        replayed: false,
        payment: serializePaymentRecord(updated, 'CUSTOMER'),
      }
    }

    if (remotePayment.status === 'failed') {
      const failed = await this.markPaymentFailed({
        paymentRecordId: paymentRecord.id,
        razorpayPaymentId: remotePayment.id,
        failureReason: remotePayment.errorDescription ?? 'Payment failed at gateway.',
        source: 'CHECKOUT_VERIFY',
      })
      return {
        verified: false,
        captured: false,
        replayed: false,
        payment: serializePaymentRecord(failed, 'CUSTOMER'),
      }
    }

    const latest = await this.prisma.paymentRecord.findUniqueOrThrow({
      where: { id: paymentRecord.id },
      include: PAYMENT_RECORD_DETAIL_INCLUDE,
    })
    return {
      verified: true,
      captured: false,
      replayed: false,
      payment: serializePaymentRecord(latest, 'CUSTOMER'),
    }
  }

  // ============================================================================
  // 4. AUTHORITATIVE CAPTURE FINALIZER (SHARED BY VERIFY, WEBHOOK & RECONCILE)
  // ============================================================================

  async markPaymentAuthorized(params: {
    paymentRecordId: string
    remotePayment: GatewayPaymentResult
    signatureVerified?: boolean
    source: 'CHECKOUT_VERIFY' | 'WEBHOOK' | 'RECONCILIATION'
  }) {
    const now = new Date()
    const record = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "payment_records" WHERE "id" = ${params.paymentRecordId}::uuid FOR UPDATE`
      const current = await tx.paymentRecord.findUniqueOrThrow({
        where: { id: params.paymentRecordId },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })

      // Never downgrade an already captured or refunded payment!
      if (
        current.attemptStatus === PaymentAttemptStatus.CAPTURED ||
        current.attemptStatus === PaymentAttemptStatus.REFUNDED ||
        current.attemptStatus === PaymentAttemptStatus.PARTIALLY_REFUNDED ||
        current.attemptStatus === PaymentAttemptStatus.REFUND_PENDING
      ) {
        return current
      }

      await tx.paymentRecord.update({
        where: { id: current.id },
        data: {
          razorpayPaymentId: params.remotePayment.id || current.razorpayPaymentId,
          razorpaySignatureVerified:
            params.signatureVerified ? true : current.razorpaySignatureVerified,
          attemptStatus: PaymentAttemptStatus.AUTHORIZED,
          status: PaymentStatus.AUTHORIZED,
          providerStatus: 'authorized',
          paymentMethod: params.remotePayment.method ?? current.paymentMethod,
          paymentMethodDetail: params.remotePayment.methodDetail ?? current.paymentMethodDetail,
          authorizedAt: current.authorizedAt ?? now,
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorRole: 'SYSTEM',
          action: 'PAYMENT_AUTHORIZED',
          entityType: 'PAYMENT_RECORD',
          entityId: current.id,
          bookingId: current.bookingId,
          paymentRecordId: current.id,
          summary: `Payment ${params.remotePayment.id} marked AUTHORIZED via ${params.source} (awaiting capture; booking NOT yet confirmed).`,
        },
      })

      return tx.paymentRecord.findUniqueOrThrow({
        where: { id: current.id },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })
    })

    this.realtimeService.emitPaymentEvent({
      event: 'payment.authorized',
      customerId: record.booking.customer.id,
      ownerId: record.booking.listing.ownerId,
      bookingId: record.bookingId,
      payload: {
        bookingId: record.bookingId,
        bookingReference: record.booking.bookingReference,
        paymentRecordId: record.id,
        status: PaymentAttemptStatus.AUTHORIZED,
        amountPaise: record.amountPaise,
        currency: record.currency,
        occurredAt: now.toISOString(),
      },
    })

    await this.emailService.sendPaymentNotificationSafe({
      to: record.booking.customer.email,
      eventType: 'CUSTOMER_PAYMENT_PENDING_VERIFICATION',
      details: {
        bookingReference: record.booking.bookingReference,
        receiptReference: record.receiptReference,
        razorpayPaymentId: record.razorpayPaymentId,
        listingTitle: record.booking.listing.title,
        amountFormatted: formatPaise(record.amountPaise, record.currency),
        status: 'AUTHORIZED (Awaiting Capture)',
        paymentMethod: record.paymentMethodDetail,
      },
    })

    return record
  }

  async markPaymentFailed(params: {
    paymentRecordId: string
    razorpayPaymentId?: string | null
    failureReason: string
    source: 'CHECKOUT_VERIFY' | 'WEBHOOK' | 'RECONCILIATION'
  }) {
    const now = new Date()
    let transitionedToFailed = false

    const record = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "payment_records" WHERE "id" = ${params.paymentRecordId}::uuid FOR UPDATE`
      const current = await tx.paymentRecord.findUniqueOrThrow({
        where: { id: params.paymentRecordId },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })

      // Out-of-order protection: NEVER regress CAPTURED/REFUNDED payments to FAILED!
      const nonRegressible: PaymentAttemptStatus[] = [
        PaymentAttemptStatus.CAPTURED,
        PaymentAttemptStatus.REFUND_PENDING,
        PaymentAttemptStatus.PARTIALLY_REFUNDED,
        PaymentAttemptStatus.REFUNDED,
      ]
      if (nonRegressible.includes(current.attemptStatus)) {
        return current
      }

      if (current.attemptStatus !== PaymentAttemptStatus.FAILED) {
        transitionedToFailed = true
      }

      await tx.paymentRecord.update({
        where: { id: current.id },
        data: {
          razorpayPaymentId:
            params.razorpayPaymentId && !current.razorpayPaymentId
              ? params.razorpayPaymentId
              : current.razorpayPaymentId,
          attemptStatus: PaymentAttemptStatus.FAILED,
          status: PaymentStatus.FAILED,
          providerStatus: 'failed',
          failureReason: params.failureReason,
          failedAt: current.failedAt ?? now,
        },
      })

      await tx.paymentAuditLog.create({
        data: {
          actorRole: 'SYSTEM',
          action: 'PAYMENT_FAILED',
          entityType: 'PAYMENT_RECORD',
          entityId: current.id,
          bookingId: current.bookingId,
          paymentRecordId: current.id,
          summary: `Payment attempt failed via ${params.source}: ${params.failureReason}`,
        },
      })

      return tx.paymentRecord.findUniqueOrThrow({
        where: { id: current.id },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })
    })

    if (transitionedToFailed) {
      this.realtimeService.emitPaymentEvent({
        event: 'payment.failed',
        customerId: record.booking.customer.id,
        ownerId: record.booking.listing.ownerId,
        bookingId: record.bookingId,
        payload: {
          bookingId: record.bookingId,
          bookingReference: record.booking.bookingReference,
          paymentRecordId: record.id,
          status: PaymentAttemptStatus.FAILED,
          amountPaise: record.amountPaise,
          currency: record.currency,
          occurredAt: now.toISOString(),
        },
      })

      await this.emailService.sendPaymentNotificationSafe({
        to: record.booking.customer.email,
        eventType: 'CUSTOMER_PAYMENT_FAILED',
        details: {
          bookingReference: record.booking.bookingReference,
          receiptReference: record.receiptReference,
          razorpayPaymentId: record.razorpayPaymentId,
          listingTitle: record.booking.listing.title,
          amountFormatted: formatPaise(record.amountPaise, record.currency),
          status: 'FAILED',
          reason: params.failureReason,
        },
      })
    }

    return record
  }

  async finalizeCapturedPayment(params: {
    paymentRecordId: string
    remotePayment: GatewayPaymentResult
    signatureVerified?: boolean
    source: 'CHECKOUT_VERIFY' | 'WEBHOOK' | 'RECONCILIATION'
  }) {
    const now = new Date()

    const txResult = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "payment_records" WHERE "id" = ${params.paymentRecordId}::uuid FOR UPDATE`

      const current = await tx.paymentRecord.findUniqueOrThrow({
        where: { id: params.paymentRecordId },
        include: {
          booking: {
            include: {
              listing: {
                include: {
                  owner: { select: { id: true, email: true } },
                  operatingHours: true,
                },
              },
              customer: { select: { id: true, email: true } },
              reservationHold: true,
              accessCredential: true,
              paymentObligation: true,
            },
          },
        },
      })

      // Idempotent guard: already finalized as CAPTURED/REFUNDED
      if (
        current.attemptStatus === PaymentAttemptStatus.CAPTURED ||
        current.attemptStatus === PaymentAttemptStatus.REFUND_PENDING ||
        current.attemptStatus === PaymentAttemptStatus.PARTIALLY_REFUNDED ||
        current.attemptStatus === PaymentAttemptStatus.REFUNDED
      ) {
        const full = await tx.paymentRecord.findUniqueOrThrow({
          where: { id: current.id },
          include: PAYMENT_RECORD_DETAIL_INCLUDE,
        })
        return {
          alreadyCaptured: true,
          unfulfillableCapacity: false,
          confirmedBooking: false,
          obligationPaid: false,
          paymentRecord: full,
          ledger: null,
        }
      }

      if (params.remotePayment.amount !== current.amountPaise) {
        throw new AppError(
          400,
          'PAYMENT_AMOUNT_MISMATCH',
          'Captured payment amount does not match internal payment record.',
        )
      }

      if (params.remotePayment.currency.toUpperCase() !== current.currency.toUpperCase()) {
        throw new AppError(
          400,
          'PAYMENT_CURRENCY_MISMATCH',
          'Captured payment currency does not match internal payment record.',
        )
      }

      const booking = current.booking
      const isUpfront = current.purpose === PaymentPurpose.UPFRONT_BOOKING

      if (isUpfront) {
        // Lock booking row + check whether reservation hold expired or booking was already expired/cancelled
        await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`

        const holdExpired =
          booking.status === BookingStatus.EXPIRED ||
          booking.status === BookingStatus.CANCELLED ||
          (booking.holdExpiresAt !== null && booking.holdExpiresAt.getTime() <= now.getTime())

        let capacityRevalidated = !holdExpired

        if (holdExpired && booking.status !== BookingStatus.CANCELLED) {
          // Section 5 rule: Revalidate capacity inside transaction; NEVER overbook!
          try {
            await this.availabilityService.lockAndVerifyCapacityInTx(tx, {
              listingId: booking.listingId,
              vehicleType: booking.vehicleType,
              startTime: booking.startTime,
              endTime: booking.endTime,
              bufferMinutes: booking.listing.bufferMinutes,
              operatingHours: booking.listing.operatingHours,
              excludeBookingId: booking.id,
              now,
            })
            capacityRevalidated = true
          } catch {
            capacityRevalidated = false
          }
        }

        if (!capacityRevalidated) {
          // Captured payment after hold expiry with NO available capacity -> create exception & auto-refund!
          await tx.paymentRecord.update({
            where: { id: current.id },
            data: {
              razorpayPaymentId: params.remotePayment.id,
              externalReference: params.remotePayment.id,
              razorpaySignatureVerified:
                params.signatureVerified ? true : current.razorpaySignatureVerified,
              attemptStatus: PaymentAttemptStatus.CAPTURED,
              status: PaymentStatus.REQUIRES_REVIEW,
              providerStatus: 'captured',
              paymentMethod: params.remotePayment.method,
              paymentMethodDetail: params.remotePayment.methodDetail,
              gatewayFeePaise: params.remotePayment.feePaise,
              gatewayTaxPaise: params.remotePayment.taxPaise,
              capturedAt: now,
              failureReason:
                'Payment captured after reservation hold expired and parking capacity is no longer available.',
            },
          })

          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status:
                booking.status === BookingStatus.CANCELLED
                  ? BookingStatus.CANCELLED
                  : BookingStatus.EXPIRED,
              paymentStatus: PaymentStatus.REQUIRES_REVIEW,
            },
          })

          await tx.paymentReconciliationRecord.create({
            data: {
              paymentRecordId: current.id,
              bookingId: booking.id,
              triggerSource: params.source,
              previousState: booking.status,
              providerState: 'captured',
              resultingState: 'REQUIRES_REVIEW',
              status: ReconciliationStatus.EXCEPTION,
              discrepancyCode: 'UNFULFILLABLE_EXPIRED_HOLD',
              discrepancyDetails:
                'Razorpay captured payment after hold expiration and capacity could not be reallocated without overbooking.',
              resolutionAction: 'Automatic full refund initiated via RefundService.',
            },
          })

          await tx.paymentAuditLog.create({
            data: {
              actorRole: 'SYSTEM',
              action: 'CAPTURED_PAYMENT_UNFULFILLABLE',
              entityType: 'PAYMENT_RECORD',
              entityId: current.id,
              bookingId: booking.id,
              paymentRecordId: current.id,
              summary: `Captured payment ${params.remotePayment.id} arrived after hold expiry with no remaining capacity; triggering automatic full refund.`,
            },
          })

          const full = await tx.paymentRecord.findUniqueOrThrow({
            where: { id: current.id },
            include: PAYMENT_RECORD_DETAIL_INCLUDE,
          })

          return {
            alreadyCaptured: false,
            unfulfillableCapacity: true,
            confirmedBooking: false,
            obligationPaid: false,
            paymentRecord: full,
            ledger: null,
          }
        }

        // Atomically mark PaymentRecord CAPTURED, convert hold, confirm Booking, issue single-use QR, update Obligation, create Earnings Ledger!
        await tx.paymentRecord.update({
          where: { id: current.id },
          data: {
            razorpayPaymentId: params.remotePayment.id,
            externalReference: params.remotePayment.id,
            razorpaySignatureVerified:
              params.signatureVerified ? true : current.razorpaySignatureVerified,
            attemptStatus: PaymentAttemptStatus.CAPTURED,
            status: PaymentStatus.PAID,
            providerStatus: 'captured',
            paymentMethod: params.remotePayment.method,
            paymentMethodDetail: params.remotePayment.methodDetail,
            gatewayFeePaise: params.remotePayment.feePaise,
            gatewayTaxPaise: params.remotePayment.taxPaise,
            capturedAt: now,
            failureReason: null,
          },
        })

        if (booking.reservationHold) {
          await tx.reservationHold.update({
            where: { id: booking.reservationHold.id },
            data: { status: HoldStatus.CONVERTED, releasedAt: now },
          })
        }

        await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: BookingStatus.CONFIRMED,
            paymentStatus: PaymentStatus.PAID,
            amountPayableNowPaise: 0,
            holdExpiresAt: null,
          },
        })

        // Issue single-use cryptographic QR credential if not already issued
        if (!booking.accessCredential) {
          const cred = this.qrService.generate()
          const validFrom = new Date(
            booking.startTime.getTime() - this.config.BOOKING_CHECKIN_EARLY_MINUTES * 60_000,
          )
          await tx.bookingAccessCredential.create({
            data: {
              bookingId: booking.id,
              tokenHash: cred.tokenHash,
              tokenEncrypted: cred.tokenEncrypted,
              status: AccessCredentialStatus.ACTIVE,
              validFrom,
              validUntil: booking.endTime,
            },
          })
        }

        if (booking.paymentObligation) {
          const nextPaid = booking.paymentObligation.paidAmountPaise + current.amountPaise
          const targetTotal =
            booking.paymentObligation.finalAmountPaise ??
            booking.paymentObligation.estimatedAmountPaise
          const nextDue = Math.max(0, targetTotal - nextPaid)
          await tx.paymentObligation.update({
            where: { id: booking.paymentObligation.id },
            data: {
              paidAmountPaise: nextPaid,
              dueAmountPaise: nextDue,
              status: nextDue === 0 ? PaymentStatus.PAID : PaymentStatus.PARTIALLY_PAID,
              notes: `Upfront Razorpay payment ${params.remotePayment.id} captured.`,
            },
          })
        }

        await tx.bookingStatusHistory.create({
          data: {
            bookingId: booking.id,
            actorUserId: booking.customerId,
            previousStatus: booking.status,
            newStatus: BookingStatus.CONFIRMED,
            reason: holdExpired
              ? `Payment ${params.remotePayment.id} captured after hold expiry; capacity revalidated and booking confirmed.`
              : `Upfront Razorpay payment ${params.remotePayment.id} verified captured (${params.source}).`,
          },
        })

        const ledger = await this.earningsService.recordCapturedPaymentEarningsInTx(tx, {
          paymentRecordId: current.id,
          bookingId: booking.id,
          ownerId: booking.listing.ownerId,
          policy: booking.paymentPolicy,
          grossAmountPaise: current.amountPaise,
          baseAmountPaise: booking.baseAmountPaise,
          gatewayFeePaise: params.remotePayment.feePaise ?? 0,
          gatewayTaxPaise: params.remotePayment.taxPaise ?? 0,
          currency: current.currency,
          bookingCompleted: false,
          now,
        })

        await tx.paymentAuditLog.create({
          data: {
            actorRole: 'SYSTEM',
            action: 'PAYMENT_CAPTURED_BOOKING_CONFIRMED',
            entityType: 'PAYMENT_RECORD',
            entityId: current.id,
            bookingId: booking.id,
            paymentRecordId: current.id,
            summary: `Captured ${formatPaise(current.amountPaise, current.currency)} (${params.remotePayment.id}); booking ${booking.bookingReference} confirmed.`,
          },
        })

        const full = await tx.paymentRecord.findUniqueOrThrow({
          where: { id: current.id },
          include: PAYMENT_RECORD_DETAIL_INCLUDE,
        })

        return {
          alreadyCaptured: false,
          unfulfillableCapacity: false,
          confirmedBooking: true,
          obligationPaid: false,
          paymentRecord: full,
          ledger,
        }
      }

      // POST_PARKING_OBLIGATION / OVERTIME_BALANCE capture flow
      await tx.$queryRaw`SELECT "id" FROM "payment_obligations" WHERE "booking_id" = ${booking.id}::uuid FOR UPDATE`

      await tx.paymentRecord.update({
        where: { id: current.id },
        data: {
          razorpayPaymentId: params.remotePayment.id,
          externalReference: params.remotePayment.id,
          razorpaySignatureVerified:
            params.signatureVerified ? true : current.razorpaySignatureVerified,
          attemptStatus: PaymentAttemptStatus.CAPTURED,
          status: PaymentStatus.PAID,
          providerStatus: 'captured',
          paymentMethod: params.remotePayment.method,
          paymentMethodDetail: params.remotePayment.methodDetail,
          gatewayFeePaise: params.remotePayment.feePaise,
          gatewayTaxPaise: params.remotePayment.taxPaise,
          capturedAt: now,
          failureReason: null,
        },
      })

      let obligationFullyPaid = true
      if (booking.paymentObligation) {
        const nextPaid = booking.paymentObligation.paidAmountPaise + current.amountPaise
        const authoritativeTotal =
          booking.paymentObligation.finalAmountPaise ??
          booking.paymentObligation.estimatedAmountPaise
        const nextDue = Math.max(0, authoritativeTotal - nextPaid)
        obligationFullyPaid = nextDue === 0
        const nextStatus = obligationFullyPaid
          ? PaymentStatus.PAID
          : PaymentStatus.PARTIALLY_PAID

        await tx.paymentObligation.update({
          where: { id: booking.paymentObligation.id },
          data: {
            paidAmountPaise: nextPaid,
            dueAmountPaise: nextDue,
            status: nextStatus,
            notes: obligationFullyPaid
              ? `Settled via Razorpay payment ${params.remotePayment.id}.`
              : `Partial Razorpay payment ${params.remotePayment.id} captured; remaining balance ${formatPaise(nextDue, current.currency)}.`,
          },
        })

        await tx.booking.update({
          where: { id: booking.id },
          data: {
            paymentStatus: nextStatus,
            amountPayableLaterPaise: nextDue,
          },
        })
      }

      const ledger = await this.earningsService.recordCapturedPaymentEarningsInTx(tx, {
        paymentRecordId: current.id,
        bookingId: booking.id,
        ownerId: booking.listing.ownerId,
        policy: booking.paymentPolicy,
        grossAmountPaise: current.amountPaise,
        baseAmountPaise: current.amountPaise,
        gatewayFeePaise: params.remotePayment.feePaise ?? 0,
        gatewayTaxPaise: params.remotePayment.taxPaise ?? 0,
        currency: current.currency,
        bookingCompleted: booking.status === BookingStatus.COMPLETED,
        now,
      })

      await tx.paymentAuditLog.create({
        data: {
          actorRole: 'SYSTEM',
          action: 'OBLIGATION_PAYMENT_CAPTURED',
          entityType: 'PAYMENT_RECORD',
          entityId: current.id,
          bookingId: booking.id,
          paymentRecordId: current.id,
          summary: `Captured ${formatPaise(current.amountPaise, current.currency)} (${params.remotePayment.id}) against payment obligation for ${booking.bookingReference}.`,
        },
      })

      const full = await tx.paymentRecord.findUniqueOrThrow({
        where: { id: current.id },
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
      })

      return {
        alreadyCaptured: false,
        unfulfillableCapacity: false,
        confirmedBooking: false,
        obligationPaid: obligationFullyPaid,
        paymentRecord: full,
        ledger,
      }
    })

    if (txResult.alreadyCaptured) {
      return { ...txResult, exceptionRefundInitiated: false }
    }

    const rec = txResult.paymentRecord

    // Post-commit: handle unfulfillable expired hold auto-refund workflow
    if (txResult.unfulfillableCapacity) {
      let exceptionRefundInitiated = false
      try {
        await this.refundService.initiateRefund({
          paymentRecordId: rec.id,
          actorUserId: null,
          actorRole: 'SYSTEM',
          input: {
            amountPaise: rec.amountPaise,
            reason:
              'Automatic full refund: payment captured after reservation hold expired and parking capacity was no longer available.',
            reasonCategory: RefundReasonCategory.UNFULFILLABLE_EXPIRED_HOLD,
            speed: 'normal',
            idempotencyKey: `auto_unfulfillable_${rec.id}`,
          },
        })
        exceptionRefundInitiated = true
      } catch {
        // Exception is already logged in PaymentReconciliationRecord for admin manual action
      }

      if (this.config.ADMIN_ALERT_EMAIL) {
        await this.emailService.sendPaymentNotificationSafe({
          to: this.config.ADMIN_ALERT_EMAIL,
          eventType: 'ADMIN_PAYMENT_EXCEPTION',
          details: {
            bookingReference: rec.booking.bookingReference,
            razorpayPaymentId: rec.razorpayPaymentId,
            amountFormatted: formatPaise(rec.amountPaise, rec.currency),
            status: 'UNFULFILLABLE_EXPIRED_HOLD',
            reason: exceptionRefundInitiated
              ? 'Payment captured after hold expiry with no capacity. Automatic full refund initiated.'
              : 'Payment captured after hold expiry with no capacity. Automatic refund FAILED — manual admin refund required.',
          },
        })
      }

      return { ...txResult, exceptionRefundInitiated }
    }

    // Post-commit Socket.IO events (ONLY after DB transaction committed!)
    this.realtimeService.emitPaymentEvent({
      event: txResult.confirmedBooking ? 'payment.captured' : 'payment.obligation_paid',
      customerId: rec.booking.customer.id,
      ownerId: rec.booking.listing.ownerId,
      bookingId: rec.bookingId,
      payload: {
        bookingId: rec.bookingId,
        bookingReference: rec.booking.bookingReference,
        paymentRecordId: rec.id,
        status: PaymentAttemptStatus.CAPTURED,
        amountPaise: rec.amountPaise,
        currency: rec.currency,
        occurredAt: now.toISOString(),
      },
    })

    if (txResult.confirmedBooking) {
      this.realtimeService.emitBookingEvent({
        event: 'booking.confirmed',
        customerId: rec.booking.customer.id,
        ownerId: rec.booking.listing.ownerId,
        payload: {
          bookingId: rec.bookingId,
          bookingReference: rec.booking.bookingReference,
          listingId: rec.booking.listing.id,
          status: BookingStatus.CONFIRMED,
          paymentStatus: PaymentStatus.PAID,
          occurredAt: now.toISOString(),
        },
      })
    }

    if (txResult.ledger) {
      this.realtimeService.emitPaymentEvent({
        event: 'owner.earnings.updated',
        ownerId: rec.booking.listing.ownerId,
        bookingId: rec.bookingId,
        payload: {
          bookingId: rec.bookingId,
          bookingReference: rec.booking.bookingReference,
          paymentRecordId: rec.id,
          status: txResult.ledger.settlementStatus,
          amountPaise: txResult.ledger.netEarningsPaise,
          currency: txResult.ledger.currency,
          occurredAt: now.toISOString(),
        },
      })
    }

    // Non-fatal Parqorbit-branded payment receipt & owner notifications
    const baseEmailDetails = {
      bookingReference: rec.booking.bookingReference,
      receiptReference: rec.receiptReference,
      razorpayPaymentId: rec.razorpayPaymentId,
      listingTitle: rec.booking.listing.title,
      amountFormatted: formatPaise(rec.amountPaise, rec.currency),
      status: 'CAPTURED / PAID',
      paymentMethod: rec.paymentMethodDetail,
      commissionFormatted: txResult.ledger
        ? formatPaise(txResult.ledger.commissionAmountPaise, rec.currency)
        : null,
      netEarningsFormatted: txResult.ledger
        ? formatPaise(txResult.ledger.netEarningsPaise, rec.currency)
        : null,
      occurredAtIso: now.toISOString(),
    }

    await Promise.all([
      this.emailService.sendPaymentNotificationSafe({
        to: rec.booking.customer.email,
        eventType: 'CUSTOMER_PAYMENT_SUCCESS',
        details: baseEmailDetails,
      }),
      this.emailService.sendPaymentNotificationSafe({
        to: rec.booking.customer.email,
        eventType: 'CUSTOMER_PAYMENT_RECEIPT',
        details: baseEmailDetails,
      }),
      this.emailService.sendPaymentNotificationSafe({
        to: rec.booking.listing.owner.email,
        eventType: txResult.confirmedBooking ? 'OWNER_PAYMENT_RECEIVED' : 'OWNER_POST_PARKING_PAID',
        details: baseEmailDetails,
      }),
      this.emailService.sendPaymentNotificationSafe({
        to: rec.booking.listing.owner.email,
        eventType: 'OWNER_EARNINGS_UPDATED',
        details: baseEmailDetails,
      }),
    ])

    if (this.monetizationService) {
      await this.monetizationService.handleBookingCompletedOrPaid(rec.bookingId)
    }

    return { ...txResult, exceptionRefundInitiated: false }
  }

  // ============================================================================
  // 5. CUSTOMER & ADMIN PAYMENT HISTORY, OBLIGATIONS & RECEIPTS
  // ============================================================================

  async listCustomerPayments(customerId: string, query: CustomerPaymentsQuery) {
    const skip = (query.page - 1) * query.limit
    const where: Prisma.PaymentRecordWhereInput = {
      booking: { customerId },
      ...(query.status ? { attemptStatus: query.status } : {}),
      ...(query.bookingId ? { bookingId: query.bookingId } : {}),
    }

    const [items, total] = await Promise.all([
      this.prisma.paymentRecord.findMany({
        where,
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.paymentRecord.count({ where }),
    ])

    return {
      payments: items.map((r) => serializePaymentRecord(r, 'CUSTOMER')),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getCustomerPaymentById(customerId: string, paymentId: string) {
    if (!isUuid(paymentId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }
    const record = await this.prisma.paymentRecord.findFirst({
      where: { id: paymentId, booking: { customerId } },
      include: PAYMENT_RECORD_DETAIL_INCLUDE,
    })
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }
    return serializePaymentRecord(record, 'CUSTOMER')
  }

  async listBookingPayments(
    actorUserId: string,
    isAdmin: boolean,
    bookingId: string,
  ) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, customerId: true, listing: { select: { ownerId: true } } },
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    const audience: 'CUSTOMER' | 'OWNER' | 'ADMIN' = isAdmin
      ? 'ADMIN'
      : booking.customerId === actorUserId
        ? 'CUSTOMER'
        : booking.listing.ownerId === actorUserId
          ? 'OWNER'
          : (() => {
              throw new AppError(403, 'FORBIDDEN', 'You do not have access to this booking.')
            })()

    const items = await this.prisma.paymentRecord.findMany({
      where: { bookingId },
      include: PAYMENT_RECORD_DETAIL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    })
    return items.map((r) => serializePaymentRecord(r, audience))
  }

  async listCustomerObligations(customerId: string, query: CustomerObligationsQuery) {
    const skip = (query.page - 1) * query.limit
    const where: Prisma.PaymentObligationWhereInput = {
      customerId,
      ...(query.status ? { status: query.status } : {}),
    }

    const [items, total] = await Promise.all([
      this.prisma.paymentObligation.findMany({
        where,
        include: {
          booking: {
            select: {
              id: true,
              bookingReference: true,
              status: true,
              selectedPaymentMode: true,
              startTime: true,
              endTime: true,
              listing: { select: { id: true, title: true, city: true } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.paymentObligation.count({ where }),
    ])

    return {
      obligations: items.map((o) => ({
        id: o.id,
        bookingId: o.bookingId,
        bookingReference: o.booking.bookingReference,
        bookingStatus: o.booking.status,
        selectedPaymentMode: o.booking.selectedPaymentMode,
        listingTitle: o.booking.listing.title,
        listingCity: o.booking.listing.city,
        currency: o.currency,
        estimatedAmountPaise: o.estimatedAmountPaise,
        estimatedFormatted: formatPaise(o.estimatedAmountPaise, o.currency),
        finalAmountPaise: o.finalAmountPaise,
        finalFormatted: o.finalAmountPaise !== null ? formatPaise(o.finalAmountPaise, o.currency) : null,
        paidAmountPaise: o.paidAmountPaise,
        paidFormatted: formatPaise(o.paidAmountPaise, o.currency),
        dueAmountPaise: o.dueAmountPaise,
        dueFormatted: formatPaise(o.dueAmountPaise, o.currency),
        status: o.status,
        payable:
          o.dueAmountPaise > 0 &&
          o.status !== PaymentStatus.PAID &&
          o.booking.status !== BookingStatus.CANCELLED &&
          o.booking.status !== BookingStatus.EXPIRED,
        dueAt: o.dueAt?.toISOString() ?? null,
        notes: o.notes,
        updatedAt: o.updatedAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getCustomerObligationById(customerId: string, obligationId: string) {
    if (!isUuid(obligationId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment obligation not found.')
    }
    const o = await this.prisma.paymentObligation.findFirst({
      where: { id: obligationId, customerId },
      include: {
        booking: {
          select: {
            id: true,
            bookingReference: true,
            status: true,
            selectedPaymentMode: true,
            listing: { select: { id: true, title: true, city: true } },
          },
        },
        paymentRecords: {
          include: PAYMENT_RECORD_DETAIL_INCLUDE,
          orderBy: { createdAt: 'desc' },
        },
      },
    })
    if (!o) {
      throw new AppError(404, 'NOT_FOUND', 'Payment obligation not found.')
    }
    return {
      id: o.id,
      bookingId: o.bookingId,
      bookingReference: o.booking.bookingReference,
      bookingStatus: o.booking.status,
      listingTitle: o.booking.listing.title,
      currency: o.currency,
      estimatedAmountPaise: o.estimatedAmountPaise,
      finalAmountPaise: o.finalAmountPaise,
      paidAmountPaise: o.paidAmountPaise,
      dueAmountPaise: o.dueAmountPaise,
      dueFormatted: formatPaise(o.dueAmountPaise, o.currency),
      status: o.status,
      notes: o.notes,
      payments: o.paymentRecords.map((p) => serializePaymentRecord(p, 'CUSTOMER')),
    }
  }

  async listAdminPayments(query: AdminPaymentsQuery) {
    const skip = (query.page - 1) * query.limit
    const where: Prisma.PaymentRecordWhereInput = {
      ...(query.status ? { attemptStatus: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { razorpayOrderId: { contains: query.search, mode: 'insensitive' } },
              { razorpayPaymentId: { contains: query.search, mode: 'insensitive' } },
              { receiptReference: { contains: query.search, mode: 'insensitive' } },
              { booking: { bookingReference: { contains: query.search, mode: 'insensitive' } } },
              { booking: { customer: { email: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    }

    if (query.dateFrom || query.dateTo) {
      where.createdAt = {
        ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
        ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
      }
    }

    const [
      items,
      total,
      capturedAgg,
      pendingCount,
      failedCount,
      pendingRefundCount,
      processedRefundAgg,
      outstandingObligationsAgg,
      pendingEarningsAgg,
    ] = await Promise.all([
      this.prisma.paymentRecord.findMany({
        where,
        include: PAYMENT_RECORD_DETAIL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.paymentRecord.count({ where }),
      this.prisma.paymentRecord.aggregate({
        where: {
          attemptStatus: {
            in: [
              PaymentAttemptStatus.CAPTURED,
              PaymentAttemptStatus.PARTIALLY_REFUNDED,
              PaymentAttemptStatus.REFUND_PENDING,
              PaymentAttemptStatus.REFUNDED,
            ],
          },
        },
        _count: { id: true },
        _sum: { amountPaise: true },
      }),
      this.prisma.paymentRecord.count({
        where: {
          attemptStatus: {
            in: [
              PaymentAttemptStatus.CREATED,
              PaymentAttemptStatus.PENDING,
              PaymentAttemptStatus.AUTHORIZED,
            ],
          },
        },
      }),
      this.prisma.paymentRecord.count({
        where: { attemptStatus: PaymentAttemptStatus.FAILED },
      }),
      this.prisma.paymentRefund.count({ where: { status: 'PENDING' } }),
      this.prisma.paymentRefund.aggregate({
        where: { status: 'PROCESSED' },
        _count: { id: true },
        _sum: { amountPaise: true },
      }),
      this.prisma.paymentObligation.aggregate({
        where: { dueAmountPaise: { gt: 0 }, status: { in: [PaymentStatus.PAYMENT_DUE, PaymentStatus.PARTIALLY_PAID] } },
        _count: { id: true },
        _sum: { dueAmountPaise: true },
      }),
      this.prisma.ownerEarningsLedger.aggregate({
        where: { settlementStatus: { in: ['NOT_CONFIGURED', 'PENDING', 'ON_HOLD'] } },
        _sum: { netEarningsPaise: true },
      }),
    ])

    const capturedCount = capturedAgg['_count'].id
    const capturedTotalPaise = capturedAgg['_sum'].amountPaise ?? 0
    const processedRefundCount = processedRefundAgg['_count'].id
    const processedRefundTotalPaise = processedRefundAgg['_sum'].amountPaise ?? 0
    const outstandingObligationsCount = outstandingObligationsAgg['_count'].id
    const outstandingObligationsPaise = outstandingObligationsAgg['_sum'].dueAmountPaise ?? 0
    const pendingOwnerEarningsPaise = pendingEarningsAgg['_sum'].netEarningsPaise ?? 0

    return {
      summary: {
        paymentsEnabled: this.paymentProvider.isEnabled(),
        mode: this.paymentProvider.getMode(),
        routeEnabled: this.paymentProvider.isRouteEnabled(),
        capturedCount,
        capturedTotalPaise,
        capturedTotalFormatted: formatPaise(capturedTotalPaise, 'INR'),
        pendingCount,
        failedCount,
        pendingRefundCount,
        processedRefundCount,
        processedRefundTotalPaise,
        processedRefundTotalFormatted: formatPaise(processedRefundTotalPaise, 'INR'),
        outstandingObligationsCount,
        outstandingObligationsPaise,
        outstandingObligationsFormatted: formatPaise(outstandingObligationsPaise, 'INR'),
        pendingOwnerEarningsPaise,
        pendingOwnerEarningsFormatted: formatPaise(pendingOwnerEarningsPaise, 'INR'),
      },
      payments: items.map((r) => serializePaymentRecord(r, 'ADMIN')),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getAdminPaymentById(paymentId: string) {
    if (!isUuid(paymentId)) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }
    const record = await this.prisma.paymentRecord.findUnique({
      where: { id: paymentId },
      include: PAYMENT_RECORD_DETAIL_INCLUDE,
    })
    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Payment record not found.')
    }

    const [webhooks, auditLogs] = await Promise.all([
      this.prisma.paymentWebhookEvent.findMany({
        where: {
          OR: [
            ...(record.razorpayOrderId ? [{ razorpayOrderId: record.razorpayOrderId }] : []),
            ...(record.razorpayPaymentId ? [{ razorpayPaymentId: record.razorpayPaymentId }] : []),
          ],
        },
        orderBy: { receivedAt: 'desc' },
        take: 25,
      }),
      this.prisma.paymentAuditLog.findMany({
        where: {
          OR: [{ paymentRecordId: record.id }, { bookingId: record.bookingId }],
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ])

    return {
      payment: serializePaymentRecord(record, 'ADMIN'),
      webhooks: webhooks.map((w) => ({
        id: w.id,
        eventId: w.eventId,
        eventType: w.eventType,
        status: w.status,
        attempts: w.attempts,
        lastError: w.lastError,
        receivedAt: w.receivedAt.toISOString(),
        processedAt: w.processedAt?.toISOString() ?? null,
      })),
      auditLogs: auditLogs.map((a) => ({
        id: a.id,
        actorRole: a.actorRole,
        action: a.action,
        summary: a.summary,
        createdAt: a.createdAt.toISOString(),
      })),
    }
  }
}
