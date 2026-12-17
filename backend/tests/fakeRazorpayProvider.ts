import {
  PaymentMethodChoice,
  PaymentProviderType,
  PaymentStatus,
} from '@prisma/client'
import {
  computeRazorpayCheckoutSignature,
  computeRazorpaySubscriptionSignature,
  computeRazorpayWebhookSignature,
  timingSafeHexCompare,
  type CreateGatewayOrderInput,
  type CreateGatewayRefundInput,
  type CreateGatewaySubscriptionInput,
  type CreateGatewaySubscriptionPlanInput,
  type CreateLinkedAccountInput,
  type CreateTransferInput,
  type GatewayLinkedAccountResult,
  type GatewayOrderResult,
  type GatewayPaymentResult,
  type GatewayRefundResult,
  type GatewaySubscriptionPlanResult,
  type GatewaySubscriptionResult,
  type GatewayTransferResult,
  type GatewayTransferReversalResult,
  type PaymentGatewayProvider,
  type PaymentIntentInitResult,
} from '../src/modules/bookings/payment.provider.js'
import { AppError } from '../src/utils/AppError.js'

/**
 * Deterministic in-memory Razorpay provider test double for automated unit/integration tests.
 * Uses the exact real HMAC-SHA256 Checkout & Webhook algorithms and allows testing every
 * provider state, timeout, mismatch, refund, and Route transfer/reversal scenario.
 */
export class FakeRazorpayProvider implements PaymentGatewayProvider {
  public enabled: boolean
  public mode: 'test' | 'live' = 'test'
  public keyId = 'rzp_test_parqorbit_001'
  public keySecret = 'test_razorpay_key_secret_0001'
  public webhookSecret = 'test_razorpay_webhook_secret_0002'
  public routeEnabled: boolean
  public autoCapture: boolean
  public failNextOrderWithTimeout = false
  public failNextTransfer = false
  public failNextTransferReversal = false
  public failNextFetchPayment = false

  public orders = new Map<string, GatewayOrderResult>()
  public payments = new Map<string, GatewayPaymentResult>()
  public refunds = new Map<string, GatewayRefundResult>()
  public linkedAccounts = new Map<string, GatewayLinkedAccountResult>()
  public transfers = new Map<string, GatewayTransferResult>()
  public subscriptionPlans = new Map<string, GatewaySubscriptionPlanResult>()
  public subscriptions = new Map<string, GatewaySubscriptionResult>()

  private seq = 1

  constructor(options: { enabled?: boolean; routeEnabled?: boolean; autoCapture?: boolean } = {}) {
    this.enabled = options.enabled ?? true
    this.routeEnabled = options.routeEnabled ?? false
    this.autoCapture = options.autoCapture ?? true
  }

  isEnabled(): boolean {
    return this.enabled
  }

  getMode(): 'test' | 'live' {
    return this.mode
  }

  getPublicKeyId(): string | null {
    return this.enabled ? this.keyId : null
  }

  isRouteEnabled(): boolean {
    return this.enabled && this.routeEnabled
  }

  isAutoCapture(): boolean {
    return this.autoCapture
  }

  signCheckout(orderId: string, paymentId: string): string {
    return computeRazorpayCheckoutSignature(orderId, paymentId, this.keySecret)
  }

  signWebhook(rawBody: Buffer | string): string {
    return computeRazorpayWebhookSignature(rawBody, this.webhookSecret)
  }

  signSubscriptionCheckout(paymentId: string, subscriptionId: string): string {
    return computeRazorpaySubscriptionSignature(paymentId, subscriptionId, this.keySecret)
  }

  seedPayment(payment: GatewayPaymentResult): GatewayPaymentResult {
    this.payments.set(payment.id, payment)
    return payment
  }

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
        metadata: { mode: 'AFTER_PARKING' },
      }
    }
    return {
      provider: this.enabled
        ? PaymentProviderType.RAZORPAY
        : PaymentProviderType.DEFERRED_PHASE_5_GATEWAY,
      externalReference: null,
      paymentStatus: PaymentStatus.PENDING,
      metadata: { mode: 'UPFRONT', razorpayEnabled: this.enabled },
    }
  }

  async createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    if (!this.enabled) {
      throw new AppError(503, 'PAYMENTS_DISABLED', 'Payments disabled.')
    }
    if (this.failNextOrderWithTimeout) {
      this.failNextOrderWithTimeout = false
      throw new AppError(504, 'PAYMENT_ORDER_FAILED', 'Payment gateway request timed out.')
    }
    const id = `order_Test${String(this.seq++).padStart(6, '0')}`
    const order: GatewayOrderResult = {
      id,
      amount: input.amountPaise,
      amountPaid: 0,
      amountDue: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt,
      status: 'created',
      createdAt: Math.floor(Date.now() / 1000),
    }
    this.orders.set(id, order)
    return order
  }

  async fetchOrder(orderId: string): Promise<GatewayOrderResult> {
    const order = this.orders.get(orderId)
    if (!order) throw new AppError(404, 'PAYMENT_ORDER_FAILED', 'Order not found at gateway.')
    return order
  }

  async fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]> {
    return [...this.payments.values()].filter((p) => p.orderId === orderId)
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    if (this.failNextFetchPayment) {
      this.failNextFetchPayment = false
      throw new Error('Temporary Razorpay API network failure')
    }
    const payment = this.payments.get(paymentId)
    if (!payment) {
      throw new AppError(404, 'PAYMENT_VERIFICATION_FAILED', `Gateway payment ${paymentId} not found.`)
    }
    return payment
  }

  async capturePayment(
    paymentId: string,
    amountPaise: number,
    currency: string,
  ): Promise<GatewayPaymentResult> {
    const payment = await this.fetchPayment(paymentId)
    const updated: GatewayPaymentResult = {
      ...payment,
      amount: amountPaise,
      currency,
      status: 'captured',
      captured: true,
    }
    this.payments.set(paymentId, updated)
    return updated
  }

  verifyCheckoutSignature(input: { orderId: string; paymentId: string; signature: string }): boolean {
    const expected = computeRazorpayCheckoutSignature(input.orderId, input.paymentId, this.keySecret)
    return timingSafeHexCompare(expected, input.signature)
  }

  verifyWebhookSignature(input: { rawBody: Buffer | string; signature: string }): boolean {
    const expected = computeRazorpayWebhookSignature(input.rawBody, this.webhookSecret)
    return timingSafeHexCompare(expected, input.signature)
  }

  async createRefund(input: CreateGatewayRefundInput): Promise<GatewayRefundResult> {
    const id = `rfnd_Test${String(this.seq++).padStart(6, '0')}`
    const refund: GatewayRefundResult = {
      id,
      paymentId: input.paymentId,
      amount: input.amountPaise,
      currency: 'INR',
      status: 'pending',
      speedRequested: input.speed ?? 'normal',
      speedProcessed: null,
      createdAt: Math.floor(Date.now() / 1000),
    }
    this.refunds.set(id, refund)
    return refund
  }

  async fetchRefund(_paymentId: string, refundId: string): Promise<GatewayRefundResult> {
    const refund = this.refunds.get(refundId)
    if (!refund) throw new AppError(404, 'REFUND_FAILED', 'Refund not found at gateway.')
    return refund
  }

  async createLinkedAccount(input: CreateLinkedAccountInput): Promise<GatewayLinkedAccountResult> {
    if (!this.isRouteEnabled()) {
      throw new AppError(503, 'ROUTE_NOT_ENABLED', 'Route disabled.')
    }
    const id = `acc_Test${String(this.seq++).padStart(6, '0')}`
    const acc: GatewayLinkedAccountResult = {
      id,
      status: 'under_review',
      email: input.email,
      legalBusinessName: input.legalBusinessName,
    }
    this.linkedAccounts.set(id, acc)
    return acc
  }

  async fetchLinkedAccount(accountId: string): Promise<GatewayLinkedAccountResult> {
    if (!this.isRouteEnabled()) {
      throw new AppError(503, 'ROUTE_NOT_ENABLED', 'Route disabled.')
    }
    const acc = this.linkedAccounts.get(accountId)
    if (!acc) throw new AppError(404, 'NOT_FOUND', 'Linked account not found.')
    return acc
  }

  async createTransfer(paymentId: string, input: CreateTransferInput): Promise<GatewayTransferResult> {
    if (!this.isRouteEnabled()) {
      throw new AppError(503, 'ROUTE_NOT_ENABLED', 'Route disabled.')
    }
    if (this.failNextTransfer) {
      this.failNextTransfer = false
      throw new Error('Insufficient merchant balance for Route transfer')
    }
    const id = `trf_Test${String(this.seq++).padStart(6, '0')}`
    const trf: GatewayTransferResult = {
      id,
      source: paymentId,
      recipient: input.linkedAccountId,
      amount: input.amountPaise,
      currency: input.currency,
      status: 'created',
      settlementStatus: input.onHold ? 'on_hold' : 'pending',
      settlementId: null,
      onHold: input.onHold,
      onHoldUntil: input.onHoldUntilEpochSeconds ?? null,
    }
    this.transfers.set(id, trf)
    return trf
  }

  async fetchTransfer(transferId: string): Promise<GatewayTransferResult> {
    const trf = this.transfers.get(transferId)
    if (!trf) throw new AppError(404, 'TRANSFER_FAILED', 'Transfer not found.')
    return trf
  }

  async reverseTransfer(
    transferId: string,
    input: { amountPaise: number; notes: Record<string, string> },
  ): Promise<GatewayTransferReversalResult> {
    if (!this.isRouteEnabled()) {
      throw new AppError(503, 'ROUTE_NOT_ENABLED', 'Route disabled.')
    }
    if (this.failNextTransferReversal) {
      this.failNextTransferReversal = false
      throw new Error('Linked account balance insufficient for reversal')
    }
    return {
      id: `trfr_Test${String(this.seq++).padStart(6, '0')}`,
      transferId,
      amount: input.amountPaise,
      currency: 'INR',
    }
  }

  async createSubscriptionPlan(
    input: CreateGatewaySubscriptionPlanInput,
  ): Promise<GatewaySubscriptionPlanResult> {
    if (!this.enabled) {
      throw new AppError(503, 'PAYMENTS_DISABLED', 'Payments disabled.')
    }
    const id = `plan_Test${String(this.seq++).padStart(6, '0')}`
    const plan: GatewaySubscriptionPlanResult = {
      id,
      period: input.period,
      interval: input.interval,
      amount: input.amountPaise,
      currency: input.currency,
    }
    this.subscriptionPlans.set(id, plan)
    return plan
  }

  async createSubscription(
    input: CreateGatewaySubscriptionInput,
  ): Promise<GatewaySubscriptionResult> {
    if (!this.enabled) {
      throw new AppError(503, 'PAYMENTS_DISABLED', 'Payments disabled.')
    }
    const id = `sub_Test${String(this.seq++).padStart(6, '0')}`
    const nowSec = Math.floor(Date.now() / 1000)
    const sub: GatewaySubscriptionResult = {
      id,
      planId: input.planId,
      status: 'created',
      shortUrl: `https://rzp.io/i/${id}`,
      currentStart: nowSec,
      currentEnd: nowSec + 30 * 24 * 60 * 60,
      chargeAt: input.startAtEpochSeconds ?? nowSec,
      paidCount: 0,
      remainingCount: input.totalCount,
    }
    this.subscriptions.set(id, sub)
    return sub
  }

  async fetchSubscription(subscriptionId: string): Promise<GatewaySubscriptionResult> {
    const sub = this.subscriptions.get(subscriptionId)
    if (!sub) {
      throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found at gateway.')
    }
    return sub
  }

  async cancelSubscription(
    subscriptionId: string,
    _cancelAtCycleEnd: boolean,
  ): Promise<GatewaySubscriptionResult> {
    const sub = await this.fetchSubscription(subscriptionId)
    const updated: GatewaySubscriptionResult = { ...sub, status: 'cancelled' }
    this.subscriptions.set(subscriptionId, updated)
    return updated
  }

  verifySubscriptionCheckoutSignature(input: {
    subscriptionId: string
    paymentId: string
    signature: string
  }): boolean {
    const expected = computeRazorpaySubscriptionSignature(
      input.paymentId,
      input.subscriptionId,
      this.keySecret,
    )
    return timingSafeHexCompare(expected, input.signature)
  }

  verifySubscriptionWebhookSignature(input: {
    rawBody: Buffer | string
    signature: string
  }): boolean {
    return this.verifyWebhookSignature(input)
  }
}
