import crypto from 'node:crypto'
import {
  AccessCredentialStatus,
  AccountStatus,
  BookingStatus,
  HoldStatus,
  ListingStatus,
  ParkingSessionStatus,
  PaymentAttemptStatus,
  PaymentMethodChoice,
  PaymentStatus,
  Prisma,
  RefundReasonCategory,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { BookingEmailDetails } from '../email/email.templates.js'
import { isUuid } from '../parking/parking.validators.js'
import type { OwnerEarningsAndRouteService } from '../payments/earnings.service.js'
import type { RefundService } from '../payments/refund.service.js'
import type { MonetizationService } from '../growth/monetization.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import { AvailabilityService } from './availability.service.js'
import {
  BOOKING_FULL_INCLUDE,
  adminBookingListQuerySchema,
  createBookingSchema,
  customerBookingListQuerySchema,
  ownerBookingListQuerySchema,
  ownerSessionsQuerySchema,
  quoteRequestSchema,
  rescheduleBookingSchema,
  serializeBooking,
  verifyEntrySchema,
  type FullBookingRecord,
} from './booking.validators.js'
import type { PaymentGatewayProvider } from './payment.provider.js'
import { BookingPricingService, formatPaise } from './pricing.service.js'
import { QrCredentialService } from './qr.service.js'

type CreateBookingInput = z.infer<typeof createBookingSchema>
type QuoteRequestInput = z.infer<typeof quoteRequestSchema>
type RescheduleInput = z.infer<typeof rescheduleBookingSchema>
type VerifyEntryInput = z.infer<typeof verifyEntrySchema>
type CustomerListQuery = z.infer<typeof customerBookingListQuerySchema>
type OwnerListQuery = z.infer<typeof ownerBookingListQuerySchema>
type OwnerSessionsQuery = z.infer<typeof ownerSessionsQuerySchema>
type AdminListQuery = z.infer<typeof adminBookingListQuerySchema>

function generateBookingReference(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6)
  return `PQ-${y}${m}${d}-${suffix}`
}

function hashIdempotencyRequest(input: {
  listingId: string
  vehicleType: string
  vehiclePlateNumber: string
  startTime: Date
  endTime: Date
  paymentMode?: string
  couponCode?: string
  loyaltyPointsToRedeem?: number
  promotionCampaignId?: string
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        listingId: input.listingId,
        vehicleType: input.vehicleType,
        vehiclePlateNumber: input.vehiclePlateNumber,
        startTime: input.startTime.toISOString(),
        endTime: input.endTime.toISOString(),
        paymentMode: input.paymentMode ?? null,
        couponCode: input.couponCode?.trim().toUpperCase() ?? null,
        loyaltyPointsToRedeem: input.loyaltyPointsToRedeem ?? 0,
        promotionCampaignId: input.promotionCampaignId ?? null,
      }),
    )
    .digest('hex')
}

function toEmailDetails(record: FullBookingRecord, extra?: Partial<BookingEmailDetails>): BookingEmailDetails {
  return {
    bookingReference: record.bookingReference,
    listingTitle: record.listing.title,
    listingAddress: `${record.listing.addressLine1}, ${record.listing.city}, ${record.listing.state}`,
    vehicleType: record.vehicleType,
    vehiclePlateNumber: record.vehiclePlateNumber,
    startTimeIso: record.startTime.toISOString(),
    endTimeIso: record.endTime.toISOString(),
    totalFormatted: formatPaise(record.totalAmountPaise, record.currency),
    paymentStatus: record.paymentStatus,
    bookingStatus: record.status,
    holdExpiresAtIso: record.holdExpiresAt?.toISOString() ?? null,
    ...extra,
  }
}

export class BookingService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly availability: AvailabilityService
  private readonly pricing: BookingPricingService
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly qrService: QrCredentialService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService
  private readonly refundService?: RefundService
  private readonly earningsService?: OwnerEarningsAndRouteService
  private monetizationService?: MonetizationService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    availability: AvailabilityService
    pricing: BookingPricingService
    paymentProvider: PaymentGatewayProvider
    qrService: QrCredentialService
    emailService: EmailService
    realtimeService: RealtimeService
    refundService?: RefundService
    earningsService?: OwnerEarningsAndRouteService
    monetizationService?: MonetizationService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.availability = deps.availability
    this.pricing = deps.pricing
    this.paymentProvider = deps.paymentProvider
    this.qrService = deps.qrService
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
    this.refundService = deps.refundService
    this.earningsService = deps.earningsService
    this.monetizationService = deps.monetizationService
  }

  setMonetizationService(service: MonetizationService) {
    this.monetizationService = service
  }

  async checkAvailability(params: {
    listingId: string
    vehicleType: CreateBookingInput['vehicleType']
    startTime: Date
    endTime: Date
  }) {
    return this.availability.checkPublicAvailability(params)
  }

  async getBookingQuote(
    listingId: string,
    input: QuoteRequestInput,
    customerId?: string | null,
  ) {
    if (!isUuid(listingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    const durationMinutes = this.availability.validateTimeWindow(input.startTime, input.endTime)

    const listing = await this.prisma.parkingListing.findUnique({
      where: { id: listingId },
      include: {
        owner: { select: { accountStatus: true } },
        capacities: true,
        pricing: true,
        operatingHours: true,
      },
    })

    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    if (
      listing.status !== ListingStatus.APPROVED ||
      !listing.acceptingBookings ||
      listing.owner.accountStatus !== AccountStatus.ACTIVE
    ) {
      throw new AppError(
        409,
        'LISTING_NOT_BOOKABLE',
        'This parking facility is not currently accepting bookings.',
      )
    }

    const avail = await this.availability.checkPublicAvailability({
      listingId: listing.id,
      vehicleType: input.vehicleType,
      startTime: input.startTime,
      endTime: input.endTime,
    })

    const baseQuote = this.pricing.calculateQuote({
      pricingRules: listing.pricing,
      policy: {
        currency: listing.currency,
        paymentPolicy: listing.paymentPolicy,
        gracePeriodMinutes: listing.gracePeriodMinutes,
        overtimeMultiplier: Number(listing.overtimeMultiplier),
        freeCancellationMinutes: listing.freeCancellationMinutes,
        bufferMinutes: listing.bufferMinutes,
      },
      vehicleType: input.vehicleType,
      startTime: input.startTime,
      endTime: input.endTime,
      requestedPaymentMode: input.paymentMode,
    })

    let discountPaise = 0
    let discountBreakdown: Array<{
      source: 'COUPON' | 'OWNER_PROMOTION' | 'LOYALTY_POINTS'
      label: string
      discountPaise: number
      code?: string
      points?: number
    }> = []

    if (this.monetizationService) {
      const subtotal = baseQuote.baseAmountPaise + baseQuote.additionalChargesPaise
      if (customerId) {
        const evalResult = await this.monetizationService.evaluateBookingDiscounts({
          customerId,
          listingId: listing.id,
          ownerId: listing.ownerId,
          city: listing.city,
          vehicleType: input.vehicleType,
          paymentPolicy: listing.paymentPolicy,
          durationMinutes,
          baseSubtotalPaise: subtotal,
          bookingStartTime: input.startTime,
          couponCode: input.couponCode,
          loyaltyPointsToRedeem: input.loyaltyPointsToRedeem,
          promotionCampaignId: input.promotionCampaignId,
        })
        discountPaise = evalResult.totalDiscountPaise
        discountBreakdown = evalResult.breakdown
      } else if (!input.couponCode && !input.loyaltyPointsToRedeem) {
        // Public anonymous quote can still preview automatic active owner promotions
        const bestPromo = await this.monetizationService.promotions.findBestEligiblePromotion({
          listingId: listing.id,
          ownerId: listing.ownerId,
          vehicleType: input.vehicleType,
          durationMinutes,
          bookingAmountPaise: subtotal,
          promotionCampaignId: input.promotionCampaignId,
        })
        if (bestPromo) {
          discountPaise = bestPromo.discountPaise
          discountBreakdown = [
            {
              source: 'OWNER_PROMOTION',
              label: bestPromo.name,
              discountPaise: bestPromo.discountPaise,
            },
          ]
        }
      }
    }

    const totalAmountPaise = Math.max(
      0,
      baseQuote.baseAmountPaise + baseQuote.additionalChargesPaise - discountPaise,
    )
    const isUpfront = baseQuote.selectedPaymentMode === PaymentMethodChoice.UPFRONT
    const quote = {
      ...baseQuote,
      discountPaise,
      totalAmountPaise,
      amountPayableNowPaise: isUpfront ? totalAmountPaise : 0,
      amountPayableLaterPaise: isUpfront ? 0 : totalAmountPaise,
      discountBreakdown,
    }

    return {
      availability: avail,
      quote: {
        ...quote,
        formattedBase: formatPaise(quote.baseAmountPaise, quote.currency),
        formattedAdditional: formatPaise(quote.additionalChargesPaise, quote.currency),
        formattedDiscount: formatPaise(quote.discountPaise, quote.currency),
        formattedTotal: formatPaise(quote.totalAmountPaise, quote.currency),
        formattedPayableNow: formatPaise(quote.amountPayableNowPaise, quote.currency),
        formattedPayableLater: formatPaise(quote.amountPayableLaterPaise, quote.currency),
      },
    }
  }

  async createBooking(
    customerId: string,
    input: CreateBookingInput,
    headerIdempotencyKey?: string,
  ): Promise<{ booking: ReturnType<typeof serializeBooking>; replayed: boolean }> {
    const durationMinutes = this.availability.validateTimeWindow(input.startTime, input.endTime)
    const idempotencyKey = (headerIdempotencyKey?.trim() || input.idempotencyKey?.trim()) ?? null
    const requestHash = hashIdempotencyRequest({
      listingId: input.listingId,
      vehicleType: input.vehicleType,
      vehiclePlateNumber: input.vehiclePlateNumber,
      startTime: input.startTime,
      endTime: input.endTime,
      paymentMode: input.paymentMode,
      couponCode: input.couponCode,
      loyaltyPointsToRedeem: input.loyaltyPointsToRedeem,
      promotionCampaignId: input.promotionCampaignId,
    })

    // Fast-path idempotency replay check before acquiring row locks
    if (idempotencyKey) {
      const existingIdem = await this.prisma.bookingIdempotencyRecord.findUnique({
        where: { userId_idempotencyKey: { userId: customerId, idempotencyKey } },
      })
      if (existingIdem) {
        if (existingIdem.requestHash !== requestHash) {
          throw new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'Idempotency key was already used with a different booking payload.',
          )
        }
        const existingBooking = await this.prisma.booking.findUnique({
          where: { id: existingIdem.bookingId },
          include: BOOKING_FULL_INCLUDE,
        })
        if (existingBooking) {
          return {
            booking: serializeBooking(existingBooking, 'CUSTOMER'),
            replayed: true,
          }
        }
      }
    }

    const now = new Date()
    const holdExpiresAt = new Date(now.getTime() + this.config.BOOKING_HOLD_TTL_MINUTES * 60_000)

    const result = await this.prisma.$transaction(async (tx) => {
      // Re-check idempotency inside transaction for concurrent duplicate clicks
      if (idempotencyKey) {
        const txIdem = await tx.bookingIdempotencyRecord.findUnique({
          where: { userId_idempotencyKey: { userId: customerId, idempotencyKey } },
        })
        if (txIdem) {
          if (txIdem.requestHash !== requestHash) {
            throw new AppError(
              409,
              'IDEMPOTENCY_CONFLICT',
              'Idempotency key was already used with a different booking payload.',
            )
          }
          const existingBooking = await tx.booking.findUniqueOrThrow({
            where: { id: txIdem.bookingId },
            include: BOOKING_FULL_INCLUDE,
          })
          return { record: existingBooking, replayed: true }
        }
      }

      const listing = await tx.parkingListing.findUnique({
        where: { id: input.listingId },
        include: {
          owner: { select: { id: true, accountStatus: true, email: true } },
          pricing: true,
          operatingHours: true,
        },
      })

      if (!listing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (
        listing.status !== ListingStatus.APPROVED ||
        !listing.acceptingBookings ||
        listing.owner.accountStatus !== AccountStatus.ACTIVE
      ) {
        throw new AppError(
          409,
          'LISTING_NOT_BOOKABLE',
          'This parking listing is not approved or not currently accepting reservations.',
        )
      }

      // Security requirement: owners cannot book their own parking listings
      if (listing.ownerId === customerId) {
        throw new AppError(
          403,
          'SELF_BOOKING_FORBIDDEN',
          'Parking owners cannot create customer bookings on their own parking listings.',
        )
      }

      // Acquire PostgreSQL FOR UPDATE lock on (listing_id, vehicle_type) capacity row and verify remaining capacity
      await this.availability.lockAndVerifyCapacityInTx(tx, {
        listingId: listing.id,
        vehicleType: input.vehicleType,
        startTime: input.startTime,
        endTime: input.endTime,
        bufferMinutes: listing.bufferMinutes,
        operatingHours: listing.operatingHours,
        now,
      })

      // Authoritative backend price calculation (never trusts frontend prices)
      const baseQuote = this.pricing.calculateQuote({
        pricingRules: listing.pricing,
        policy: {
          currency: listing.currency,
          paymentPolicy: listing.paymentPolicy,
          gracePeriodMinutes: listing.gracePeriodMinutes,
          overtimeMultiplier: Number(listing.overtimeMultiplier),
          freeCancellationMinutes: listing.freeCancellationMinutes,
          bufferMinutes: listing.bufferMinutes,
        },
        vehicleType: input.vehicleType,
        startTime: input.startTime,
        endTime: input.endTime,
        requestedPaymentMode: input.paymentMode,
      })

      // Pre-evaluate authoritative Phase 8 discounts inside tx before creating booking row
      const preSubtotal = baseQuote.baseAmountPaise + baseQuote.additionalChargesPaise
      const previewDiscounts = this.monetizationService
        ? await this.monetizationService.evaluateBookingDiscounts(
            {
              customerId,
              listingId: listing.id,
              ownerId: listing.ownerId,
              city: listing.city,
              vehicleType: input.vehicleType,
              paymentPolicy: listing.paymentPolicy,
              durationMinutes,
              baseSubtotalPaise: preSubtotal,
              bookingStartTime: input.startTime,
              couponCode: input.couponCode,
              loyaltyPointsToRedeem: input.loyaltyPointsToRedeem,
              promotionCampaignId: input.promotionCampaignId,
            },
            tx,
          )
        : null

      const discountPaise = previewDiscounts?.totalDiscountPaise ?? 0
      const finalTotalPaise = Math.max(0, preSubtotal - discountPaise)
      const isUpfrontBase = baseQuote.selectedPaymentMode === PaymentMethodChoice.UPFRONT
      const quote = {
        ...baseQuote,
        discountPaise,
        totalAmountPaise: finalTotalPaise,
        amountPayableNowPaise: isUpfrontBase ? finalTotalPaise : 0,
        amountPayableLaterPaise: isUpfrontBase ? 0 : finalTotalPaise,
        discountBreakdown: previewDiscounts?.breakdown ?? [],
      }

      const bookingReference = generateBookingReference()
      const paymentInit = await this.paymentProvider.initiateBookingPayment({
        bookingReference,
        amountPaise: quote.totalAmountPaise,
        currency: quote.currency,
        paymentMode: quote.selectedPaymentMode,
      })

      const isUpfront = isUpfrontBase && quote.totalAmountPaise > 0
      const isFullyDiscountedUpfront = isUpfrontBase && quote.totalAmountPaise === 0
      const initialBookingStatus = isUpfront
        ? BookingStatus.PENDING_PAYMENT
        : BookingStatus.CONFIRMED
      const initialPaymentStatus = isFullyDiscountedUpfront
        ? PaymentStatus.PAID
        : paymentInit.paymentStatus

      const created = await tx.booking.create({
        data: {
          bookingReference,
          listingId: listing.id,
          customerId,
          vehicleType: input.vehicleType,
          vehiclePlateNumber: input.vehiclePlateNumber,
          vehicleMakeModel: input.vehicleMakeModel ?? null,
          startTime: input.startTime,
          endTime: input.endTime,
          durationMinutes,
          status: initialBookingStatus,
          paymentPolicy: listing.paymentPolicy,
          selectedPaymentMode: quote.selectedPaymentMode,
          paymentStatus: initialPaymentStatus,
          currency: quote.currency,
          baseAmountPaise: quote.baseAmountPaise,
          additionalChargesPaise: quote.additionalChargesPaise,
          discountPaise: quote.discountPaise,
          totalAmountPaise: quote.totalAmountPaise,
          amountPayableNowPaise: quote.amountPayableNowPaise,
          amountPayableLaterPaise: quote.amountPayableLaterPaise,
          pricingSnapshotJson: quote as unknown as Prisma.InputJsonValue,
          holdExpiresAt: isUpfront ? holdExpiresAt : null,
        },
      })

      // Atomically commit coupon, owner promotion & loyalty redemptions with FOR UPDATE locks
      if (this.monetizationService && discountPaise > 0) {
        await this.monetizationService.commitBookingDiscountsInTx(tx, {
          bookingId: created.id,
          customerId,
          listingId: listing.id,
          ownerId: listing.ownerId,
          city: listing.city,
          vehicleType: input.vehicleType,
          paymentPolicy: listing.paymentPolicy,
          durationMinutes,
          baseSubtotalPaise: preSubtotal,
          bookingStartTime: input.startTime,
          couponCode: input.couponCode,
          loyaltyPointsToRedeem: input.loyaltyPointsToRedeem,
          promotionCampaignId: input.promotionCampaignId,
        })
      }

      // Create reservation hold for UPFRONT pending payment bookings
      if (isUpfront) {
        await tx.reservationHold.create({
          data: {
            bookingId: created.id,
            listingId: listing.id,
            vehicleType: input.vehicleType,
            startTime: input.startTime,
            endTime: input.endTime,
            expiresAt: holdExpiresAt,
            status: HoldStatus.ACTIVE,
          },
        })
      } else {
        // Issue single-use cryptographic QR access credential immediately for CONFIRMED bookings
        const cred = this.qrService.generate()
        const validFrom = new Date(
          input.startTime.getTime() - this.config.BOOKING_CHECKIN_EARLY_MINUTES * 60_000,
        )
        await tx.bookingAccessCredential.create({
          data: {
            bookingId: created.id,
            tokenHash: cred.tokenHash,
            tokenEncrypted: cred.tokenEncrypted,
            status: AccessCredentialStatus.ACTIVE,
            validFrom,
            validUntil: input.endTime,
          },
        })
      }

      await tx.paymentRecord.create({
        data: {
          bookingId: created.id,
          provider: paymentInit.provider,
          externalReference: paymentInit.externalReference,
          amountPaise: quote.totalAmountPaise,
          currency: quote.currency,
          status: paymentInit.paymentStatus,
          metadataJson: paymentInit.metadata as Prisma.InputJsonValue,
        },
      })

      await tx.paymentObligation.create({
        data: {
          bookingId: created.id,
          customerId,
          ownerId: listing.ownerId,
          currency: quote.currency,
          estimatedAmountPaise: quote.totalAmountPaise,
          dueAmountPaise: quote.totalAmountPaise,
          status: paymentInit.paymentStatus,
          dueAt: isUpfront ? holdExpiresAt : input.endTime,
          notes: isUpfront
            ? 'Upfront payment pending verified gateway confirmation (Phase 5).'
            : 'Payable after parking completion based on final check-out calculation.',
        },
      })

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: created.id,
          actorUserId: customerId,
          previousStatus: null,
          newStatus: initialBookingStatus,
          reason: isUpfront
            ? 'Reservation hold created awaiting upfront payment confirmation.'
            : 'Reservation confirmed under AFTER_PARKING payment policy.',
        },
      })

      if (idempotencyKey) {
        await tx.bookingIdempotencyRecord.create({
          data: {
            userId: customerId,
            idempotencyKey,
            requestHash,
            bookingId: created.id,
            responseStatus: 201,
            expiresAt: new Date(now.getTime() + 24 * 60 * 60_000),
          },
        })
      }

      const full = await tx.booking.findUniqueOrThrow({
        where: { id: created.id },
        include: BOOKING_FULL_INCLUDE,
      })

      return { record: full, replayed: false }
    })

      if (!result.replayed && input.couponCode && this.monetizationService) {
        await this.monetizationService.coupons.checkCouponAbuseSignal(customerId).catch(() => {})
      }

      if (!result.replayed) {
      const rec = result.record
      const eventName =
        rec.status === BookingStatus.CONFIRMED ? 'booking.confirmed' : 'booking.created'
      this.realtimeService.emitBookingEvent({
        event: eventName,
        customerId: rec.customerId,
        ownerId: rec.listing.ownerId,
        payload: {
          bookingId: rec.id,
          bookingReference: rec.bookingReference,
          listingId: rec.listingId,
          status: rec.status,
          paymentStatus: rec.paymentStatus,
          occurredAt: new Date().toISOString(),
        },
      })

      const emailDetails = toEmailDetails(rec)
      await Promise.all([
        this.emailService.sendBookingNotificationSafe({
          to: rec.customer.email,
          eventType:
            rec.status === BookingStatus.CONFIRMED
              ? 'CUSTOMER_BOOKING_CONFIRMED'
              : 'CUSTOMER_BOOKING_HOLD_CREATED',
          details: emailDetails,
        }),
        this.emailService.sendBookingNotificationSafe({
          to: rec.listing.owner.email,
          eventType: 'OWNER_NEW_BOOKING',
          details: emailDetails,
        }),
      ])
    }

    return {
      booking: serializeBooking(result.record, 'CUSTOMER'),
      replayed: result.replayed,
    }
  }

  async listCustomerBookings(customerId: string, query: CustomerListQuery) {
    const now = new Date()
    const where: Prisma.BookingWhereInput = { customerId }

    if (query.status) {
      where.status = query.status
    } else if (query.bucket && query.bucket !== 'all') {
      switch (query.bucket) {
        case 'upcoming':
          where.status = { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] }
          where.endTime = { gte: now }
          break
        case 'active':
          where.status = BookingStatus.ACTIVE
          break
        case 'completed':
          where.status = BookingStatus.COMPLETED
          break
        case 'cancelled':
          where.status = BookingStatus.CANCELLED
          break
        case 'expired':
          where.status = { in: [BookingStatus.EXPIRED, BookingStatus.NO_SHOW] }
          break
      }
    }

    const skip = (query.page - 1) * query.limit
    const statuses = Object.values(BookingStatus)

    const [items, total, ...statusCounts] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: BOOKING_FULL_INCLUDE,
        orderBy: [{ startTime: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.booking.count({ where }),
      ...statuses.map((status) => this.prisma.booking.count({ where: { customerId, status } })),
    ])

    const byStatus: Record<BookingStatus, number> = {
      PENDING_PAYMENT: 0,
      CONFIRMED: 0,
      ACTIVE: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      EXPIRED: 0,
      NO_SHOW: 0,
    }
    statuses.forEach((st, idx) => {
      byStatus[st] = statusCounts[idx] ?? 0
    })

    return {
      bookings: items.map((b) => serializeBooking(b, 'CUSTOMER')),
      summary: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        byStatus,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getCustomerBookingById(customerId: string, bookingId: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, customerId },
      include: BOOKING_FULL_INCLUDE,
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    return serializeBooking(booking, 'CUSTOMER')
  }

  async getCustomerBookingQr(customerId: string, bookingId: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, customerId },
      include: { accessCredential: true },
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    if (booking.status !== BookingStatus.CONFIRMED) {
      throw new AppError(
        409,
        'INVALID_BOOKING_TRANSITION',
        `QR entry pass is only available for CONFIRMED bookings (current status: ${booking.status}).`,
      )
    }

    const cred = booking.accessCredential
    if (!cred || cred.status !== AccessCredentialStatus.ACTIVE || !cred.tokenEncrypted) {
      throw new AppError(
        409,
        'QR_CREDENTIAL_REVOKED',
        'No active QR access credential is available for this booking.',
      )
    }

    const rawToken = this.qrService.decryptToken(cred.tokenEncrypted)
    if (!rawToken) {
      throw new AppError(500, 'INTERNAL_ERROR', 'Unable to prepare QR access credential.')
    }

    return {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      qrToken: rawToken,
      status: cred.status,
      validFrom: cred.validFrom.toISOString(),
      validUntil: cred.validUntil.toISOString(),
    }
  }

  async cancelCustomerBooking(customerId: string, bookingId: string, reason?: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const now = new Date()

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.booking.findFirst({
        where: { id: bookingId, customerId },
        include: {
          listing: { select: { freeCancellationMinutes: true } },
          reservationHold: true,
          accessCredential: true,
          paymentObligation: true,
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (
        existing.status !== BookingStatus.CONFIRMED &&
        existing.status !== BookingStatus.PENDING_PAYMENT
      ) {
        throw new AppError(
          409,
          'CANCELLATION_NOT_ALLOWED',
          `Bookings in ${existing.status} status cannot be cancelled.`,
        )
      }

      // Enforce cancellation cutoff policy for CONFIRMED bookings
      if (existing.status === BookingStatus.CONFIRMED) {
        const freeCutoff = new Date(
          existing.startTime.getTime() - existing.listing.freeCancellationMinutes * 60_000,
        )
        if (now.getTime() > existing.startTime.getTime()) {
          throw new AppError(
            409,
            'CANCELLATION_NOT_ALLOWED',
            'Cancellation is no longer allowed after the scheduled booking start time.',
          )
        }
        // Record whether cancelled within free window (no fake refunds since no payment collected)
        if (now.getTime() > freeCutoff.getTime() && existing.paymentStatus === PaymentStatus.PAID) {
          throw new AppError(
            409,
            'CANCELLATION_NOT_ALLOWED',
            'Cancellation window for paid reservations has passed.',
          )
        }
      }

      const nextPaymentStatus =
        existing.paymentStatus === PaymentStatus.PAID
          ? PaymentStatus.REFUND_PENDING
          : PaymentStatus.NOT_REQUIRED

      await tx.booking.update({
        where: { id: bookingId },
        data: {
          status: BookingStatus.CANCELLED,
          paymentStatus: nextPaymentStatus,
          cancellationReason: reason?.trim() || 'Cancelled by customer.',
          cancelledAt: now,
          cancelledByUserId: customerId,
        },
      })

      if (existing.reservationHold && existing.reservationHold.status === HoldStatus.ACTIVE) {
        await tx.reservationHold.update({
          where: { id: existing.reservationHold.id },
          data: { status: HoldStatus.RELEASED, releasedAt: now },
        })
      }

      if (
        existing.accessCredential &&
        existing.accessCredential.status === AccessCredentialStatus.ACTIVE
      ) {
        await tx.bookingAccessCredential.update({
          where: { id: existing.accessCredential.id },
          data: {
            status: AccessCredentialStatus.REVOKED,
            revokedAt: now,
            tokenEncrypted: null,
          },
        })
      }

      if (existing.paymentObligation) {
        await tx.paymentObligation.update({
          where: { id: existing.paymentObligation.id },
          data: {
            status: nextPaymentStatus,
            dueAmountPaise: nextPaymentStatus === PaymentStatus.NOT_REQUIRED ? 0 : existing.paymentObligation.dueAmountPaise,
            notes: 'Cancelled prior to parking session.',
          },
        })
      }

      if (this.monetizationService) {
        await this.monetizationService.handleBookingCancelledOrExpiredInTx(tx, bookingId)
      }

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          actorUserId: customerId,
          previousStatus: existing.status,
          newStatus: BookingStatus.CANCELLED,
          reason: reason?.trim() || 'Cancelled by customer.',
        },
      })

      return tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: BOOKING_FULL_INCLUDE,
      })
    })

    // Phase 5: If a captured Razorpay payment exists and booking was cancelled within policy,
    // initiate a real Razorpay refund request (status remains PENDING until provider confirms).
    if (
      updated.paymentStatus === PaymentStatus.REFUND_PENDING &&
      this.refundService &&
      this.paymentProvider.isEnabled()
    ) {
      const capturedPayment = updated.paymentRecords.find(
        (pr) =>
          pr.attemptStatus === PaymentAttemptStatus.CAPTURED &&
          pr.razorpayPaymentId &&
          pr.amountPaise > pr.refundedAmountPaise,
      )
      if (capturedPayment) {
        try {
          await this.refundService.initiateRefund({
            paymentRecordId: capturedPayment.id,
            actorUserId: customerId,
            actorRole: 'CUSTOMER',
            input: {
              amountPaise: capturedPayment.amountPaise - capturedPayment.refundedAmountPaise,
              reason: reason?.trim() || 'Booking cancelled within free cancellation window.',
              reasonCategory: RefundReasonCategory.CUSTOMER_CANCELLATION,
              speed: 'normal',
              idempotencyKey: `cancel_${updated.id}_${capturedPayment.id}`,
            },
          })
        } catch {
          // Refund failure is already recorded and admin-alerted by RefundService; cancellation remains committed
        }
      }
    }

    this.realtimeService.emitBookingEvent({
      event: 'booking.cancelled',
      customerId: updated.customerId,
      ownerId: updated.listing.ownerId,
      payload: {
        bookingId: updated.id,
        bookingReference: updated.bookingReference,
        listingId: updated.listingId,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        occurredAt: now.toISOString(),
      },
    })

    const emailDetails = toEmailDetails(updated, { reason: updated.cancellationReason })
    await Promise.all([
      this.emailService.sendBookingNotificationSafe({
        to: updated.customer.email,
        eventType: 'CUSTOMER_BOOKING_CANCELLED',
        details: emailDetails,
      }),
      this.emailService.sendBookingNotificationSafe({
        to: updated.listing.owner.email,
        eventType: 'OWNER_BOOKING_CANCELLED',
        details: emailDetails,
      }),
    ])

    const latest = await this.prisma.booking.findUniqueOrThrow({
      where: { id: updated.id },
      include: BOOKING_FULL_INCLUDE,
    })

    return serializeBooking(latest, 'CUSTOMER')
  }

  async rescheduleCustomerBooking(
    customerId: string,
    bookingId: string,
    input: RescheduleInput,
  ) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const durationMinutes = this.availability.validateTimeWindow(input.startTime, input.endTime)
    const now = new Date()

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.booking.findFirst({
        where: { id: bookingId, customerId },
        include: {
          listing: {
            include: {
              owner: { select: { accountStatus: true } },
              pricing: true,
              operatingHours: true,
            },
          },
          reservationHold: true,
          accessCredential: true,
          paymentObligation: true,
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (
        existing.status !== BookingStatus.CONFIRMED &&
        existing.status !== BookingStatus.PENDING_PAYMENT
      ) {
        throw new AppError(
          409,
          'RESCHEDULE_NOT_ALLOWED',
          `Bookings in ${existing.status} status cannot be rescheduled.`,
        )
      }

      if (existing.status === BookingStatus.PENDING_PAYMENT && existing.holdExpiresAt && existing.holdExpiresAt <= now) {
        throw new AppError(409, 'HOLD_EXPIRED', 'Reservation hold has expired and cannot be rescheduled.')
      }

      if (
        existing.listing.status !== ListingStatus.APPROVED ||
        !existing.listing.acceptingBookings ||
        existing.listing.owner.accountStatus !== AccountStatus.ACTIVE
      ) {
        throw new AppError(
          409,
          'LISTING_NOT_BOOKABLE',
          'This parking facility is no longer accepting booking changes.',
        )
      }

      // Lock capacity row FOR UPDATE and check availability excluding this booking
      await this.availability.lockAndVerifyCapacityInTx(tx, {
        listingId: existing.listingId,
        vehicleType: existing.vehicleType,
        startTime: input.startTime,
        endTime: input.endTime,
        bufferMinutes: existing.listing.bufferMinutes,
        operatingHours: existing.listing.operatingHours,
        excludeBookingId: existing.id,
        now,
      })

      const freshQuote = this.pricing.calculateQuote({
        pricingRules: existing.listing.pricing,
        policy: {
          currency: existing.listing.currency,
          paymentPolicy: existing.listing.paymentPolicy,
          gracePeriodMinutes: existing.listing.gracePeriodMinutes,
          overtimeMultiplier: Number(existing.listing.overtimeMultiplier),
          freeCancellationMinutes: existing.listing.freeCancellationMinutes,
          bufferMinutes: existing.listing.bufferMinutes,
        },
        vehicleType: existing.vehicleType,
        startTime: input.startTime,
        endTime: input.endTime,
        requestedPaymentMode: existing.selectedPaymentMode,
      })

      await tx.booking.update({
        where: { id: bookingId },
        data: {
          startTime: input.startTime,
          endTime: input.endTime,
          durationMinutes,
          baseAmountPaise: freshQuote.baseAmountPaise,
          additionalChargesPaise: freshQuote.additionalChargesPaise,
          discountPaise: freshQuote.discountPaise,
          totalAmountPaise: freshQuote.totalAmountPaise,
          amountPayableNowPaise: freshQuote.amountPayableNowPaise,
          amountPayableLaterPaise: freshQuote.amountPayableLaterPaise,
          pricingSnapshotJson: freshQuote as unknown as Prisma.InputJsonValue,
          rescheduleCount: { increment: 1 },
        },
      })

      if (existing.reservationHold) {
        await tx.reservationHold.update({
          where: { id: existing.reservationHold.id },
          data: { startTime: input.startTime, endTime: input.endTime },
        })
      }

      if (
        existing.accessCredential &&
        existing.accessCredential.status === AccessCredentialStatus.ACTIVE
      ) {
        const validFrom = new Date(
          input.startTime.getTime() - this.config.BOOKING_CHECKIN_EARLY_MINUTES * 60_000,
        )
        await tx.bookingAccessCredential.update({
          where: { id: existing.accessCredential.id },
          data: { validFrom, validUntil: input.endTime },
        })
      }

      if (existing.paymentObligation) {
        await tx.paymentObligation.update({
          where: { id: existing.paymentObligation.id },
          data: {
            estimatedAmountPaise: freshQuote.totalAmountPaise,
            dueAmountPaise: Math.max(
              0,
              freshQuote.totalAmountPaise - existing.paymentObligation.paidAmountPaise,
            ),
            dueAt: input.endTime,
          },
        })
      }

      await tx.bookingStatusHistory.create({
        data: {
          bookingId,
          actorUserId: customerId,
          previousStatus: existing.status,
          newStatus: existing.status,
          reason: input.reason?.trim() || 'Booking window rescheduled by customer.',
          metadataJson: {
            previousStartTime: existing.startTime.toISOString(),
            previousEndTime: existing.endTime.toISOString(),
            newStartTime: input.startTime.toISOString(),
            newEndTime: input.endTime.toISOString(),
          },
        },
      })

      return tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: BOOKING_FULL_INCLUDE,
      })
    })

    this.realtimeService.emitBookingEvent({
      event: 'booking.confirmed',
      customerId: updated.customerId,
      ownerId: updated.listing.ownerId,
      payload: {
        bookingId: updated.id,
        bookingReference: updated.bookingReference,
        listingId: updated.listingId,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        occurredAt: now.toISOString(),
      },
    })

    return serializeBooking(updated, 'CUSTOMER')
  }

  // ============================================================================
  // OWNER BOOKINGS, QR VERIFICATION & CHECK-IN / CHECK-OUT SESSIONS
  // ============================================================================

  async listOwnerBookings(ownerId: string, query: OwnerListQuery) {
    const now = new Date()
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60_000)

    const where: Prisma.BookingWhereInput = {
      listing: { ownerId },
      ...(query.listingId ? { listingId: query.listingId } : {}),
      ...(query.search
        ? {
            OR: [
              { bookingReference: { contains: query.search, mode: 'insensitive' } },
              { vehiclePlateNumber: { contains: query.search, mode: 'insensitive' } },
              { listing: { title: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    if (query.date) {
      const dayStart = new Date(`${query.date}T00:00:00.000Z`)
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000)
      where.startTime = { gte: dayStart, lt: dayEnd }
    }

    if (query.status) {
      where.status = query.status
    } else if (query.bucket && query.bucket !== 'all') {
      switch (query.bucket) {
        case 'today':
          where.startTime = { gte: todayStart, lt: todayEnd }
          break
        case 'upcoming':
          where.status = { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] }
          where.endTime = { gte: now }
          break
        case 'active':
          where.status = BookingStatus.ACTIVE
          break
        case 'completed':
          where.status = BookingStatus.COMPLETED
          break
        case 'cancelled':
          where.status = BookingStatus.CANCELLED
          break
        case 'expired':
          where.status = { in: [BookingStatus.EXPIRED, BookingStatus.NO_SHOW] }
          break
      }
    }

    const skip = (query.page - 1) * query.limit
    const ownerScope: Prisma.BookingWhereInput = { listing: { ownerId } }

    const [
      items,
      total,
      totalAll,
      todayCount,
      upcomingCount,
      activeCount,
      completedCount,
      cancelledCount,
      expiredCount,
      pendingObligations,
    ] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: BOOKING_FULL_INCLUDE,
        orderBy: [{ startTime: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.booking.count({ where }),
      this.prisma.booking.count({ where: ownerScope }),
      this.prisma.booking.count({
        where: { ...ownerScope, startTime: { gte: todayStart, lt: todayEnd } },
      }),
      this.prisma.booking.count({
        where: {
          ...ownerScope,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.PENDING_PAYMENT] },
          endTime: { gte: now },
        },
      }),
      this.prisma.booking.count({ where: { ...ownerScope, status: BookingStatus.ACTIVE } }),
      this.prisma.booking.count({ where: { ...ownerScope, status: BookingStatus.COMPLETED } }),
      this.prisma.booking.count({ where: { ...ownerScope, status: BookingStatus.CANCELLED } }),
      this.prisma.booking.count({
        where: { ...ownerScope, status: { in: [BookingStatus.EXPIRED, BookingStatus.NO_SHOW] } },
      }),
      this.prisma.paymentObligation.count({
        where: {
          ownerId,
          status: { in: [PaymentStatus.PAYMENT_DUE, PaymentStatus.PENDING] },
          dueAmountPaise: { gt: 0 },
        },
      }),
    ])

    return {
      bookings: items.map((b) => serializeBooking(b, 'OWNER')),
      summary: {
        total: totalAll,
        today: todayCount,
        upcoming: upcomingCount,
        active: activeCount,
        completed: completedCount,
        cancelled: cancelledCount,
        expired: expiredCount,
        pendingPaymentObligations: pendingObligations,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getOwnerBookingById(ownerId: string, bookingId: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, listing: { ownerId } },
      include: BOOKING_FULL_INCLUDE,
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    return serializeBooking(booking, 'OWNER')
  }

  async listOwnerParkingSessions(ownerId: string, query: OwnerSessionsQuery) {
    const where: Prisma.ParkingSessionWhereInput = {
      booking: { listing: { ownerId } },
      ...(query.status ? { status: query.status as ParkingSessionStatus } : {}),
      ...(query.listingId ? { listingId: query.listingId } : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [sessions, total] = await Promise.all([
      this.prisma.parkingSession.findMany({
        where,
        include: {
          booking: {
            include: BOOKING_FULL_INCLUDE,
          },
        },
        orderBy: { checkedInAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.parkingSession.count({ where }),
    ])

    return {
      sessions: sessions.map((s) => ({
        id: s.id,
        bookingId: s.bookingId,
        bookingReference: s.booking.bookingReference,
        listingId: s.listingId,
        listingTitle: s.booking.listing.title,
        vehicleType: s.booking.vehicleType,
        vehiclePlateNumber: s.booking.vehiclePlateNumber,
        status: s.status,
        verificationMethod: s.verificationMethod,
        checkedInAt: s.checkedInAt.toISOString(),
        checkedOutAt: s.checkedOutAt?.toISOString() ?? null,
        actualDurationMinutes: s.actualDurationMinutes,
        gracePeriodAppliedMinutes: s.gracePeriodAppliedMinutes,
        overtimeMinutes: s.overtimeMinutes,
        overtimeAmountPaise: s.overtimeAmountPaise,
        finalAmountPaise: s.finalAmountPaise,
        formattedFinal:
          s.finalAmountPaise !== null
            ? formatPaise(s.finalAmountPaise, s.booking.currency)
            : null,
        notes: s.notes,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async verifyOwnerEntry(ownerId: string, input: VerifyEntryInput, now: Date = new Date()) {
    let booking: FullBookingRecord | null = null
    let verificationMethod: 'QR' | 'MANUAL_REFERENCE' = 'MANUAL_REFERENCE'

    if (input.qrToken) {
      verificationMethod = 'QR'
      const tokenHash = this.qrService.hashToken(input.qrToken)
      const cred = await this.prisma.bookingAccessCredential.findUnique({
        where: { tokenHash },
        include: { booking: { include: BOOKING_FULL_INCLUDE } },
      })

      if (!cred) {
        throw new AppError(404, 'INVALID_QR_CREDENTIAL', 'QR access credential is not recognized.')
      }

      if (cred.booking.listing.ownerId !== ownerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'This booking belongs to another parking owner.',
        )
      }

      if (cred.status === AccessCredentialStatus.USED) {
        throw new AppError(
          409,
          'QR_CREDENTIAL_USED',
          'This single-use QR credential has already been used for check-in.',
        )
      }
      if (cred.status === AccessCredentialStatus.REVOKED) {
        throw new AppError(
          409,
          'QR_CREDENTIAL_REVOKED',
          'This QR credential was revoked (booking cancelled or invalidated).',
        )
      }
      if (cred.status === AccessCredentialStatus.EXPIRED || now.getTime() > cred.validUntil.getTime()) {
        throw new AppError(
          409,
          'QR_CREDENTIAL_EXPIRED',
          'This QR credential has expired.',
        )
      }

      booking = cred.booking
    } else if (input.bookingReference) {
      booking = await this.prisma.booking.findUnique({
        where: { bookingReference: input.bookingReference },
        include: BOOKING_FULL_INCLUDE,
      })
      if (!booking) {
        throw new AppError(404, 'NOT_FOUND', 'No booking matches that reference code.')
      }
      if (booking.listing.ownerId !== ownerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'This booking belongs to another parking owner.',
        )
      }
    }

    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const earlyWindowStart = new Date(
      booking.startTime.getTime() - this.config.BOOKING_CHECKIN_EARLY_MINUTES * 60_000,
    )
    const withinWindow =
      now.getTime() >= earlyWindowStart.getTime() && now.getTime() <= booking.endTime.getTime()

    let canCheckIn = booking.status === BookingStatus.CONFIRMED && withinWindow
    let validationMessage = 'Valid reservation ready for check-in.'

    if (booking.status === BookingStatus.ACTIVE) {
      canCheckIn = false
      validationMessage = 'Customer is already checked in with an active parking session.'
    } else if (booking.status === BookingStatus.CANCELLED) {
      canCheckIn = false
      validationMessage = 'Booking has been cancelled.'
    } else if (booking.status === BookingStatus.EXPIRED) {
      canCheckIn = false
      validationMessage = 'Booking has expired.'
    } else if (booking.status === BookingStatus.COMPLETED) {
      canCheckIn = false
      validationMessage = 'Booking is already completed.'
    } else if (booking.status === BookingStatus.PENDING_PAYMENT) {
      canCheckIn = false
      validationMessage = 'Upfront payment has not been confirmed yet.'
    } else if (!withinWindow) {
      canCheckIn = false
      validationMessage =
        now.getTime() < earlyWindowStart.getTime()
          ? `Too early for check-in. Check-in opens ${this.config.BOOKING_CHECKIN_EARLY_MINUTES} minutes before start time.`
          : 'Booking time window has already elapsed.'
    }

    return {
      valid: canCheckIn,
      canCheckIn,
      canCheckOut: booking.status === BookingStatus.ACTIVE,
      verificationMethod,
      message: validationMessage,
      booking: serializeBooking(booking, 'OWNER'),
    }
  }

  async checkInBooking(
    ownerId: string,
    bookingId: string,
    input: { qrToken?: string; bookingReference?: string; notes?: string },
    now: Date = new Date(),
  ) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          listing: { select: { ownerId: true } },
          accessCredential: true,
          parkingSession: true,
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (existing.listing.ownerId !== ownerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to check in bookings for this parking facility.',
        )
      }

      if (existing.status === BookingStatus.ACTIVE || existing.parkingSession) {
        throw new AppError(
          409,
          'DUPLICATE_CHECKIN',
          'This booking already has an active or recorded parking session.',
        )
      }

      if (existing.status !== BookingStatus.CONFIRMED) {
        throw new AppError(
          409,
          'INVALID_BOOKING_TRANSITION',
          `Cannot check in booking with status ${existing.status}.`,
        )
      }

      // Validate check-in time window
      const earlyWindowStart = new Date(
        existing.startTime.getTime() - this.config.BOOKING_CHECKIN_EARLY_MINUTES * 60_000,
      )
      if (now.getTime() < earlyWindowStart.getTime() || now.getTime() > existing.endTime.getTime()) {
        throw new AppError(
          409,
          'OUTSIDE_CHECKIN_WINDOW',
          'Check-in is outside the permitted reservation entry window.',
        )
      }

      let verificationMethod: 'QR' | 'MANUAL_REFERENCE' = 'MANUAL_REFERENCE'

      if (input.qrToken) {
        verificationMethod = 'QR'
        const cred = existing.accessCredential
        if (!cred) {
          throw new AppError(400, 'INVALID_QR_CREDENTIAL', 'No QR credential exists for this booking.')
        }
        if (cred.status === AccessCredentialStatus.USED) {
          throw new AppError(409, 'QR_CREDENTIAL_USED', 'QR credential has already been used.')
        }
        if (cred.status === AccessCredentialStatus.REVOKED) {
          throw new AppError(409, 'QR_CREDENTIAL_REVOKED', 'QR credential has been revoked.')
        }
        const providedHash = this.qrService.hashToken(input.qrToken)
        if (!this.qrService.hashesEqual(providedHash, cred.tokenHash)) {
          throw new AppError(
            400,
            'INVALID_QR_CREDENTIAL',
            'Provided QR credential does not match this booking.',
          )
        }
      } else if (input.bookingReference && input.bookingReference !== existing.bookingReference) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Provided booking reference does not match this booking.',
        )
      }

      // Mark single-use QR credential as USED and wipe encrypted token to prevent replay
      if (existing.accessCredential) {
        await tx.bookingAccessCredential.update({
          where: { id: existing.accessCredential.id },
          data: {
            status: AccessCredentialStatus.USED,
            usedAt: now,
            tokenEncrypted: null,
          },
        })
      }

      await tx.parkingSession.create({
        data: {
          bookingId: existing.id,
          listingId: existing.listingId,
          customerId: existing.customerId,
          status: ParkingSessionStatus.ACTIVE,
          checkedInAt: now,
          checkedInByOwnerId: ownerId,
          verificationMethod,
          notes: input.notes?.trim() || null,
        },
      })

      await tx.booking.update({
        where: { id: existing.id },
        data: { status: BookingStatus.ACTIVE },
      })

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: existing.id,
          actorUserId: ownerId,
          previousStatus: BookingStatus.CONFIRMED,
          newStatus: BookingStatus.ACTIVE,
          reason: `Customer checked in via ${verificationMethod}.`,
        },
      })

      return tx.booking.findUniqueOrThrow({
        where: { id: existing.id },
        include: BOOKING_FULL_INCLUDE,
      })
    })

    this.realtimeService.emitBookingEvent({
      event: 'booking.checked_in',
      customerId: updated.customerId,
      ownerId: updated.listing.ownerId,
      payload: {
        bookingId: updated.id,
        bookingReference: updated.bookingReference,
        listingId: updated.listingId,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        occurredAt: now.toISOString(),
      },
    })

    const emailDetails = toEmailDetails(updated)
    await Promise.all([
      this.emailService.sendBookingNotificationSafe({
        to: updated.customer.email,
        eventType: 'CUSTOMER_CHECKED_IN',
        details: emailDetails,
      }),
      this.emailService.sendBookingNotificationSafe({
        to: updated.listing.owner.email,
        eventType: 'OWNER_CUSTOMER_CHECKED_IN',
        details: emailDetails,
      }),
    ])

    return serializeBooking(updated, 'OWNER')
  }

  async checkOutBooking(
    ownerId: string,
    bookingId: string,
    input: { notes?: string },
    now: Date = new Date(),
  ) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const { record: updated, breakdown } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.booking.findUnique({
        where: { id: bookingId },
        include: {
          listing: { select: { ownerId: true, gracePeriodMinutes: true, overtimeMultiplier: true } },
          parkingSession: true,
          paymentObligation: true,
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
      }

      if (existing.listing.ownerId !== ownerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You do not have permission to check out bookings for this parking facility.',
        )
      }

      if (existing.status === BookingStatus.COMPLETED || existing.parkingSession?.status === ParkingSessionStatus.COMPLETED) {
        throw new AppError(409, 'DUPLICATE_CHECKOUT', 'This parking session is already completed.')
      }

      if (existing.status !== BookingStatus.ACTIVE || !existing.parkingSession) {
        throw new AppError(
          409,
          'NO_ACTIVE_SESSION',
          'Cannot check out a booking without an active parking session.',
        )
      }

      const snapshot = (existing.pricingSnapshotJson ?? {}) as {
        hourlyRatePaise?: number
        gracePeriodMinutes?: number
        overtimeMultiplier?: number
      }

      // Server-authoritative final charge calculation from immutable booking snapshot
      const charges = this.pricing.calculateCheckoutCharges({
        checkedInAt: existing.parkingSession.checkedInAt,
        checkedOutAt: now,
        scheduledEndTime: existing.endTime,
        bookedDurationMinutes: existing.durationMinutes,
        baseAmountPaise: existing.baseAmountPaise,
        additionalChargesPaise: existing.additionalChargesPaise,
        discountPaise: existing.discountPaise,
        currency: existing.currency,
        pricingSnapshot: {
          hourlyRatePaise: snapshot.hourlyRatePaise ?? existing.baseAmountPaise,
          gracePeriodMinutes: snapshot.gracePeriodMinutes ?? existing.listing.gracePeriodMinutes,
          overtimeMultiplier:
            snapshot.overtimeMultiplier ?? Number(existing.listing.overtimeMultiplier),
        },
      })

      const paidSoFar = existing.paymentObligation?.paidAmountPaise ?? 0
      const dueAmountPaise = Math.max(0, charges.finalAmountPaise - paidSoFar)
      const nextPaymentStatus =
        dueAmountPaise > 0
          ? paidSoFar > 0
            ? PaymentStatus.PARTIALLY_PAID
            : PaymentStatus.PAYMENT_DUE
          : existing.paymentStatus

      await tx.parkingSession.update({
        where: { id: existing.parkingSession.id },
        data: {
          status: ParkingSessionStatus.COMPLETED,
          checkedOutAt: now,
          checkedOutByOwnerId: ownerId,
          actualDurationMinutes: charges.actualDurationMinutes,
          gracePeriodAppliedMinutes: charges.gracePeriodAppliedMinutes,
          overtimeMinutes: charges.overtimeMinutes,
          overtimeAmountPaise: charges.overtimeAmountPaise,
          finalAmountPaise: charges.finalAmountPaise,
          notes: input.notes?.trim()
            ? [existing.parkingSession.notes, input.notes.trim()].filter(Boolean).join('\n')
            : existing.parkingSession.notes,
        },
      })

      await tx.booking.update({
        where: { id: existing.id },
        data: {
          status: BookingStatus.COMPLETED,
          paymentStatus: nextPaymentStatus,
          overtimeMinutes: charges.overtimeMinutes,
          overtimeAmountPaise: charges.overtimeAmountPaise,
          finalAmountPaise: charges.finalAmountPaise,
          amountPayableLaterPaise: dueAmountPaise,
        },
      })

      if (existing.paymentObligation) {
        await tx.paymentObligation.update({
          where: { id: existing.paymentObligation.id },
          data: {
            finalAmountPaise: charges.finalAmountPaise,
            dueAmountPaise,
            status: nextPaymentStatus,
            dueAt: now,
            notes:
              charges.overtimeMinutes > 0
                ? `Completed with ${charges.overtimeMinutes} mins overtime.`
                : 'Completed within scheduled window / grace period.',
          },
        })
      }

      await tx.bookingStatusHistory.create({
        data: {
          bookingId: existing.id,
          actorUserId: ownerId,
          previousStatus: BookingStatus.ACTIVE,
          newStatus: BookingStatus.COMPLETED,
          reason:
            charges.overtimeMinutes > 0
              ? `Checked out with ${charges.overtimeMinutes} minutes overtime.`
              : 'Checked out within scheduled window.',
          metadataJson: {
            actualDurationMinutes: charges.actualDurationMinutes,
            overtimeMinutes: charges.overtimeMinutes,
            finalAmountPaise: charges.finalAmountPaise,
          },
        },
      })

      const full = await tx.booking.findUniqueOrThrow({
        where: { id: existing.id },
        include: BOOKING_FULL_INCLUDE,
      })

      return { record: full, breakdown: charges }
    })

    // Phase 5: Mark upfront earnings eligible for Route settlement & handle any overpayment adjustment
    if (this.earningsService) {
      await this.earningsService.markBookingEarningsEligibleAfterCompletion(updated.id, now)
    }

    // Phase 8: Trigger idempotent loyalty earn & referral qualification for completed booking
    if (this.monetizationService) {
      await this.monetizationService.handleBookingCompletedOrPaid(updated.id)
    }

    const paidAmountPaise = updated.paymentObligation?.paidAmountPaise ?? 0
    const overpaymentPaise = Math.max(0, paidAmountPaise - breakdown.finalAmountPaise)
    if (
      overpaymentPaise > 0 &&
      this.refundService &&
      this.paymentProvider.isEnabled()
    ) {
      const capturedPayment = updated.paymentRecords.find(
        (pr) =>
          pr.attemptStatus === PaymentAttemptStatus.CAPTURED &&
          pr.razorpayPaymentId &&
          pr.amountPaise - pr.refundedAmountPaise >= overpaymentPaise,
      )
      if (capturedPayment) {
        try {
          await this.refundService.initiateRefund({
            paymentRecordId: capturedPayment.id,
            actorUserId: ownerId,
            actorRole: 'SYSTEM',
            input: {
              amountPaise: overpaymentPaise,
              reason: `Final checkout charges (${formatPaise(breakdown.finalAmountPaise, updated.currency)}) were lower than collected upfront amount (${formatPaise(paidAmountPaise, updated.currency)}).`,
              reasonCategory: RefundReasonCategory.OVERPAYMENT_ADJUSTMENT,
              speed: 'normal',
              idempotencyKey: `overpay_${updated.id}_${capturedPayment.id}_${overpaymentPaise}`,
            },
          })
        } catch {
          // Recorded for admin reconciliation
        }
      }
    }

    this.realtimeService.emitBookingEvent({
      event: 'booking.checked_out',
      customerId: updated.customerId,
      ownerId: updated.listing.ownerId,
      payload: {
        bookingId: updated.id,
        bookingReference: updated.bookingReference,
        listingId: updated.listingId,
        status: updated.status,
        paymentStatus: updated.paymentStatus,
        occurredAt: now.toISOString(),
      },
    })

    const duePaise = updated.paymentObligation?.dueAmountPaise ?? breakdown.finalAmountPaise
    const emailDetails = toEmailDetails(updated, {
      finalAmountFormatted: formatPaise(breakdown.finalAmountPaise, updated.currency),
      overtimeMinutes: breakdown.overtimeMinutes,
      overtimeFormatted:
        breakdown.overtimeAmountPaise > 0
          ? formatPaise(breakdown.overtimeAmountPaise, updated.currency)
          : null,
      dueAmountFormatted: duePaise > 0 ? formatPaise(duePaise, updated.currency) : null,
    })

    const mailPromises: Array<Promise<boolean>> = [
      this.emailService.sendBookingNotificationSafe({
        to: updated.customer.email,
        eventType: 'CUSTOMER_CHECKED_OUT',
        details: emailDetails,
      }),
      this.emailService.sendBookingNotificationSafe({
        to: updated.listing.owner.email,
        eventType: 'OWNER_CUSTOMER_CHECKED_OUT',
        details: emailDetails,
      }),
    ]

    if (duePaise > 0) {
      mailPromises.push(
        this.emailService.sendBookingNotificationSafe({
          to: updated.customer.email,
          eventType: 'CUSTOMER_PAYMENT_DUE',
          details: emailDetails,
        }),
        this.emailService.sendBookingNotificationSafe({
          to: updated.listing.owner.email,
          eventType: 'OWNER_PAYMENT_OBLIGATION',
          details: emailDetails,
        }),
      )
    }

    await Promise.all(mailPromises)

    const latestAfterCheckout = await this.prisma.booking.findUniqueOrThrow({
      where: { id: updated.id },
      include: BOOKING_FULL_INCLUDE,
    })

    return {
      booking: serializeBooking(latestAfterCheckout, 'OWNER'),
      checkoutSummary: {
        ...breakdown,
        formattedOvertime: formatPaise(breakdown.overtimeAmountPaise, breakdown.currency),
        formattedFinal: formatPaise(breakdown.finalAmountPaise, breakdown.currency),
      },
    }
  }

  // ============================================================================
  // ADMIN BOOKINGS MANAGEMENT (READ-ONLY AUDIT VISIBILITY)
  // ============================================================================

  async listAdminBookings(query: AdminListQuery) {
    const where: Prisma.BookingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.listingId ? { listingId: query.listingId } : {}),
      ...(query.customerEmail
        ? { customer: { email: { contains: query.customerEmail, mode: 'insensitive' } } }
        : {}),
      ...(query.ownerEmail
        ? { listing: { owner: { email: { contains: query.ownerEmail, mode: 'insensitive' } } } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { bookingReference: { contains: query.search, mode: 'insensitive' } },
              { vehiclePlateNumber: { contains: query.search, mode: 'insensitive' } },
              { customer: { email: { contains: query.search, mode: 'insensitive' } } },
              { listing: { title: { contains: query.search, mode: 'insensitive' } } },
              { listing: { owner: { email: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    }

    if (query.date) {
      const dayStart = new Date(`${query.date}T00:00:00.000Z`)
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60_000)
      where.startTime = { gte: dayStart, lt: dayEnd }
    }

    const skip = (query.page - 1) * query.limit
    const statuses = Object.values(BookingStatus)

    const [items, total, ...statusCounts] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        include: BOOKING_FULL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.booking.count({ where }),
      ...statuses.map((status) => this.prisma.booking.count({ where: { status } })),
    ])

    const byStatus: Record<BookingStatus, number> = {
      PENDING_PAYMENT: 0,
      CONFIRMED: 0,
      ACTIVE: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      EXPIRED: 0,
      NO_SHOW: 0,
    }
    statuses.forEach((st, idx) => {
      byStatus[st] = statusCounts[idx] ?? 0
    })

    return {
      bookings: items.map((b) => serializeBooking(b, 'ADMIN')),
      summary: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        byStatus,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getAdminBookingById(bookingId: string) {
    if (!isUuid(bookingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: BOOKING_FULL_INCLUDE,
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }
    return serializeBooking(booking, 'ADMIN')
  }

  // ============================================================================
  // RESERVATION HOLD EXPIRATION SWEEPER
  // ============================================================================

  async expireStaleHolds(now: Date = new Date()): Promise<number> {
    const staleBookings = await this.prisma.booking.findMany({
      where: {
        status: BookingStatus.PENDING_PAYMENT,
        holdExpiresAt: { lte: now },
      },
      select: { id: true },
      take: 100,
    })

    let expiredCount = 0

    for (const row of staleBookings) {
      const expired = await this.prisma.$transaction(async (tx) => {
        const current = await tx.booking.findFirst({
          where: {
            id: row.id,
            status: BookingStatus.PENDING_PAYMENT,
            holdExpiresAt: { lte: now },
          },
          include: { reservationHold: true, paymentObligation: true },
        })
        if (!current) return null

        await tx.booking.update({
          where: { id: current.id },
          data: {
            status: BookingStatus.EXPIRED,
            paymentStatus: PaymentStatus.FAILED,
          },
        })

        if (current.reservationHold) {
          await tx.reservationHold.update({
            where: { id: current.reservationHold.id },
            data: { status: HoldStatus.EXPIRED, releasedAt: now },
          })
        }

        if (current.paymentObligation) {
          await tx.paymentObligation.update({
            where: { id: current.paymentObligation.id },
            data: {
              status: PaymentStatus.FAILED,
              dueAmountPaise: 0,
              notes: 'Upfront payment hold expired without verified payment.',
            },
          })
        }

        await tx.paymentRecord.updateMany({
          where: { bookingId: current.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.FAILED,
            failureReason: 'Reservation hold expired before payment confirmation.',
          },
        })

        if (this.monetizationService) {
          await this.monetizationService.handleBookingCancelledOrExpiredInTx(tx, current.id)
        }

        await tx.bookingStatusHistory.create({
          data: {
            bookingId: current.id,
            actorUserId: null,
            previousStatus: BookingStatus.PENDING_PAYMENT,
            newStatus: BookingStatus.EXPIRED,
            reason: 'Reservation hold expired automatically.',
          },
        })

        return tx.booking.findUnique({
          where: { id: current.id },
          include: BOOKING_FULL_INCLUDE,
        })
      })

      if (expired) {
        expiredCount += 1
        this.realtimeService.emitBookingEvent({
          event: 'booking.expired',
          customerId: expired.customerId,
          ownerId: expired.listing.ownerId,
          payload: {
            bookingId: expired.id,
            bookingReference: expired.bookingReference,
            listingId: expired.listingId,
            status: expired.status,
            paymentStatus: expired.paymentStatus,
            occurredAt: now.toISOString(),
          },
        })
        await this.emailService.sendBookingNotificationSafe({
          to: expired.customer.email,
          eventType: 'CUSTOMER_HOLD_EXPIRED',
          details: toEmailDetails(expired),
        })
      }
    }

    return expiredCount
  }
}
