import {
  CommissionBasis,
  CommissionType,
  PaymentAttemptStatus,
  PaymentPolicy,
  PaymentStatus,
  ReconciliationStatus,
  RefundReasonCategory,
  RefundStatus,
  type Prisma,
} from '@prisma/client'
import { z } from 'zod'
import { formatPaise } from '../bookings/pricing.service.js'

// ============================================================================
// ZOD SCHEMAS (STRICT ANTI-TAMPERING)
// ============================================================================

export const createOrderRequestSchema = z
  .object({
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict()

export const verifyCheckoutSchema = z
  .object({
    bookingId: z.string().uuid().optional(),
    paymentRecordId: z.string().uuid().optional(),
    razorpayOrderId: z.string().trim().min(4).max(64),
    razorpayPaymentId: z.string().trim().min(4).max(64),
    razorpaySignature: z.string().trim().min(16).max(256),
  })
  .strict()

export const createRefundSchema = z
  .object({
    amountPaise: z.number().int().positive().optional(),
    reason: z.string().trim().min(4, 'Please provide a clear refund reason.').max(500),
    reasonCategory: z.nativeEnum(RefundReasonCategory).optional(),
    speed: z.enum(['normal', 'optimum']).default('normal'),
    idempotencyKey: z.string().trim().min(6).max(128).optional(),
  })
  .strict()

export const customerPaymentsQuerySchema = z.object({
  status: z.nativeEnum(PaymentAttemptStatus).optional(),
  bookingId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const customerObligationsQuerySchema = z.object({
  status: z.nativeEnum(PaymentStatus).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const refundsListQuerySchema = z.object({
  status: z.nativeEnum(RefundStatus).optional(),
  bookingId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const ownerFinanceQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const onboardLinkedAccountSchema = z
  .object({
    legalBusinessName: z.string().trim().min(2).max(180),
    businessType: z
      .enum(['individual', 'proprietorship', 'partnership', 'private_limited', 'public_limited', 'llp', 'trust', 'society'])
      .default('individual'),
    contactEmail: z.string().trim().email().max(320).optional(),
    tncAccepted: z.literal(true, {
      errorMap: () => ({ message: 'You must accept Razorpay Route linked-account terms.' }),
    }),
  })
  .strict()

export const initiateOwnerTransferSchema = z
  .object({
    onHold: z.boolean().optional(),
    onHoldHours: z.number().int().min(1).max(720).optional(),
  })
  .strict()

export const adminPaymentsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.nativeEnum(PaymentAttemptStatus).optional(),
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminReconciliationQuerySchema = z.object({
  status: z.nativeEnum(ReconciliationStatus).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const commissionConfigSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    isActive: z.boolean().default(false),
    commissionType: z.nativeEnum(CommissionType),
    commissionBasis: z.nativeEnum(CommissionBasis).default(CommissionBasis.GROSS_BOOKING),
    percentageBps: z.number().int().min(0).max(10000).nullable().optional(),
    fixedAmountPaise: z.number().int().min(0).max(10_000_000).nullable().optional(),
    effectiveFrom: z.coerce.date(),
    effectiveUntil: z.coerce.date().nullable().optional(),
    appliesToPolicy: z.nativeEnum(PaymentPolicy).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.commissionType === CommissionType.PERCENTAGE && (val.percentageBps === null || val.percentageBps === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['percentageBps'],
        message: 'percentageBps is required when commissionType is PERCENTAGE.',
      })
    }
    if (val.commissionType === CommissionType.FIXED && (val.fixedAmountPaise === null || val.fixedAmountPaise === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fixedAmountPaise'],
        message: 'fixedAmountPaise is required when commissionType is FIXED.',
      })
    }
    if (val.effectiveUntil && val.effectiveUntil <= val.effectiveFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['effectiveUntil'],
        message: 'effectiveUntil must be later than effectiveFrom.',
      })
    }
  })

// ============================================================================
// COMMISSION CALCULATION (NEVER INVENTS A DEFAULT COMMERCIAL RATE)
// ============================================================================

export interface ActiveCommissionRule {
  id: string
  name: string
  commissionType: CommissionType
  commissionBasis: CommissionBasis
  percentageBps: number | null
  fixedAmountPaise: number | null
}

export function calculateCommissionPaise(params: {
  grossAmountPaise: number
  baseAmountPaise: number
  rule: ActiveCommissionRule | null
}): { commissionAmountPaise: number; commissionLabel: string } {
  if (!params.rule) {
    return {
      commissionAmountPaise: 0,
      commissionLabel: 'Not configured (0% applied)',
    }
  }

  const basisAmount =
    params.rule.commissionBasis === CommissionBasis.BASE_AMOUNT
      ? Math.max(0, params.baseAmountPaise)
      : Math.max(0, params.grossAmountPaise)

  if (params.rule.commissionType === CommissionType.PERCENTAGE) {
    const bps = Math.max(0, Math.min(10_000, params.rule.percentageBps ?? 0))
    const raw = Math.round((basisAmount * bps) / 10_000)
    const clamped = Math.min(params.grossAmountPaise, raw)
    return {
      commissionAmountPaise: clamped,
      commissionLabel: `${params.rule.name} (${(bps / 100).toFixed(2)}%)`,
    }
  }

  const fixed = Math.max(0, params.rule.fixedAmountPaise ?? 0)
  const clamped = Math.min(params.grossAmountPaise, fixed)
  return {
    commissionAmountPaise: clamped,
    commissionLabel: `${params.rule.name} (Fixed ${formatPaise(clamped, 'INR')})`,
  }
}

// ============================================================================
// PRISMA INCLUDES & SAFE SERIALIZERS (ZERO SECRETS / ZERO SENSITIVE CARD DATA)
// ============================================================================

export const PAYMENT_RECORD_DETAIL_INCLUDE = {
  booking: {
    select: {
      id: true,
      bookingReference: true,
      status: true,
      paymentPolicy: true,
      selectedPaymentMode: true,
      paymentStatus: true,
      vehicleType: true,
      vehiclePlateNumber: true,
      startTime: true,
      endTime: true,
      totalAmountPaise: true,
      finalAmountPaise: true,
      currency: true,
      customer: {
        select: {
          id: true,
          email: true,
          customerProfile: { select: { displayName: true } },
        },
      },
      listing: {
        select: {
          id: true,
          title: true,
          city: true,
          state: true,
          ownerId: true,
          owner: {
            select: {
              id: true,
              email: true,
              ownerProfile: { select: { businessName: true } },
            },
          },
        },
      },
    },
  },
  obligation: {
    select: {
      id: true,
      estimatedAmountPaise: true,
      finalAmountPaise: true,
      paidAmountPaise: true,
      dueAmountPaise: true,
      status: true,
    },
  },
  refunds: {
    orderBy: { createdAt: 'desc' as const },
  },
  reconciliationRecords: {
    orderBy: { createdAt: 'desc' as const },
    take: 10,
  },
} satisfies Prisma.PaymentRecordInclude

export type PaymentRecordWithDetail = Prisma.PaymentRecordGetPayload<{
  include: typeof PAYMENT_RECORD_DETAIL_INCLUDE
}>

export function serializePaymentRecord(
  record: PaymentRecordWithDetail,
  audience: 'CUSTOMER' | 'OWNER' | 'ADMIN',
) {
  return {
    id: record.id,
    bookingId: record.bookingId,
    bookingReference: record.booking.bookingReference,
    bookingStatus: record.booking.status,
    listingId: record.booking.listing.id,
    listingTitle: record.booking.listing.title,
    listingCity: record.booking.listing.city,
    paymentObligationId: record.paymentObligationId,
    provider: record.provider,
    purpose: record.purpose,
    attemptStatus: record.attemptStatus,
    status: record.status,
    receiptReference: record.receiptReference,
    razorpayOrderId: record.razorpayOrderId,
    razorpayPaymentId: record.razorpayPaymentId,
    razorpaySignatureVerified: record.razorpaySignatureVerified,
    providerStatus: record.providerStatus,
    paymentMethod: record.paymentMethod,
    paymentMethodDetail: record.paymentMethodDetail,
    amountPaise: record.amountPaise,
    amountFormatted: formatPaise(record.amountPaise, record.currency),
    currency: record.currency,
    gatewayFeePaise: audience === 'CUSTOMER' ? null : record.gatewayFeePaise,
    gatewayTaxPaise: audience === 'CUSTOMER' ? null : record.gatewayTaxPaise,
    refundedAmountPaise: record.refundedAmountPaise,
    refundedAmountFormatted: formatPaise(record.refundedAmountPaise, record.currency),
    refundableRemainingPaise:
      record.attemptStatus === PaymentAttemptStatus.CAPTURED ||
      record.attemptStatus === PaymentAttemptStatus.PARTIALLY_REFUNDED ||
      record.attemptStatus === PaymentAttemptStatus.REFUND_PENDING
        ? Math.max(0, record.amountPaise - record.refundedAmountPaise)
        : 0,
    failureReason: record.failureReason,
    authorizedAt: record.authorizedAt?.toISOString() ?? null,
    capturedAt: record.capturedAt?.toISOString() ?? null,
    failedAt: record.failedAt?.toISOString() ?? null,
    lastReconciledAt: record.lastReconciledAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    customer:
      audience === 'ADMIN'
        ? {
            id: record.booking.customer.id,
            email: record.booking.customer.email,
            displayName: record.booking.customer.customerProfile?.displayName ?? null,
          }
        : undefined,
    owner:
      audience === 'ADMIN'
        ? {
            id: record.booking.listing.owner.id,
            email: record.booking.listing.owner.email,
            businessName: record.booking.listing.owner.ownerProfile?.businessName ?? null,
          }
        : undefined,
    refunds: record.refunds.map((rf) => ({
      id: rf.id,
      internalRefundReference: rf.internalRefundReference,
      razorpayRefundId: rf.razorpayRefundId,
      amountPaise: rf.amountPaise,
      amountFormatted: formatPaise(rf.amountPaise, rf.currency),
      currency: rf.currency,
      status: rf.status,
      reasonCategory: rf.reasonCategory,
      reason: rf.reason,
      providerStatus: rf.providerStatus,
      transferReversalRequired: rf.transferReversalRequired,
      transferReversalStatus: rf.transferReversalStatus,
      failureReason: rf.failureReason,
      processedAt: rf.processedAt?.toISOString() ?? null,
      createdAt: rf.createdAt.toISOString(),
    })),
    reconciliationHistory:
      audience === 'ADMIN'
        ? record.reconciliationRecords.map((rec) => ({
            id: rec.id,
            triggerSource: rec.triggerSource,
            previousState: rec.previousState,
            providerState: rec.providerState,
            resultingState: rec.resultingState,
            status: rec.status,
            discrepancyCode: rec.discrepancyCode,
            discrepancyDetails: rec.discrepancyDetails,
            resolutionAction: rec.resolutionAction,
            createdAt: rec.createdAt.toISOString(),
          }))
        : undefined,
  }
}
