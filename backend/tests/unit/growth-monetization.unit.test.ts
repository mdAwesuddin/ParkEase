import { DiscountType } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import {
  computeRazorpaySubscriptionSignature,
} from '../../src/modules/bookings/payment.provider.js'
import { computeCouponDiscountPaise } from '../../src/modules/growth/coupon.service.js'
import { buildCsvDocument } from '../../src/modules/growth/growthAnalytics.service.js'
import { resolveTierForPoints } from '../../src/modules/growth/loyalty.service.js'
import { FakeRazorpayProvider } from '../fakeRazorpayProvider.js'

describe('Phase 8 Growth & Monetization — Unit Tests', () => {
  describe('computeCouponDiscountPaise', () => {
    it('calculates percentage discounts in basis points with integer paise flooring', () => {
      // 15% (1500 bps) of ₹333.33 (33333 paise) = 4999.95 -> 4999 paise
      expect(
        computeCouponDiscountPaise({
          discountType: DiscountType.PERCENTAGE,
          discountValue: 1500,
          bookingAmountPaise: 33333,
          maxDiscountPaise: null,
        }),
      ).toBe(4999)
    })

    it('enforces maxDiscountPaise cap and never exceeds booking subtotal', () => {
      expect(
        computeCouponDiscountPaise({
          discountType: DiscountType.PERCENTAGE,
          discountValue: 5000,
          bookingAmountPaise: 50000,
          maxDiscountPaise: 10000,
        }),
      ).toBe(10000)

      expect(
        computeCouponDiscountPaise({
          discountType: DiscountType.FIXED,
          discountValue: 25000,
          bookingAmountPaise: 12000,
          maxDiscountPaise: null,
        }),
      ).toBe(12000)
    })
  })

  describe('resolveTierForPoints', () => {
    const tiers = [
      { name: 'Silver', minLifetimePoints: 500, bonusMultiplierBps: 11000, perks: ['1.1x earn'] },
      { name: 'Gold', minLifetimePoints: 2000, bonusMultiplierBps: 12500, perks: ['1.25x earn'] },
      { name: 'Platinum', minLifetimePoints: 5000, bonusMultiplierBps: 15000, perks: ['1.5x earn'] },
    ]

    it('returns default Member tier below lowest configured threshold and highest matched tier above', () => {
      expect(resolveTierForPoints(0, tiers).name).toBe('Member')
      expect(resolveTierForPoints(499, tiers).name).toBe('Member')
      expect(resolveTierForPoints(500, tiers).name).toBe('Silver')
      expect(resolveTierForPoints(2500, tiers).name).toBe('Gold')
      expect(resolveTierForPoints(8000, tiers).name).toBe('Platinum')
    })
  })

  describe('Razorpay Subscription Signature Verification', () => {
    it('verifies authentic HMAC-SHA256 subscription checkout signatures and rejects tampered signatures', () => {
      const provider = new FakeRazorpayProvider()
      const sig = computeRazorpaySubscriptionSignature(
        'pay_SubTest123',
        'sub_Test000001',
        provider.keySecret,
      )
      expect(
        provider.verifySubscriptionCheckoutSignature({
          paymentId: 'pay_SubTest123',
          subscriptionId: 'sub_Test000001',
          signature: sig,
        }),
      ).toBe(true)

      expect(
        provider.verifySubscriptionCheckoutSignature({
          paymentId: 'pay_SubTest123',
          subscriptionId: 'sub_Test000001',
          signature: '0'.repeat(64),
        }),
      ).toBe(false)
    })
  })

  describe('buildCsvDocument formula injection safety', () => {
    it('neutralizes spreadsheet formula prefixes (=, +, -, @)', () => {
      const csv = buildCsvDocument(
        ['Metric', 'Value'],
        [
          ['=SUM(A1:A2)', '+123'],
          ['-evil', '@cmd'],
          ['Safe, "quoted"', 42],
        ],
      )
      const lines = csv.split('\n')
      expect(lines[1]).toBe("'=SUM(A1:A2),'+123")
      expect(lines[2]).toBe("'-evil,'@cmd")
      expect(lines[3]).toBe('"Safe, ""quoted""",42')
    })
  })
})
