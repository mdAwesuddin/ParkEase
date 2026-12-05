import {
  PaymentMethodChoice,
  PaymentPolicy,
  type ParkingPricing,
  type Prisma,
  type VehicleType,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'

export interface PricingPolicyContext {
  currency: string
  paymentPolicy: PaymentPolicy
  gracePeriodMinutes: number
  overtimeMultiplier: number
  freeCancellationMinutes: number
  bufferMinutes: number
}

export interface PricingQuoteResult {
  currency: string
  vehicleType: VehicleType
  requestedDurationMinutes: number
  billableDurationMinutes: number
  minDurationMinutes: number
  pricingStrategy: 'HOURLY' | 'DAILY' | 'OVERNIGHT'
  hourlyRatePaise: number
  dailyRatePaise: number | null
  overnightRatePaise: number | null
  baseAmountPaise: number
  additionalChargesPaise: number
  additionalChargesNote: string | null
  discountPaise: number
  totalAmountPaise: number
  paymentPolicy: PaymentPolicy
  selectedPaymentMode: PaymentMethodChoice
  amountPayableNowPaise: number
  amountPayableLaterPaise: number
  gracePeriodMinutes: number
  overtimeMultiplier: number
  freeCancellationMinutes: number
  bufferMinutes: number
}

export interface CheckoutChargeBreakdown {
  actualDurationMinutes: number
  bookedDurationMinutes: number
  gracePeriodAppliedMinutes: number
  overtimeMinutes: number
  overtimeAmountPaise: number
  baseAndAdditionalPaise: number
  finalAmountPaise: number
  currency: string
}

/**
 * Exact decimal string -> integer minor units (paise) conversion.
 * Avoids IEEE-754 floating-point rounding bugs (e.g., 19.99 * 100 = 1998.9999999999998).
 */
export function decimalToPaise(value: Prisma.Decimal | number | string | null | undefined): number {
  if (value === null || value === undefined) return 0
  const raw = typeof value === 'number' ? value.toFixed(2) : String(value).trim()
  const negative = raw.startsWith('-')
  const unsigned = negative ? raw.slice(1) : raw
  const [wholePart = '0', fracPart = ''] = unsigned.split('.')
  const whole = Number.parseInt(wholePart || '0', 10)
  const paddedFrac = `${fracPart}00`.slice(0, 2)
  const frac = Number.parseInt(paddedFrac, 10)
  const paise = whole * 100 + frac
  return negative ? -paise : paise
}

export function formatPaise(paise: number, currency = 'INR'): string {
  const symbol =
    currency === 'INR' ? '₹' : currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : `${currency} `
  const abs = Math.abs(paise)
  const major = Math.floor(abs / 100)
  const minor = abs % 100
  const sign = paise < 0 ? '-' : ''
  return `${sign}${symbol}${major}.${String(minor).padStart(2, '0')}`
}

export function resolvePaymentMode(
  policy: PaymentPolicy,
  requestedMode?: PaymentMethodChoice,
): PaymentMethodChoice {
  if (policy === PaymentPolicy.UPFRONT) {
    if (requestedMode && requestedMode !== PaymentMethodChoice.UPFRONT) {
      throw new AppError(
        400,
        'PAYMENT_POLICY_VIOLATION',
        'This parking facility requires UPFRONT payment.',
      )
    }
    return PaymentMethodChoice.UPFRONT
  }

  if (policy === PaymentPolicy.AFTER_PARKING) {
    if (requestedMode && requestedMode !== PaymentMethodChoice.AFTER_PARKING) {
      throw new AppError(
        400,
        'PAYMENT_POLICY_VIOLATION',
        'This parking facility uses AFTER_PARKING payment settlement.',
      )
    }
    return PaymentMethodChoice.AFTER_PARKING
  }

  // PaymentPolicy.BOTH allows customer choice; default to AFTER_PARKING if omitted
  return requestedMode ?? PaymentMethodChoice.AFTER_PARKING
}

function spansOvernightWindow(startTime: Date, endTime: Date, durationMinutes: number): boolean {
  if (durationMinutes < 360 || durationMinutes > 960) return false
  const startUtcHour = startTime.getUTCHours()
  const endUtcHour = endTime.getUTCHours()
  const crossesMidnight =
    startTime.getUTCDate() !== endTime.getUTCDate() ||
    startTime.getUTCMonth() !== endTime.getUTCMonth() ||
    startTime.getUTCFullYear() !== endTime.getUTCFullYear()
  return crossesMidnight && (startUtcHour >= 18 || endUtcHour <= 10)
}

export class BookingPricingService {
  selectPricingRule(
    rules: ParkingPricing[],
    vehicleType: VehicleType,
  ): ParkingPricing {
    const specific = rules.find((r) => r.vehicleType === vehicleType)
    if (specific) return specific

    const fallback = rules.find((r) => r.vehicleType === null)
    if (fallback) return fallback

    throw new AppError(
      400,
      'VALIDATION_ERROR',
      `No pricing rule is configured for vehicle type ${vehicleType} at this facility.`,
    )
  }

  calculateQuote(params: {
    pricingRules: ParkingPricing[]
    policy: PricingPolicyContext
    vehicleType: VehicleType
    startTime: Date
    endTime: Date
    requestedPaymentMode?: PaymentMethodChoice
  }): PricingQuoteResult {
    const requestedDurationMinutes = Math.ceil(
      (params.endTime.getTime() - params.startTime.getTime()) / 60_000,
    )
    if (requestedDurationMinutes <= 0) {
      throw new AppError(400, 'INVALID_BOOKING_WINDOW', 'End time must be after start time.')
    }

    const rule = this.selectPricingRule(params.pricingRules, params.vehicleType)
    const selectedPaymentMode = resolvePaymentMode(
      params.policy.paymentPolicy,
      params.requestedPaymentMode,
    )

    const currency = rule.currency || params.policy.currency || 'INR'
    const minDurationMinutes = Math.max(15, rule.minDurationMinutes)
    const billableDurationMinutes = Math.max(requestedDurationMinutes, minDurationMinutes)

    const hourlyRatePaise = decimalToPaise(rule.hourlyRate)
    const dailyRatePaise = rule.dailyRate !== null ? decimalToPaise(rule.dailyRate) : null
    const overnightRatePaise =
      rule.overnightRate !== null ? decimalToPaise(rule.overnightRate) : null
    const additionalChargesPaise =
      rule.additionalCharges !== null ? decimalToPaise(rule.additionalCharges) : 0

    // Hourly candidate: billed in ceiling 30-minute increments (minimum 1 hour when >= 60m)
    const billableHalfHours = Math.ceil(billableDurationMinutes / 30)
    const hourlyCandidatePaise = Math.round((hourlyRatePaise * billableHalfHours) / 2)

    let bestBasePaise = hourlyCandidatePaise
    let pricingStrategy: 'HOURLY' | 'DAILY' | 'OVERNIGHT' = 'HOURLY'

    // Daily candidate (full 24h blocks + remainder hourly capped at another day)
    if (dailyRatePaise !== null && billableDurationMinutes >= 360) {
      const fullDays = Math.floor(billableDurationMinutes / 1440)
      const remMinutes = billableDurationMinutes % 1440
      const remHalfHours = Math.ceil(remMinutes / 30)
      const remHourlyPaise = Math.round((hourlyRatePaise * remHalfHours) / 2)
      const remCappedPaise = remMinutes > 0 ? Math.min(remHourlyPaise, dailyRatePaise) : 0
      const dailyCandidatePaise = fullDays * dailyRatePaise + remCappedPaise

      if (dailyCandidatePaise > 0 && dailyCandidatePaise < bestBasePaise) {
        bestBasePaise = dailyCandidatePaise
        pricingStrategy = 'DAILY'
      }
    }

    // Overnight flat-rate candidate if window spans overnight and is more economical
    if (
      overnightRatePaise !== null &&
      spansOvernightWindow(params.startTime, params.endTime, billableDurationMinutes) &&
      overnightRatePaise < bestBasePaise
    ) {
      bestBasePaise = overnightRatePaise
      pricingStrategy = 'OVERNIGHT'
    }

    const discountPaise = 0
    const totalAmountPaise = Math.max(0, bestBasePaise + additionalChargesPaise - discountPaise)

    const amountPayableNowPaise =
      selectedPaymentMode === PaymentMethodChoice.UPFRONT ? totalAmountPaise : 0
    const amountPayableLaterPaise =
      selectedPaymentMode === PaymentMethodChoice.AFTER_PARKING ? totalAmountPaise : 0

    return {
      currency,
      vehicleType: params.vehicleType,
      requestedDurationMinutes,
      billableDurationMinutes,
      minDurationMinutes,
      pricingStrategy,
      hourlyRatePaise,
      dailyRatePaise,
      overnightRatePaise,
      baseAmountPaise: bestBasePaise,
      additionalChargesPaise,
      additionalChargesNote: rule.additionalChargesNote ?? null,
      discountPaise,
      totalAmountPaise,
      paymentPolicy: params.policy.paymentPolicy,
      selectedPaymentMode,
      amountPayableNowPaise,
      amountPayableLaterPaise,
      gracePeriodMinutes: params.policy.gracePeriodMinutes,
      overtimeMultiplier: params.policy.overtimeMultiplier,
      freeCancellationMinutes: params.policy.freeCancellationMinutes,
      bufferMinutes: params.policy.bufferMinutes,
    }
  }

  /**
   * Authoritative server-side check-out charge calculation using the booking's stored
   * immutable pricing snapshot so future listing edits never alter historical bookings.
   */
  calculateCheckoutCharges(params: {
    checkedInAt: Date
    checkedOutAt: Date
    scheduledEndTime: Date
    bookedDurationMinutes: number
    baseAmountPaise: number
    additionalChargesPaise: number
    discountPaise: number
    currency: string
    pricingSnapshot: {
      hourlyRatePaise: number
      gracePeriodMinutes: number
      overtimeMultiplier: number
    }
  }): CheckoutChargeBreakdown {
    const actualDurationMinutes = Math.max(
      1,
      Math.ceil((params.checkedOutAt.getTime() - params.checkedInAt.getTime()) / 60_000),
    )

    const gracePeriodMinutes = Math.max(0, params.pricingSnapshot.gracePeriodMinutes)
    // Overtime accrues when checkout exceeds scheduledEndTime + gracePeriod OR actualDuration exceeds bookedDuration + gracePeriod
    const pastScheduledEndMinutes = Math.ceil(
      (params.checkedOutAt.getTime() - params.scheduledEndTime.getTime()) / 60_000,
    )
    const pastDurationMinutes = actualDurationMinutes - params.bookedDurationMinutes
    const rawExcessMinutes = Math.max(0, pastScheduledEndMinutes, pastDurationMinutes)

    const gracePeriodAppliedMinutes = Math.min(rawExcessMinutes, gracePeriodMinutes)
    const overtimeMinutes = Math.max(0, rawExcessMinutes - gracePeriodMinutes)

    let overtimeAmountPaise = 0
    if (overtimeMinutes > 0) {
      // Bill overtime in ceiling 30-minute increments using integer basis points for multiplier
      const overtimeHalfHours = Math.ceil(overtimeMinutes / 30)
      const multiplierBps = Math.round(params.pricingSnapshot.overtimeMultiplier * 100)
      overtimeAmountPaise = Math.round(
        (params.pricingSnapshot.hourlyRatePaise * overtimeHalfHours * multiplierBps) / 200,
      )
    }

    const baseAndAdditionalPaise = Math.max(
      0,
      params.baseAmountPaise + params.additionalChargesPaise - params.discountPaise,
    )
    const finalAmountPaise = baseAndAdditionalPaise + overtimeAmountPaise

    return {
      actualDurationMinutes,
      bookedDurationMinutes: params.bookedDurationMinutes,
      gracePeriodAppliedMinutes,
      overtimeMinutes,
      overtimeAmountPaise,
      baseAndAdditionalPaise,
      finalAmountPaise,
      currency: params.currency,
    }
  }
}
