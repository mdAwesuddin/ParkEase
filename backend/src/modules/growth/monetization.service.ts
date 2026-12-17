import type { PaymentPolicy, Prisma, VehicleType } from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { CouponService, EvaluatedCouponDiscount } from './coupon.service.js'
import type { LoyaltyService } from './loyalty.service.js'
import type { EvaluatedOwnerPromotion, PromotionService } from './promotion.service.js'
import type { ReferralService } from './referral.service.js'

export interface BookingDiscountContext {
  customerId: string
  listingId: string
  ownerId: string
  city: string
  vehicleType: VehicleType
  paymentPolicy: PaymentPolicy
  durationMinutes: number
  baseSubtotalPaise: number
  bookingStartTime: Date
  couponCode?: string | null
  loyaltyPointsToRedeem?: number | null
  promotionCampaignId?: string | null
}

export interface EvaluatedBookingDiscounts {
  totalDiscountPaise: number
  coupon: EvaluatedCouponDiscount | null
  ownerPromotion: EvaluatedOwnerPromotion | null
  loyaltyRedemption: {
    pointsRedeemed: number
    discountPaise: number
    pointValuePaise: number
    remainingBalance: number
  } | null
  breakdown: Array<{
    source: 'COUPON' | 'OWNER_PROMOTION' | 'LOYALTY_POINTS'
    label: string
    discountPaise: number
    code?: string
    points?: number
  }>
}

/**
 * Centralized monetization facade orchestrating authoritative backend booking discounts,
 * anti-stacking validation, atomic redemptions, cancellation restorations, and post-booking rewards.
 */
export class MonetizationService {
  public readonly coupons: CouponService
  public readonly promotions: PromotionService
  public readonly loyalty: LoyaltyService
  public readonly referrals: ReferralService

  constructor(deps: {
    coupons: CouponService
    promotions: PromotionService
    loyalty: LoyaltyService
    referrals: ReferralService
  }) {
    this.coupons = deps.coupons
    this.promotions = deps.promotions
    this.loyalty = deps.loyalty
    this.referrals = deps.referrals
  }

  /**
   * Evaluates coupon + owner promotion + loyalty points redemption with strict server-side
   * anti-stacking rules. Never trusts client-computed discount amounts.
   */
  async evaluateBookingDiscounts(
    ctx: BookingDiscountContext,
    tx?: Prisma.TransactionClient,
  ): Promise<EvaluatedBookingDiscounts> {
    let remainingPayablePaise = Math.max(0, ctx.baseSubtotalPaise)
    let couponResult: EvaluatedCouponDiscount | null = null
    let promoResult: EvaluatedOwnerPromotion | null = null
    let loyaltyResult: EvaluatedBookingDiscounts['loyaltyRedemption'] = null
    const breakdown: EvaluatedBookingDiscounts['breakdown'] = []

    const hasCoupon = Boolean(ctx.couponCode && ctx.couponCode.trim().length > 0)

    if (hasCoupon) {
      couponResult = await this.coupons.evaluateCoupon(
        {
          code: ctx.couponCode!.trim(),
          customerId: ctx.customerId,
          listingId: ctx.listingId,
          ownerId: ctx.ownerId,
          city: ctx.city,
          vehicleType: ctx.vehicleType,
          paymentPolicy: ctx.paymentPolicy,
          bookingAmountPaise: remainingPayablePaise,
          bookingStartTime: ctx.bookingStartTime,
        },
        tx,
      )
      remainingPayablePaise = Math.max(0, remainingPayablePaise - couponResult.discountPaise)
      breakdown.push({
        source: 'COUPON',
        label: `Coupon ${couponResult.code}`,
        discountPaise: couponResult.discountPaise,
        code: couponResult.code,
      })
    }

    // Evaluate owner promotional campaign
    const candidatePromo = await this.promotions.findBestEligiblePromotion(
      {
        listingId: ctx.listingId,
        ownerId: ctx.ownerId,
        vehicleType: ctx.vehicleType,
        durationMinutes: ctx.durationMinutes,
        bookingAmountPaise: remainingPayablePaise,
        promotionCampaignId: ctx.promotionCampaignId ?? undefined,
      },
      tx,
    )

    if (candidatePromo) {
      if (couponResult) {
        // Explicit stacking check: both coupon AND owner promo must allow stacking
        if (couponResult.stackable && candidatePromo.stackableWithCoupons) {
          promoResult = candidatePromo
        } else if (ctx.promotionCampaignId) {
          throw new AppError(
            400,
            'COUPON_STACKING_NOT_ALLOWED',
            `Coupon "${couponResult.code}" cannot be combined with owner promotion "${candidatePromo.name}".`,
          )
        }
      } else {
        promoResult = candidatePromo
      }

      if (promoResult && promoResult.discountPaise > 0) {
        remainingPayablePaise = Math.max(0, remainingPayablePaise - promoResult.discountPaise)
        breakdown.push({
          source: 'OWNER_PROMOTION',
          label: promoResult.name,
          discountPaise: promoResult.discountPaise,
        })
      }
    }

    // Evaluate optional loyalty point redemption against remaining payable amount
    if (ctx.loyaltyPointsToRedeem && ctx.loyaltyPointsToRedeem > 0) {
      loyaltyResult = await this.loyalty.evaluateRedemption(
        {
          customerId: ctx.customerId,
          pointsToRedeem: ctx.loyaltyPointsToRedeem,
          payableAmountPaise: remainingPayablePaise,
        },
        tx,
      )
      remainingPayablePaise = Math.max(0, remainingPayablePaise - loyaltyResult.discountPaise)
      breakdown.push({
        source: 'LOYALTY_POINTS',
        label: `Loyalty Redemption (${loyaltyResult.pointsRedeemed} pts)`,
        discountPaise: loyaltyResult.discountPaise,
        points: loyaltyResult.pointsRedeemed,
      })
    }

    const totalDiscountPaise = Math.min(
      ctx.baseSubtotalPaise,
      (couponResult?.discountPaise ?? 0) +
        (promoResult?.discountPaise ?? 0) +
        (loyaltyResult?.discountPaise ?? 0),
    )

    return {
      totalDiscountPaise,
      coupon: couponResult,
      ownerPromotion: promoResult,
      loyaltyRedemption: loyaltyResult,
      breakdown,
    }
  }

  /**
   * Atomically commits coupon, owner promotion, and loyalty redemptions inside the booking creation transaction.
   */
  async commitBookingDiscountsInTx(
    tx: Prisma.TransactionClient,
    params: BookingDiscountContext & { bookingId: string },
  ): Promise<EvaluatedBookingDiscounts> {
    let remainingPayablePaise = Math.max(0, params.baseSubtotalPaise)
    let couponResult: EvaluatedCouponDiscount | null = null
    let promoResult: EvaluatedOwnerPromotion | null = null
    let loyaltyResult: EvaluatedBookingDiscounts['loyaltyRedemption'] = null
    const breakdown: EvaluatedBookingDiscounts['breakdown'] = []

    const hasCoupon = Boolean(params.couponCode && params.couponCode.trim().length > 0)

    if (hasCoupon) {
      couponResult = await this.coupons.redeemCouponInTx(tx, {
        bookingId: params.bookingId,
        code: params.couponCode!.trim(),
        customerId: params.customerId,
        listingId: params.listingId,
        ownerId: params.ownerId,
        city: params.city,
        vehicleType: params.vehicleType,
        paymentPolicy: params.paymentPolicy,
        bookingAmountPaise: remainingPayablePaise,
        bookingStartTime: params.bookingStartTime,
      })
      remainingPayablePaise = Math.max(0, remainingPayablePaise - couponResult.discountPaise)
      breakdown.push({
        source: 'COUPON',
        label: `Coupon ${couponResult.code}`,
        discountPaise: couponResult.discountPaise,
        code: couponResult.code,
      })
    }

    const candidatePromo = await this.promotions.findBestEligiblePromotion(
      {
        listingId: params.listingId,
        ownerId: params.ownerId,
        vehicleType: params.vehicleType,
        durationMinutes: params.durationMinutes,
        bookingAmountPaise: remainingPayablePaise,
        promotionCampaignId: params.promotionCampaignId ?? undefined,
      },
      tx,
    )

    if (candidatePromo) {
      if (couponResult) {
        if (couponResult.stackable && candidatePromo.stackableWithCoupons) {
          promoResult = candidatePromo
        } else if (params.promotionCampaignId) {
          throw new AppError(
            400,
            'COUPON_STACKING_NOT_ALLOWED',
            `Coupon "${couponResult.code}" cannot be combined with owner promotion "${candidatePromo.name}".`,
          )
        }
      } else {
        promoResult = candidatePromo
      }

      if (promoResult && promoResult.discountPaise > 0) {
        await this.promotions.redeemPromotionInTx(tx, {
          campaignId: promoResult.campaignId,
          bookingId: params.bookingId,
          customerId: params.customerId,
          discountPaise: promoResult.discountPaise,
        })
        remainingPayablePaise = Math.max(0, remainingPayablePaise - promoResult.discountPaise)
        breakdown.push({
          source: 'OWNER_PROMOTION',
          label: promoResult.name,
          discountPaise: promoResult.discountPaise,
        })
      }
    }

    if (params.loyaltyPointsToRedeem && params.loyaltyPointsToRedeem > 0) {
      loyaltyResult = await this.loyalty.redeemForBookingInTx(tx, {
        customerId: params.customerId,
        bookingId: params.bookingId,
        pointsToRedeem: params.loyaltyPointsToRedeem,
        payableAmountPaise: remainingPayablePaise,
      })
      remainingPayablePaise = Math.max(0, remainingPayablePaise - loyaltyResult.discountPaise)
      breakdown.push({
        source: 'LOYALTY_POINTS',
        label: `Loyalty Redemption (${loyaltyResult.pointsRedeemed} pts)`,
        discountPaise: loyaltyResult.discountPaise,
        points: loyaltyResult.pointsRedeemed,
      })
    }

    const totalDiscountPaise = Math.min(
      params.baseSubtotalPaise,
      (couponResult?.discountPaise ?? 0) +
        (promoResult?.discountPaise ?? 0) +
        (loyaltyResult?.discountPaise ?? 0),
    )

    return {
      totalDiscountPaise,
      coupon: couponResult,
      ownerPromotion: promoResult,
      loyaltyRedemption: loyaltyResult,
      breakdown,
    }
  }

  /**
   * Restores coupon (if restorationPolicy allows), releases owner promo budget, and restores redeemed loyalty points
   * when a booking is cancelled or hold expires. Never issues cash refunds for promotional discounts.
   */
  async handleBookingCancelledOrExpiredInTx(tx: Prisma.TransactionClient, bookingId: string) {
    await this.coupons.handleBookingCancelledInTx(tx, bookingId)
    await this.promotions.handleBookingCancelledInTx(tx, bookingId)
    await this.loyalty.restoreRedeemedPointsOnCancelInTx(tx, bookingId)
  }

  /**
   * Post-completion / post-payment rewards trigger (idempotent).
   * Awards loyalty points and qualifies/rewards referrals safely without blocking core booking flows.
   */
  async handleBookingCompletedOrPaid(bookingId: string) {
    try {
      await this.loyalty.awardPointsForCompletedBooking(bookingId)
    } catch {
      // Non-blocking: loyalty ledger errors never break completed bookings
    }
    try {
      await this.referrals.evaluateAndRewardQualifyingBooking(bookingId)
    } catch {
      // Non-blocking: referral errors never break completed bookings
    }
  }

  /**
   * Reverses earned loyalty points and referral rewards when a qualifying booking is refunded.
   */
  async handleBookingRefunded(bookingId: string, fullRefund: boolean) {
    if (!fullRefund) return
    try {
      await this.loyalty.reverseEarnedPointsForBooking(bookingId, 'Full booking refund processed')
    } catch {
      // Non-blocking
    }
    try {
      await this.referrals.reverseReferralForRefundedBooking(bookingId)
    } catch {
      // Non-blocking
    }
  }
}
