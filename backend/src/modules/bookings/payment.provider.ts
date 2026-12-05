import {
  PaymentMethodChoice,
  PaymentProviderType,
  PaymentStatus,
} from '@prisma/client'

export interface PaymentIntentInitResult {
  provider: PaymentProviderType
  externalReference: string | null
  paymentStatus: PaymentStatus
  metadata: Record<string, unknown>
}

/**
 * Replaceable payment provider abstraction prepared for Phase 5 Razorpay integration.
 * Phase 4 NEVER simulates successful payments or marks bookings PAID without verified provider confirmation.
 */
export interface PaymentGatewayProvider {
  initiateBookingPayment(input: {
    bookingReference: string
    amountPaise: number
    currency: string
    paymentMode: PaymentMethodChoice
  }): Promise<PaymentIntentInitResult>
}

export class DeferredPhase5PaymentProvider implements PaymentGatewayProvider {
  async initiateBookingPayment(input: {
    bookingReference: string
    amountPaise: number
    currency: string
    paymentMode: PaymentMethodChoice
  }): Promise<PaymentIntentInitResult> {
    if (input.paymentMode === PaymentMethodChoice.AFTER_PARKING) {
      return {
        provider: PaymentProviderType.PAY_AT_LOCATION,
        externalReference: null,
        paymentStatus: PaymentStatus.PAYMENT_DUE,
        metadata: {
          mode: 'AFTER_PARKING',
          note: 'Final settlement calculated at check-out and recorded as payment obligation.',
        },
      }
    }

    // UPFRONT mode: creates a pending payment intent while holding capacity.
    // Booking remains PENDING_PAYMENT until a real payment gateway confirms payment in Phase 5.
    return {
      provider: PaymentProviderType.DEFERRED_PHASE_5_GATEWAY,
      externalReference: null,
      paymentStatus: PaymentStatus.PENDING,
      metadata: {
        mode: 'UPFRONT',
        gatewayIntegrationStatus: 'DEFERRED_TO_PHASE_5',
        note: 'Awaiting verified payment provider confirmation; payment is NOT simulated in Phase 4.',
      },
    }
  }
}
