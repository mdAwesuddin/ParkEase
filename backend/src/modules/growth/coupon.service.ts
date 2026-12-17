import {
  BookingStatus,
  CouponRestorationPolicy,
  CouponStatus,
  DiscountType,
  PaymentPolicy,
  RiskSeverity,
  RiskSignalType,
  type Coupon,
  type Prisma,
  type PrismaClient,
  type VehicleType,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import type { OperationalRiskService } from '../trust-ops/risk.service.js'

export interface CouponEvaluationContext {
  code: string
  customerId: string
  listingId: string
  ownerId: string
  city: string
  vehicleType: VehicleType
  paymentPolicy: PaymentPolicy
  bookingAmountPaise: number
  bookingStartTime: Date
  now?: Date
}

export interface EvaluatedCouponDiscount {
  couponId: string
  code: string
  name: string
  discountType: DiscountType
  discountValue: number
  discountPaise: number
  originalAmountPaise: number
  finalAmountPaise: number
  stackable: boolean
  restorationPolicy: CouponRestorationPolicy
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
}

function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':')
  return Number(hStr) * 60 + Number(mStr)
}

/**
 * Pure deterministic discount calculation in integer paise.
 * Percentage discounts use basis points (1000 = 10%, 10000 = 100%).
 */
export function computeCouponDiscountPaise(params: {
  discountType: DiscountType
  discountValue: number
  bookingAmountPaise: number
  maxDiscountPaise: number | null
}): number {
  const amount = Math.max(0, Math.round(params.bookingAmountPaise))
  if (amount === 0) return 0

  let rawDiscount = 0
  if (params.discountType === DiscountType.PERCENTAGE) {
    rawDiscount = Math.floor((amount * params.discountValue) / 10000)
  } else {
    rawDiscount = params.discountValue
  }

  if (params.maxDiscountPaise !== null && params.maxDiscountPaise >= 0) {
    rawDiscount = Math.min(rawDiscount, params.maxDiscountPaise)
  }

  return Math.max(0, Math.min(amount, rawDiscount))
}

export function serializeCoupon(coupon: Coupon) {
  return {
    id: coupon.id,
    code: coupon.code,
    name: coupon.name,
    description: coupon.description,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    discountPercent: coupon.discountType === DiscountType.PERCENTAGE ? coupon.discountValue / 100 : null,
    minBookingValuePaise: coupon.minBookingValuePaise,
    maxDiscountPaise: coupon.maxDiscountPaise,
    startsAt: coupon.startsAt.toISOString(),
    expiresAt: coupon.expiresAt.toISOString(),
    totalRedemptionLimit: coupon.totalRedemptionLimit,
    currentRedemptions: coupon.currentRedemptions,
    perCustomerLimit: coupon.perCustomerLimit,
    firstBookingOnly: coupon.firstBookingOnly,
    newCustomerOnly: coupon.newCustomerOnly,
    stackable: coupon.stackable,
    restorationPolicy: coupon.restorationPolicy,
    eligibleListingIds: asStringArray(coupon.eligibleListingIdsJson),
    eligibleOwnerIds: asStringArray(coupon.eligibleOwnerIdsJson),
    eligibleVehicleTypes: asStringArray(coupon.eligibleVehicleTypesJson),
    eligibleCities: asStringArray(coupon.eligibleCitiesJson),
    eligibleCustomerIds: asStringArray(coupon.eligibleCustomerIdsJson),
    applicablePaymentPolicies: asStringArray(coupon.applicablePaymentPoliciesJson),
    validTimeStart: coupon.validTimeStart,
    validTimeEnd: coupon.validTimeEnd,
    status: coupon.status,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  }
}

export class CouponService {
  private readonly prisma: PrismaClient
  private readonly audit: AdminAuditService
  private readonly riskService?: OperationalRiskService

  constructor(deps: {
    prisma: PrismaClient
    audit: AdminAuditService
    riskService?: OperationalRiskService
  }) {
    this.prisma = deps.prisma
    this.audit = deps.audit
    this.riskService = deps.riskService
  }

  async listAvailableForCustomer(params: {
    customerId?: string | null
    listingId?: string
    city?: string
    vehicleType?: VehicleType
  }) {
    const now = new Date()
    let listingOwnerId: string | null = null
    let listingCity: string | null = params.city ?? null

    if (params.listingId) {
      const listing = await this.prisma.parkingListing.findUnique({
        where: { id: params.listingId },
        select: { id: true, ownerId: true, city: true },
      })
      if (listing) {
        listingOwnerId = listing.ownerId
        listingCity = listing.city
      }
    }

    const coupons = await this.prisma.coupon.findMany({
      where: {
        status: CouponStatus.ACTIVE,
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'desc' }],
      take: 50,
    })

    const customerRedemptionCounts = new Map<string, number>()
    let customerPriorBookings = 0

    if (params.customerId) {
      const [redemptions, priorCount] = await Promise.all([
        this.prisma.couponRedemption.groupBy({
          by: ['couponId'],
          where: {
            customerId: params.customerId,
            status: { in: ['APPLIED', 'CONSUMED'] },
          },
          _count: { _all: true },
        }),
        this.prisma.booking.count({
          where: {
            customerId: params.customerId,
            status: {
              in: [
                BookingStatus.CONFIRMED,
                BookingStatus.ACTIVE,
                BookingStatus.COMPLETED,
              ],
            },
          },
        }),
      ])
      for (const r of redemptions) {
        customerRedemptionCounts.set(r.couponId, r._count._all)
      }
      customerPriorBookings = priorCount
    }

    return coupons
      .filter((c) => {
        if (c.totalRedemptionLimit !== null && c.currentRedemptions >= c.totalRedemptionLimit) {
          return false
        }
        if (params.customerId) {
          const used = customerRedemptionCounts.get(c.id) ?? 0
          if (used >= c.perCustomerLimit) return false
          if ((c.firstBookingOnly || c.newCustomerOnly) && customerPriorBookings > 0) return false
        }
        const eligibleCustomers = asStringArray(c.eligibleCustomerIdsJson)
        if (eligibleCustomers.length > 0) {
          if (!params.customerId || !eligibleCustomers.includes(params.customerId)) return false
        }
        const eligibleListings = asStringArray(c.eligibleListingIdsJson)
        if (params.listingId && eligibleListings.length > 0 && !eligibleListings.includes(params.listingId)) {
          return false
        }
        const eligibleOwners = asStringArray(c.eligibleOwnerIdsJson)
        if (listingOwnerId && eligibleOwners.length > 0 && !eligibleOwners.includes(listingOwnerId)) {
          return false
        }
        const eligibleVehicles = asStringArray(c.eligibleVehicleTypesJson)
        if (params.vehicleType && eligibleVehicles.length > 0 && !eligibleVehicles.includes(params.vehicleType)) {
          return false
        }
        const eligibleCities = asStringArray(c.eligibleCitiesJson).map((x) => x.toLowerCase())
        if (listingCity && eligibleCities.length > 0 && !eligibleCities.includes(listingCity.toLowerCase())) {
          return false
        }
        return true
      })
      .map(serializeCoupon)
  }

  /**
   * Authoritative backend evaluation of a coupon against a booking context.
   * Can run inside an existing Prisma transaction (`tx`) or standalone.
   */
  async evaluateCoupon(
    ctx: CouponEvaluationContext,
    tx?: Prisma.TransactionClient,
  ): Promise<EvaluatedCouponDiscount> {
    const db = tx ?? this.prisma
    const normalizedCode = ctx.code.trim().toUpperCase()
    const now = ctx.now ?? new Date()

    const coupon = await db.coupon.findUnique({
      where: { code: normalizedCode },
    })

    if (!coupon) {
      throw new AppError(404, 'COUPON_NOT_FOUND', `Coupon "${normalizedCode}" was not found.`)
    }

    if (coupon.status !== CouponStatus.ACTIVE) {
      throw new AppError(400, 'COUPON_INVALID', `Coupon "${normalizedCode}" is not currently active.`)
    }

    if (now < coupon.startsAt) {
      throw new AppError(
        400,
        'COUPON_NOT_STARTED',
        `Coupon "${normalizedCode}" is not valid until ${coupon.startsAt.toISOString()}.`,
      )
    }

    if (now > coupon.expiresAt) {
      throw new AppError(400, 'COUPON_EXPIRED', `Coupon "${normalizedCode}" has expired.`)
    }

    if (coupon.totalRedemptionLimit !== null && coupon.currentRedemptions >= coupon.totalRedemptionLimit) {
      throw new AppError(
        409,
        'COUPON_LIMIT_EXCEEDED',
        `Coupon "${normalizedCode}" has reached its maximum redemption limit.`,
      )
    }

    if (ctx.bookingAmountPaise < coupon.minBookingValuePaise) {
      throw new AppError(
        400,
        'COUPON_INELIGIBLE',
        `Minimum booking value of ₹${(coupon.minBookingValuePaise / 100).toFixed(2)} is required for "${normalizedCode}".`,
      )
    }

    // Time-of-day window validation (UTC HH:MM of booking start)
    if (coupon.validTimeStart && coupon.validTimeEnd) {
      const startMins = ctx.bookingStartTime.getUTCHours() * 60 + ctx.bookingStartTime.getUTCMinutes()
      const windowStart = parseHHMMToMinutes(coupon.validTimeStart)
      const windowEnd = parseHHMMToMinutes(coupon.validTimeEnd)
      const inWindow =
        windowStart <= windowEnd
          ? startMins >= windowStart && startMins <= windowEnd
          : startMins >= windowStart || startMins <= windowEnd
      if (!inWindow) {
        throw new AppError(
          400,
          'COUPON_INELIGIBLE',
          `Coupon "${normalizedCode}" is only valid for bookings starting between ${coupon.validTimeStart} and ${coupon.validTimeEnd} UTC.`,
        )
      }
    }

    const eligibleListings = asStringArray(coupon.eligibleListingIdsJson)
    if (eligibleListings.length > 0 && !eligibleListings.includes(ctx.listingId)) {
      throw new AppError(400, 'COUPON_INELIGIBLE', `Coupon "${normalizedCode}" is not valid for this parking listing.`)
    }

    const eligibleOwners = asStringArray(coupon.eligibleOwnerIdsJson)
    if (eligibleOwners.length > 0 && !eligibleOwners.includes(ctx.ownerId)) {
      throw new AppError(400, 'COUPON_INELIGIBLE', `Coupon "${normalizedCode}" is not valid for this parking operator.`)
    }

    const eligibleVehicles = asStringArray(coupon.eligibleVehicleTypesJson)
    if (eligibleVehicles.length > 0 && !eligibleVehicles.includes(ctx.vehicleType)) {
      throw new AppError(
        400,
        'COUPON_INELIGIBLE',
        `Coupon "${normalizedCode}" does not apply to vehicle type ${ctx.vehicleType}.`,
      )
    }

    const eligibleCities = asStringArray(coupon.eligibleCitiesJson).map((c) => c.toLowerCase())
    if (eligibleCities.length > 0 && !eligibleCities.includes(ctx.city.toLowerCase())) {
      throw new AppError(400, 'COUPON_INELIGIBLE', `Coupon "${normalizedCode}" is not valid in ${ctx.city}.`)
    }

    const eligibleCustomers = asStringArray(coupon.eligibleCustomerIdsJson)
    if (eligibleCustomers.length > 0 && !eligibleCustomers.includes(ctx.customerId)) {
      throw new AppError(403, 'COUPON_INELIGIBLE', `Your account is not eligible for coupon "${normalizedCode}".`)
    }

    const applicablePolicies = asStringArray(coupon.applicablePaymentPoliciesJson)
    if (applicablePolicies.length > 0 && !applicablePolicies.includes(ctx.paymentPolicy)) {
      throw new AppError(
        400,
        'COUPON_INELIGIBLE',
        `Coupon "${normalizedCode}" does not apply to ${ctx.paymentPolicy} bookings.`,
      )
    }

    // Per-customer redemption limit
    const customerRedemptions = await db.couponRedemption.count({
      where: {
        couponId: coupon.id,
        customerId: ctx.customerId,
        status: { in: ['APPLIED', 'CONSUMED'] },
      },
    })
    if (customerRedemptions >= coupon.perCustomerLimit) {
      throw new AppError(
        409,
        'COUPON_ALREADY_REDEEMED',
        `You have already reached the per-customer usage limit for coupon "${normalizedCode}".`,
      )
    }

    // First-booking / new-customer eligibility
    if (coupon.firstBookingOnly || coupon.newCustomerOnly) {
      const priorBookings = await db.booking.count({
        where: {
          customerId: ctx.customerId,
          status: {
            in: [
              BookingStatus.PENDING_PAYMENT,
              BookingStatus.CONFIRMED,
              BookingStatus.ACTIVE,
              BookingStatus.COMPLETED,
            ],
          },
        },
      })
      if (priorBookings > 0) {
        throw new AppError(
          400,
          'COUPON_INELIGIBLE',
          `Coupon "${normalizedCode}" is exclusively for first-time bookings.`,
        )
      }
    }

    const discountPaise = computeCouponDiscountPaise({
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      bookingAmountPaise: ctx.bookingAmountPaise,
      maxDiscountPaise: coupon.maxDiscountPaise,
    })

    return {
      couponId: coupon.id,
      code: coupon.code,
      name: coupon.name,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountPaise,
      originalAmountPaise: ctx.bookingAmountPaise,
      finalAmountPaise: Math.max(0, ctx.bookingAmountPaise - discountPaise),
      stackable: coupon.stackable,
      restorationPolicy: coupon.restorationPolicy,
    }
  }

  /**
   * Atomically locks the coupon row (PostgreSQL FOR UPDATE), re-verifies all limits & eligibility,
   * increments current_redemptions, and records the CouponRedemption linked to the booking.
   */
  async redeemCouponInTx(
    tx: Prisma.TransactionClient,
    params: CouponEvaluationContext & { bookingId: string },
  ): Promise<EvaluatedCouponDiscount> {
    const normalizedCode = params.code.trim().toUpperCase()

    // Lock coupon row for update to guarantee concurrency safety on totalRedemptionLimit
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM coupons WHERE code = ${normalizedCode} FOR UPDATE
    `
    if (lockedRows.length === 0) {
      throw new AppError(404, 'COUPON_NOT_FOUND', `Coupon "${normalizedCode}" was not found.`)
    }

    // Prevent duplicate redemption for the same booking
    const existingForBooking = await tx.couponRedemption.findUnique({
      where: { bookingId: params.bookingId },
    })
    if (existingForBooking) {
      throw new AppError(409, 'COUPON_ALREADY_REDEEMED', 'A coupon has already been applied to this booking.')
    }

    const evaluated = await this.evaluateCoupon(params, tx)

    await tx.coupon.update({
      where: { id: evaluated.couponId },
      data: { currentRedemptions: { increment: 1 } },
    })

    await tx.couponRedemption.create({
      data: {
        couponId: evaluated.couponId,
        bookingId: params.bookingId,
        customerId: params.customerId,
        discountAppliedPaise: evaluated.discountPaise,
        originalAmountPaise: evaluated.originalAmountPaise,
        finalAmountPaise: evaluated.finalAmountPaise,
        status: 'APPLIED',
      },
    })

    // Also increment linked active GrowthCampaign redemption counters / budget atomically
    await tx.growthCampaign.updateMany({
      where: {
        linkedCouponId: evaluated.couponId,
        status: 'ACTIVE',
      },
      data: {
        redemptionsCount: { increment: 1 },
        budgetSpentPaise: { increment: evaluated.discountPaise },
      },
    })

    return evaluated
  }

  /**
   * Checks abnormal coupon redemption velocity (non-blocking fraud alert for Admin).
   */
  async checkCouponAbuseSignal(customerId: string) {
    if (!this.riskService) return
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const recentRedemptions = await this.prisma.couponRedemption.count({
      where: { customerId, createdAt: { gte: since } },
    })
    if (recentRedemptions >= 5) {
      await this.riskService.raiseFlagIfThresholdMet({
        entityType: 'USER',
        entityId: customerId,
        userId: customerId,
        signalType: RiskSignalType.SUSPICIOUS_RESERVATION_PATTERN,
        severity: RiskSeverity.MEDIUM,
        score: Math.min(95, 50 + recentRedemptions * 5),
        summary: `Customer redeemed ${recentRedemptions} promotional coupons within 24 hours.`,
        details: { recentRedemptions, windowHours: 24, source: 'PHASE_8_COUPON_ABUSE' },
      })
    }
  }

  /**
   * Restores or forfeits a coupon redemption when a booking is cancelled or hold expires,
   * strictly according to the coupon's configured restorationPolicy.
   * Never issues a cash refund for a promotional discount.
   */
  async handleBookingCancelledInTx(tx: Prisma.TransactionClient, bookingId: string) {
    const redemption = await tx.couponRedemption.findUnique({
      where: { bookingId },
      include: { coupon: true },
    })
    if (!redemption || redemption.status !== 'APPLIED') {
      return null
    }

    if (redemption.coupon.restorationPolicy === CouponRestorationPolicy.RESTORE_ON_CANCEL) {
      await tx.$queryRaw`SELECT id FROM coupons WHERE id = ${redemption.couponId}::uuid FOR UPDATE`
      await tx.couponRedemption.update({
        where: { id: redemption.id },
        data: { status: 'RESTORED', restoredAt: new Date() },
      })
      await tx.coupon.update({
        where: { id: redemption.couponId },
        data: {
          currentRedemptions: {
            decrement: redemption.coupon.currentRedemptions > 0 ? 1 : 0,
          },
        },
      })
      return { restored: true, couponCode: redemption.coupon.code }
    }

    await tx.couponRedemption.update({
      where: { id: redemption.id },
      data: { status: 'FORFEITED' },
    })
    return { restored: false, couponCode: redemption.coupon.code }
  }

  // ============================================================================
  // ADMIN MANAGEMENT
  // ============================================================================

  async adminListCoupons(query: { status?: CouponStatus; search?: string; page: number; limit: number }) {
    const where: Prisma.CouponWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { name: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [coupons, total] = await Promise.all([
      this.prisma.coupon.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.coupon.count({ where }),
    ])

    return {
      coupons: coupons.map(serializeCoupon),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async adminCreateCoupon(
    adminUserId: string,
    input: {
      code: string
      name: string
      description?: string | null
      discountType: DiscountType
      discountValue: number
      minBookingValuePaise: number
      maxDiscountPaise?: number | null
      startsAt: string
      expiresAt: string
      totalRedemptionLimit?: number | null
      perCustomerLimit: number
      firstBookingOnly: boolean
      newCustomerOnly: boolean
      stackable: boolean
      restorationPolicy: CouponRestorationPolicy
      eligibleListingIds: string[]
      eligibleOwnerIds: string[]
      eligibleVehicleTypes: VehicleType[]
      eligibleCities: string[]
      eligibleCustomerIds: string[]
      applicablePaymentPolicies: PaymentPolicy[]
      validTimeStart?: string | null
      validTimeEnd?: string | null
      status: CouponStatus
    },
  ) {
    const existing = await this.prisma.coupon.findUnique({ where: { code: input.code } })
    if (existing) {
      throw new AppError(409, 'VALIDATION_ERROR', `Coupon code "${input.code}" already exists.`)
    }

    const coupon = await this.prisma.$transaction(async (tx) => {
      const created = await tx.coupon.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          discountType: input.discountType,
          discountValue: input.discountValue,
          minBookingValuePaise: input.minBookingValuePaise,
          maxDiscountPaise: input.maxDiscountPaise ?? null,
          startsAt: new Date(input.startsAt),
          expiresAt: new Date(input.expiresAt),
          totalRedemptionLimit: input.totalRedemptionLimit ?? null,
          perCustomerLimit: input.perCustomerLimit,
          firstBookingOnly: input.firstBookingOnly,
          newCustomerOnly: input.newCustomerOnly,
          stackable: input.stackable,
          restorationPolicy: input.restorationPolicy,
          eligibleListingIdsJson: input.eligibleListingIds,
          eligibleOwnerIdsJson: input.eligibleOwnerIds,
          eligibleVehicleTypesJson: input.eligibleVehicleTypes,
          eligibleCitiesJson: input.eligibleCities,
          eligibleCustomerIdsJson: input.eligibleCustomerIds,
          applicablePaymentPoliciesJson: input.applicablePaymentPolicies,
          validTimeStart: input.validTimeStart ?? null,
          validTimeEnd: input.validTimeEnd ?? null,
          status: input.status,
          createdByAdminId: adminUserId,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'COUPON_CREATED',
          entityType: 'COUPON',
          entityId: created.id,
          after: serializeCoupon(created),
        },
        tx,
      )

      return created
    })

    return serializeCoupon(coupon)
  }

  async adminUpdateCoupon(
    adminUserId: string,
    couponId: string,
    input: Partial<{
      name: string
      description: string | null
      discountType: DiscountType
      discountValue: number
      minBookingValuePaise: number
      maxDiscountPaise: number | null
      startsAt: string
      expiresAt: string
      totalRedemptionLimit: number | null
      perCustomerLimit: number
      firstBookingOnly: boolean
      newCustomerOnly: boolean
      stackable: boolean
      restorationPolicy: CouponRestorationPolicy
      eligibleListingIds: string[]
      eligibleOwnerIds: string[]
      eligibleVehicleTypes: VehicleType[]
      eligibleCities: string[]
      eligibleCustomerIds: string[]
      applicablePaymentPolicies: PaymentPolicy[]
      validTimeStart: string | null
      validTimeEnd: string | null
      reason: string
    }>,
  ) {
    const existing = await this.prisma.coupon.findUnique({ where: { id: couponId } })
    if (!existing) {
      throw new AppError(404, 'COUPON_NOT_FOUND', 'Coupon not found.')
    }

    const nextStartsAt = input.startsAt ? new Date(input.startsAt) : existing.startsAt
    const nextExpiresAt = input.expiresAt ? new Date(input.expiresAt) : existing.expiresAt
    if (nextExpiresAt <= nextStartsAt) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Coupon expiry date must be after start date.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.coupon.update({
        where: { id: couponId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.discountType !== undefined ? { discountType: input.discountType } : {}),
          ...(input.discountValue !== undefined ? { discountValue: input.discountValue } : {}),
          ...(input.minBookingValuePaise !== undefined
            ? { minBookingValuePaise: input.minBookingValuePaise }
            : {}),
          ...(input.maxDiscountPaise !== undefined ? { maxDiscountPaise: input.maxDiscountPaise } : {}),
          ...(input.startsAt !== undefined ? { startsAt: nextStartsAt } : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: nextExpiresAt } : {}),
          ...(input.totalRedemptionLimit !== undefined
            ? { totalRedemptionLimit: input.totalRedemptionLimit }
            : {}),
          ...(input.perCustomerLimit !== undefined ? { perCustomerLimit: input.perCustomerLimit } : {}),
          ...(input.firstBookingOnly !== undefined ? { firstBookingOnly: input.firstBookingOnly } : {}),
          ...(input.newCustomerOnly !== undefined ? { newCustomerOnly: input.newCustomerOnly } : {}),
          ...(input.stackable !== undefined ? { stackable: input.stackable } : {}),
          ...(input.restorationPolicy !== undefined ? { restorationPolicy: input.restorationPolicy } : {}),
          ...(input.eligibleListingIds !== undefined
            ? { eligibleListingIdsJson: input.eligibleListingIds }
            : {}),
          ...(input.eligibleOwnerIds !== undefined ? { eligibleOwnerIdsJson: input.eligibleOwnerIds } : {}),
          ...(input.eligibleVehicleTypes !== undefined
            ? { eligibleVehicleTypesJson: input.eligibleVehicleTypes }
            : {}),
          ...(input.eligibleCities !== undefined ? { eligibleCitiesJson: input.eligibleCities } : {}),
          ...(input.eligibleCustomerIds !== undefined
            ? { eligibleCustomerIdsJson: input.eligibleCustomerIds }
            : {}),
          ...(input.applicablePaymentPolicies !== undefined
            ? { applicablePaymentPoliciesJson: input.applicablePaymentPolicies }
            : {}),
          ...(input.validTimeStart !== undefined ? { validTimeStart: input.validTimeStart } : {}),
          ...(input.validTimeEnd !== undefined ? { validTimeEnd: input.validTimeEnd } : {}),
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'COUPON_UPDATED',
          entityType: 'COUPON',
          entityId: couponId,
          reason: input.reason,
          before: serializeCoupon(existing),
          after: serializeCoupon(record),
        },
        tx,
      )

      return record
    })

    return serializeCoupon(updated)
  }

  async adminSetCouponStatus(adminUserId: string, couponId: string, status: CouponStatus, reason?: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id: couponId } })
    if (!existing) {
      throw new AppError(404, 'COUPON_NOT_FOUND', 'Coupon not found.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.coupon.update({
        where: { id: couponId },
        data: { status },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: status === CouponStatus.ACTIVE ? 'COUPON_ACTIVATED' : 'COUPON_DEACTIVATED',
          entityType: 'COUPON',
          entityId: couponId,
          reason,
          before: { status: existing.status },
          after: { status: record.status },
        },
        tx,
      )

      return record
    })

    return serializeCoupon(updated)
  }
}
