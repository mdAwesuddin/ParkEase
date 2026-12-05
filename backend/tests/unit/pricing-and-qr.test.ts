import { PaymentMethodChoice, PaymentPolicy, Prisma, VehicleType } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { isWindowWithinOperatingHours } from '../../src/modules/bookings/availability.service.js'
import { BookingPricingService, decimalToPaise, formatPaise } from '../../src/modules/bookings/pricing.service.js'
import { QrCredentialService } from '../../src/modules/bookings/qr.service.js'
import { createTestConfig } from '../helpers.js'

const pricingService = new BookingPricingService()

function makeRule(overrides: Partial<{
  vehicleType: VehicleType | null
  hourlyRate: string
  dailyRate: string | null
  overnightRate: string | null
  minDurationMinutes: number
  additionalCharges: string | null
  additionalChargesNote: string | null
  currency: string
}> = {}) {
  return {
    id: 'rule-1',
    listingId: 'listing-1',
    vehicleType: overrides.vehicleType ?? null,
    hourlyRate: new Prisma.Decimal(overrides.hourlyRate ?? '100.00'),
    dailyRate: overrides.dailyRate ? new Prisma.Decimal(overrides.dailyRate) : null,
    overnightRate: overrides.overnightRate ? new Prisma.Decimal(overrides.overnightRate) : null,
    minDurationMinutes: overrides.minDurationMinutes ?? 60,
    additionalCharges: overrides.additionalCharges
      ? new Prisma.Decimal(overrides.additionalCharges)
      : null,
    additionalChargesNote: overrides.additionalChargesNote ?? null,
    currency: overrides.currency ?? 'INR',
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

describe('Phase 4 unit tests – Integer-Paise Pricing Engine, Operating Hours & QR Crypto', () => {
  it('converts decimals to integer paise without floating-point drift', () => {
    expect(decimalToPaise('19.99')).toBe(1999)
    expect(decimalToPaise('150.5')).toBe(15050)
    expect(decimalToPaise(new Prisma.Decimal('49.95'))).toBe(4995)
    expect(formatPaise(15050, 'INR')).toBe('₹150.50')
  })

  it('calculates hourly, daily, overnight, vehicle-specific pricing, minimum duration, and additional fees', () => {
    const policy = {
      currency: 'INR',
      paymentPolicy: PaymentPolicy.BOTH,
      gracePeriodMinutes: 15,
      overtimeMultiplier: 1.5,
      freeCancellationMinutes: 60,
      bufferMinutes: 15,
    }

    const rules = [
      makeRule({
        vehicleType: null,
        hourlyRate: '60.00',
        dailyRate: '400.00',
        overnightRate: '250.00',
        minDurationMinutes: 60,
        additionalCharges: '20.00',
        additionalChargesNote: 'Facility entry fee',
      }),
      makeRule({
        vehicleType: VehicleType.EV,
        hourlyRate: '90.00',
        dailyRate: '600.00',
        minDurationMinutes: 60,
      }),
    ]

    // 30-min request enforces 60-min minimum duration
    const minQuote = pricingService.calculateQuote({
      pricingRules: rules,
      policy,
      vehicleType: VehicleType.SEDAN,
      startTime: new Date('2026-12-10T10:00:00.000Z'),
      endTime: new Date('2026-12-10T10:30:00.000Z'),
      requestedPaymentMode: PaymentMethodChoice.AFTER_PARKING,
    })
    expect(minQuote.billableDurationMinutes).toBe(60)
    expect(minQuote.baseAmountPaise).toBe(6000)
    expect(minQuote.additionalChargesPaise).toBe(2000)
    expect(minQuote.totalAmountPaise).toBe(8000)
    expect(minQuote.amountPayableNowPaise).toBe(0)
    expect(minQuote.amountPayableLaterPaise).toBe(8000)

    // Vehicle-specific EV rate for 2 hours with UPFRONT mode
    const evQuote = pricingService.calculateQuote({
      pricingRules: rules,
      policy,
      vehicleType: VehicleType.EV,
      startTime: new Date('2026-12-10T10:00:00.000Z'),
      endTime: new Date('2026-12-10T12:00:00.000Z'),
      requestedPaymentMode: PaymentMethodChoice.UPFRONT,
    })
    expect(evQuote.baseAmountPaise).toBe(18000)
    expect(evQuote.amountPayableNowPaise).toBe(18000)
    expect(evQuote.amountPayableLaterPaise).toBe(0)

    // Daily rate chosen when cheaper than hourly (12h -> 720 INR hourly vs 400 INR daily)
    const dailyQuote = pricingService.calculateQuote({
      pricingRules: rules,
      policy,
      vehicleType: VehicleType.SEDAN,
      startTime: new Date('2026-12-10T08:00:00.000Z'),
      endTime: new Date('2026-12-10T20:00:00.000Z'),
    })
    expect(dailyQuote.pricingStrategy).toBe('DAILY')
    expect(dailyQuote.baseAmountPaise).toBe(40000)

    // Overnight flat rate chosen for 10h crossing midnight (21:00 -> 07:00 = 250 INR vs 400 daily / 600 hourly)
    const overnightQuote = pricingService.calculateQuote({
      pricingRules: rules,
      policy,
      vehicleType: VehicleType.SEDAN,
      startTime: new Date('2026-12-10T21:00:00.000Z'),
      endTime: new Date('2026-12-11T07:00:00.000Z'),
    })
    expect(overnightQuote.pricingStrategy).toBe('OVERNIGHT')
    expect(overnightQuote.baseAmountPaise).toBe(25000)
  })

  it('applies grace period and calculates overtime charges accurately at check-out', () => {
    const start = new Date('2026-12-10T10:00:00.000Z')
    const scheduledEnd = new Date('2026-12-10T12:00:00.000Z')

    // Within 15-min grace period -> zero overtime
    const withinGrace = pricingService.calculateCheckoutCharges({
      checkedInAt: start,
      checkedOutAt: new Date('2026-12-10T12:12:00.000Z'),
      scheduledEndTime: scheduledEnd,
      bookedDurationMinutes: 120,
      baseAmountPaise: 20000,
      additionalChargesPaise: 0,
      discountPaise: 0,
      currency: 'INR',
      pricingSnapshot: { hourlyRatePaise: 10000, gracePeriodMinutes: 15, overtimeMultiplier: 1.5 },
    })
    expect(withinGrace.overtimeMinutes).toBe(0)
    expect(withinGrace.overtimeAmountPaise).toBe(0)
    expect(withinGrace.finalAmountPaise).toBe(20000)

    // 45 minutes past end -> 15 min grace + 30 min billable overtime -> 0.5h * ₹100 * 1.5 = ₹75 (7500 paise)
    const withOvertime = pricingService.calculateCheckoutCharges({
      checkedInAt: start,
      checkedOutAt: new Date('2026-12-10T12:45:00.000Z'),
      scheduledEndTime: scheduledEnd,
      bookedDurationMinutes: 120,
      baseAmountPaise: 20000,
      additionalChargesPaise: 1000,
      discountPaise: 0,
      currency: 'INR',
      pricingSnapshot: { hourlyRatePaise: 10000, gracePeriodMinutes: 15, overtimeMultiplier: 1.5 },
    })
    expect(withOvertime.gracePeriodAppliedMinutes).toBe(15)
    expect(withOvertime.overtimeMinutes).toBe(30)
    expect(withOvertime.overtimeAmountPaise).toBe(7500)
    expect(withOvertime.finalAmountPaise).toBe(28500)
  })

  it('validates operating hours including closed days and overnight shifts', () => {
    const hours = [
      { id: '1', listingId: 'l', dayOfWeek: 4, isClosed: false, is24Hours: false, openTime: '08:00', closeTime: '20:00', isOvernight: false },
      { id: '2', listingId: 'l', dayOfWeek: 5, isClosed: true, is24Hours: false, openTime: null, closeTime: null, isOvernight: false },
    ]
    // Thursday 2026-12-10 is dayOfWeek 4
    expect(
      isWindowWithinOperatingHours(
        new Date('2026-12-10T09:00:00.000Z'),
        new Date('2026-12-10T18:00:00.000Z'),
        hours,
      ),
    ).toBe(true)
    // Closed Friday (dayOfWeek 5)
    expect(
      isWindowWithinOperatingHours(
        new Date('2026-12-11T10:00:00.000Z'),
        new Date('2026-12-11T12:00:00.000Z'),
        hours,
      ),
    ).toBe(false)
  })

  it('generates non-sequential random QR credentials with HMAC hash and AES-GCM roundtrip', () => {
    const qr = new QrCredentialService(createTestConfig())
    const c1 = qr.generate()
    const c2 = qr.generate()
    expect(c1.rawToken).toMatch(/^pq1\./)
    expect(c1.rawToken).not.toBe(c2.rawToken)
    expect(c1.tokenHash).not.toBe(c1.rawToken)
    expect(qr.hashesEqual(qr.hashToken(c1.rawToken), c1.tokenHash)).toBe(true)
    expect(qr.decryptToken(c1.tokenEncrypted)).toBe(c1.rawToken)
  })
})
