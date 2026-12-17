import {
  BookingStatus,
  PaymentMethodChoice,
  PaymentStatus,
  VehicleType,
  type Prisma,
} from '@prisma/client'
import { z } from 'zod'
import { formatPaise } from './pricing.service.js'

const ISO_DATE_SCHEMA = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Must be a valid ISO-8601 date/time string.')
  .transform((v) => new Date(v))

const PLATE_RE = /^[A-Z0-9][A-Z0-9 -]{2,20}$/i

export const availabilityCheckSchema = z
  .object({
    vehicleType: z.nativeEnum(VehicleType),
    startTime: ISO_DATE_SCHEMA,
    endTime: ISO_DATE_SCHEMA,
  })
  .strict()

export const quoteRequestSchema = z
  .object({
    vehicleType: z.nativeEnum(VehicleType),
    startTime: ISO_DATE_SCHEMA,
    endTime: ISO_DATE_SCHEMA,
    paymentMode: z.nativeEnum(PaymentMethodChoice).optional(),
    couponCode: z.string().trim().min(2).max(48).optional(),
    loyaltyPointsToRedeem: z.number().int().min(0).max(1000000).optional(),
    promotionCampaignId: z.string().uuid().optional(),
  })
  .strict()

// Strict schema rejects any client-tampered price, status, or paymentStatus fields!
export const createBookingSchema = z
  .object({
    listingId: z.string().uuid('Invalid listingId.'),
    vehicleType: z.nativeEnum(VehicleType),
    vehiclePlateNumber: z
      .string()
      .trim()
      .min(3, 'Vehicle registration number must be at least 3 characters.')
      .max(24, 'Vehicle registration number is too long.')
      .regex(PLATE_RE, 'Enter a valid alphanumeric vehicle registration number.')
      .transform((v) => v.toUpperCase()),
    vehicleMakeModel: z.string().trim().max(120).nullable().optional(),
    startTime: ISO_DATE_SCHEMA,
    endTime: ISO_DATE_SCHEMA,
    paymentMode: z.nativeEnum(PaymentMethodChoice).optional(),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
    couponCode: z.string().trim().min(2).max(48).optional(),
    loyaltyPointsToRedeem: z.number().int().min(0).max(1000000).optional(),
    promotionCampaignId: z.string().uuid().optional(),
  })
  .strict()

export const cancelBookingSchema = z
  .object({
    reason: z.string().trim().min(3, 'Please provide a brief cancellation reason.').max(500).optional(),
  })
  .strict()

export const rescheduleBookingSchema = z
  .object({
    startTime: ISO_DATE_SCHEMA,
    endTime: ISO_DATE_SCHEMA,
    reason: z.string().trim().max(500).optional(),
  })
  .strict()

export const verifyEntrySchema = z
  .object({
    qrToken: z.string().trim().min(10).max(512).optional(),
    bookingReference: z
      .string()
      .trim()
      .min(4)
      .max(32)
      .transform((v) => v.toUpperCase())
      .optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.qrToken && !val.bookingReference) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['qrToken'],
        message: 'Provide either qrToken or bookingReference to verify entry.',
      })
    }
  })

export const checkInSchema = z
  .object({
    qrToken: z.string().trim().min(10).max(512).optional(),
    bookingReference: z
      .string()
      .trim()
      .min(4)
      .max(32)
      .transform((v) => v.toUpperCase())
      .optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .strict()

// Strict schema ensures owner/frontend cannot submit arbitrary finalAmountPaise on check-out!
export const checkOutSchema = z
  .object({
    notes: z.string().trim().max(500).optional(),
  })
  .strict()

export const customerBookingListQuerySchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  bucket: z.enum(['upcoming', 'active', 'completed', 'cancelled', 'expired', 'all']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const ownerBookingListQuerySchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  listingId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
  bucket: z.enum(['today', 'upcoming', 'active', 'completed', 'cancelled', 'expired', 'all']).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const ownerSessionsQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'COMPLETED']).optional(),
  listingId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminBookingListQuerySchema = z.object({
  status: z.nativeEnum(BookingStatus).optional(),
  paymentStatus: z.nativeEnum(PaymentStatus).optional(),
  listingId: z.string().uuid().optional(),
  search: z.string().trim().max(160).optional(),
  customerEmail: z.string().trim().max(160).optional(),
  ownerEmail: z.string().trim().max(160).optional(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD')
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const BOOKING_FULL_INCLUDE = {
  listing: {
    select: {
      id: true,
      ownerId: true,
      title: true,
      slug: true,
      addressLine1: true,
      city: true,
      state: true,
      postalCode: true,
      latitude: true,
      longitude: true,
      entranceInstructions: true,
      paymentPolicy: true,
      gracePeriodMinutes: true,
      freeCancellationMinutes: true,
      overtimeMultiplier: true,
      owner: {
        select: {
          id: true,
          email: true,
          ownerProfile: {
            select: {
              displayName: true,
              businessName: true,
            },
          },
        },
      },
    },
  },
  customer: {
    select: {
      id: true,
      email: true,
      customerProfile: {
        select: {
          displayName: true,
        },
      },
    },
  },
  reservationHold: true,
  accessCredential: {
    select: {
      id: true,
      status: true,
      validFrom: true,
      validUntil: true,
      usedAt: true,
      revokedAt: true,
    },
  },
  parkingSession: {
    include: {
      checkedInByOwner: { select: { id: true, email: true } },
      checkedOutByOwner: { select: { id: true, email: true } },
    },
  },
  paymentRecords: {
    orderBy: { createdAt: 'desc' as const },
  },
  paymentObligation: true,
  statusHistory: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      actor: { select: { id: true, email: true } },
    },
  },
} satisfies Prisma.BookingInclude

export type FullBookingRecord = Prisma.BookingGetPayload<{
  include: typeof BOOKING_FULL_INCLUDE
}>

export function serializeBooking(
  record: FullBookingRecord,
  audience: 'CUSTOMER' | 'OWNER' | 'ADMIN',
) {
  const effectiveFinalPaise = record.finalAmountPaise ?? record.totalAmountPaise

  return {
    id: record.id,
    bookingReference: record.bookingReference,
    listingId: record.listingId,
    customerId: record.customerId,
    vehicleType: record.vehicleType,
    vehiclePlateNumber: record.vehiclePlateNumber,
    vehicleMakeModel: record.vehicleMakeModel,
    startTime: record.startTime.toISOString(),
    endTime: record.endTime.toISOString(),
    durationMinutes: record.durationMinutes,
    status: record.status,
    paymentPolicy: record.paymentPolicy,
    selectedPaymentMode: record.selectedPaymentMode,
    paymentStatus: record.paymentStatus,
    currency: record.currency,
    pricing: {
      baseAmountPaise: record.baseAmountPaise,
      additionalChargesPaise: record.additionalChargesPaise,
      discountPaise: record.discountPaise,
      totalAmountPaise: record.totalAmountPaise,
      amountPayableNowPaise: record.amountPayableNowPaise,
      amountPayableLaterPaise: record.amountPayableLaterPaise,
      overtimeMinutes: record.overtimeMinutes,
      overtimeAmountPaise: record.overtimeAmountPaise,
      finalAmountPaise: record.finalAmountPaise,
      formattedTotal: formatPaise(record.totalAmountPaise, record.currency),
      formattedFinal: formatPaise(effectiveFinalPaise, record.currency),
      snapshot: record.pricingSnapshotJson,
    },
    cancellationReason: record.cancellationReason,
    cancelledAt: record.cancelledAt?.toISOString() ?? null,
    rescheduleCount: record.rescheduleCount,
    holdExpiresAt: record.holdExpiresAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    listing: {
      id: record.listing.id,
      title: record.listing.title,
      slug: record.listing.slug,
      addressLine1: record.listing.addressLine1,
      city: record.listing.city,
      state: record.listing.state,
      postalCode: record.listing.postalCode,
      latitude: Number(record.listing.latitude),
      longitude: Number(record.listing.longitude),
      entranceInstructions: record.listing.entranceInstructions,
      businessName:
        record.listing.owner.ownerProfile?.businessName ?? 'Verified Parqorbit Operator',
      ...(audience === 'ADMIN'
        ? {
            ownerId: record.listing.ownerId,
            ownerEmail: record.listing.owner.email,
          }
        : {}),
    },
    customer: {
      id: record.customer.id,
      displayName: record.customer.customerProfile?.displayName ?? null,
      ...(audience === 'CUSTOMER' || audience === 'ADMIN'
        ? { email: record.customer.email }
        : {}),
    },
    reservationHold: record.reservationHold
      ? {
          id: record.reservationHold.id,
          status: record.reservationHold.status,
          expiresAt: record.reservationHold.expiresAt.toISOString(),
          releasedAt: record.reservationHold.releasedAt?.toISOString() ?? null,
        }
      : null,
    accessCredential: record.accessCredential
      ? {
          id: record.accessCredential.id,
          status: record.accessCredential.status,
          validFrom: record.accessCredential.validFrom.toISOString(),
          validUntil: record.accessCredential.validUntil.toISOString(),
          usedAt: record.accessCredential.usedAt?.toISOString() ?? null,
          revokedAt: record.accessCredential.revokedAt?.toISOString() ?? null,
        }
      : null,
    parkingSession: record.parkingSession
      ? {
          id: record.parkingSession.id,
          status: record.parkingSession.status,
          checkedInAt: record.parkingSession.checkedInAt.toISOString(),
          checkedOutAt: record.parkingSession.checkedOutAt?.toISOString() ?? null,
          actualDurationMinutes: record.parkingSession.actualDurationMinutes,
          gracePeriodAppliedMinutes: record.parkingSession.gracePeriodAppliedMinutes,
          overtimeMinutes: record.parkingSession.overtimeMinutes,
          overtimeAmountPaise: record.parkingSession.overtimeAmountPaise,
          finalAmountPaise: record.parkingSession.finalAmountPaise,
          verificationMethod: record.parkingSession.verificationMethod,
          notes: record.parkingSession.notes,
        }
      : null,
    paymentObligation: record.paymentObligation
      ? {
          id: record.paymentObligation.id,
          currency: record.paymentObligation.currency,
          estimatedAmountPaise: record.paymentObligation.estimatedAmountPaise,
          finalAmountPaise: record.paymentObligation.finalAmountPaise,
          paidAmountPaise: record.paymentObligation.paidAmountPaise,
          dueAmountPaise: record.paymentObligation.dueAmountPaise,
          formattedDue: formatPaise(
            record.paymentObligation.dueAmountPaise,
            record.paymentObligation.currency,
          ),
          status: record.paymentObligation.status,
          dueAt: record.paymentObligation.dueAt?.toISOString() ?? null,
          notes: record.paymentObligation.notes,
        }
      : null,
    paymentRecords: record.paymentRecords.map((pr) => ({
      id: pr.id,
      provider: pr.provider,
      purpose: pr.purpose,
      attemptStatus: pr.attemptStatus,
      receiptReference: pr.receiptReference,
      razorpayOrderId: pr.razorpayOrderId,
      razorpayPaymentId: pr.razorpayPaymentId,
      paymentMethod: pr.paymentMethod,
      paymentMethodDetail: pr.paymentMethodDetail,
      amountPaise: pr.amountPaise,
      formattedAmount: formatPaise(pr.amountPaise, pr.currency),
      refundedAmountPaise: pr.refundedAmountPaise,
      currency: pr.currency,
      status: pr.status,
      failureReason: pr.failureReason,
      capturedAt: pr.capturedAt?.toISOString() ?? null,
      createdAt: pr.createdAt.toISOString(),
    })),
    statusHistory: record.statusHistory.map((h) => ({
      id: h.id,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      reason: h.reason,
      actorEmail: audience === 'ADMIN' ? h.actor?.email ?? 'system' : undefined,
      createdAt: h.createdAt.toISOString(),
    })),
  }
}
