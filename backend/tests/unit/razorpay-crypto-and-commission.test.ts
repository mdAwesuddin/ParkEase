import { CommissionBasis, CommissionType } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env.js'
import {
  RazorpayPaymentGatewayProvider,
  computeRazorpayCheckoutSignature,
  computeRazorpayWebhookSignature,
} from '../../src/modules/bookings/payment.provider.js'
import { calculateCommissionPaise } from '../../src/modules/payments/payment.validators.js'

const BASE_ENV: Record<string, string> = {
  DATABASE_URL: 'postgresql://parkease:parkease_dev_password@localhost:5432/parkease_test',
  JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-characters-long-0001',
  JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-characters-long-0002',
  OTP_HASH_SECRET: 'test-otp-hmac-secret-minimum-32-characters-long-0003',
}

describe('Phase 5 Unit — Razorpay Env Validation, HMAC Signatures & Commission Rules', () => {
  it('allows safe startup in payments-disabled mode and validates test/live key prefixes when enabled', () => {
    const disabled = loadEnv({ ...BASE_ENV, PAYMENTS_ENABLED: 'false' })
    expect(disabled.PAYMENTS_ENABLED).toBe(false)
    expect(disabled.RAZORPAY_ROUTE_ENABLED).toBe(false)

    // Route cannot be enabled when payments are disabled
    expect(() =>
      loadEnv({ ...BASE_ENV, PAYMENTS_ENABLED: 'false', RAZORPAY_ROUTE_ENABLED: 'true' }),
    ).toThrow(/RAZORPAY_ROUTE_ENABLED/)

    // Missing secrets when PAYMENTS_ENABLED=true fails fast
    expect(() =>
      loadEnv({ ...BASE_ENV, PAYMENTS_ENABLED: 'true', RAZORPAY_MODE: 'test' }),
    ).toThrow(/RAZORPAY_KEY_ID/)

    // Live key in test mode rejected
    expect(() =>
      loadEnv({
        ...BASE_ENV,
        PAYMENTS_ENABLED: 'true',
        RAZORPAY_MODE: 'test',
        RAZORPAY_KEY_ID: 'rzp_live_1234567890ab',
        RAZORPAY_KEY_SECRET: 'test_secret_1234567890',
        RAZORPAY_WEBHOOK_SECRET: 'whsec_secret_1234567890',
      }),
    ).toThrow(/rzp_test_/)

    // Test key in live mode rejected
    expect(() =>
      loadEnv({
        ...BASE_ENV,
        PAYMENTS_ENABLED: 'true',
        RAZORPAY_MODE: 'live',
        RAZORPAY_KEY_ID: 'rzp_test_1234567890ab',
        RAZORPAY_KEY_SECRET: 'live_secret_1234567890',
        RAZORPAY_WEBHOOK_SECRET: 'whsec_secret_1234567890',
      }),
    ).toThrow(/rzp_live_/)

    // Valid test configuration passes
    const validTest = loadEnv({
      ...BASE_ENV,
      PAYMENTS_ENABLED: 'true',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_1234567890ab',
      RAZORPAY_KEY_SECRET: 'test_secret_1234567890',
      RAZORPAY_WEBHOOK_SECRET: 'whsec_secret_1234567890',
    })
    expect(validTest.PAYMENTS_ENABLED).toBe(true)
    expect(validTest.RAZORPAY_MODE).toBe('test')
  })

  it('verifies Razorpay Checkout and raw-body Webhook signatures using separate secrets', () => {
    const config = loadEnv({
      ...BASE_ENV,
      PAYMENTS_ENABLED: 'true',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_000000000001',
      RAZORPAY_KEY_SECRET: 'checkout_key_secret_99999',
      RAZORPAY_WEBHOOK_SECRET: 'webhook_dedicated_secret_88888',
    })
    const provider = new RazorpayPaymentGatewayProvider(config)

    const orderId = 'order_PqTest000001'
    const paymentId = 'pay_PqTest000001'
    const validCheckoutSig = computeRazorpayCheckoutSignature(
      orderId,
      paymentId,
      config.RAZORPAY_KEY_SECRET,
    )
    const wrongSecretCheckoutSig = computeRazorpayCheckoutSignature(
      orderId,
      paymentId,
      config.RAZORPAY_WEBHOOK_SECRET,
    )

    expect(
      provider.verifyCheckoutSignature({ orderId, paymentId, signature: validCheckoutSig }),
    ).toBe(true)
    expect(
      provider.verifyCheckoutSignature({ orderId, paymentId, signature: wrongSecretCheckoutSig }),
    ).toBe(false)
    expect(
      provider.verifyCheckoutSignature({
        orderId,
        paymentId: 'pay_Tampered9999',
        signature: validCheckoutSig,
      }),
    ).toBe(false)

    // Raw-body webhook signature verification (exact bytes)
    const rawBody = Buffer.from(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: paymentId } } } }),
      'utf8',
    )
    const validWebhookSig = computeRazorpayWebhookSignature(
      rawBody,
      config.RAZORPAY_WEBHOOK_SECRET,
    )
    const tamperedBody = Buffer.from(`${rawBody.toString('utf8')} `, 'utf8')

    expect(provider.verifyWebhookSignature({ rawBody, signature: validWebhookSig })).toBe(true)
    expect(provider.verifyWebhookSignature({ rawBody: tamperedBody, signature: validWebhookSig })).toBe(
      false,
    )
    // Checkout secret must never validate webhook payloads
    const checkoutSecretWebhookSig = computeRazorpayWebhookSignature(
      rawBody,
      config.RAZORPAY_KEY_SECRET,
    )
    expect(provider.verifyWebhookSignature({ rawBody, signature: checkoutSecretWebhookSig })).toBe(
      false,
    )
  })

  it('never invents a default commercial commission rate and accurately calculates percentage and fixed rules', () => {
    const unset = calculateCommissionPaise({
      grossAmountPaise: 20000,
      baseAmountPaise: 16000,
      rule: null,
    })
    expect(unset.commissionAmountPaise).toBe(0)
    expect(unset.commissionLabel).toContain('Not configured')

    const pctGross = calculateCommissionPaise({
      grossAmountPaise: 20000,
      baseAmountPaise: 16000,
      rule: {
        id: 'cfg-1',
        name: 'Standard Platform Fee',
        commissionType: CommissionType.PERCENTAGE,
        commissionBasis: CommissionBasis.GROSS_BOOKING,
        percentageBps: 750, // 7.50%
        fixedAmountPaise: null,
      },
    })
    expect(pctGross.commissionAmountPaise).toBe(1500)

    const pctBase = calculateCommissionPaise({
      grossAmountPaise: 20000,
      baseAmountPaise: 16000,
      rule: {
        id: 'cfg-2',
        name: 'Base-Only Fee',
        commissionType: CommissionType.PERCENTAGE,
        commissionBasis: CommissionBasis.BASE_AMOUNT,
        percentageBps: 1000, // 10.00% of 16000 = 1600
        fixedAmountPaise: null,
      },
    })
    expect(pctBase.commissionAmountPaise).toBe(1600)

    const fixedClamped = calculateCommissionPaise({
      grossAmountPaise: 1000,
      baseAmountPaise: 1000,
      rule: {
        id: 'cfg-3',
        name: 'Flat Fee',
        commissionType: CommissionType.FIXED,
        commissionBasis: CommissionBasis.GROSS_BOOKING,
        percentageBps: null,
        fixedAmountPaise: 2500,
      },
    })
    expect(fixedClamped.commissionAmountPaise).toBe(1000)
  })
})
