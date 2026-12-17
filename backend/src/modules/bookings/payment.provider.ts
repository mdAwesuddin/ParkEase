import crypto from 'node:crypto'
import {
  PaymentMethodChoice,
  PaymentProviderType,
  PaymentStatus,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'

export interface PaymentIntentInitResult {
  provider: PaymentProviderType
  externalReference: string | null
  paymentStatus: PaymentStatus
  metadata: Record<string, unknown>
}

export interface CreateGatewayOrderInput {
  amountPaise: number
  currency: string
  receipt: string
  notes: Record<string, string>
}

export interface GatewayOrderResult {
  id: string
  amount: number
  amountPaid: number
  amountDue: number
  currency: string
  receipt: string
  status: string
  createdAt: number
}

export interface GatewayPaymentResult {
  id: string
  orderId: string | null
  amount: number
  currency: string
  status: string
  captured: boolean
  method: string | null
  methodDetail: string | null
  feePaise: number | null
  taxPaise: number | null
  errorCode: string | null
  errorDescription: string | null
  createdAt: number
}

export interface CreateGatewayRefundInput {
  paymentId: string
  amountPaise: number
  idempotencyKey: string
  speed?: 'normal' | 'optimum'
  notes: Record<string, string>
}

export interface GatewayRefundResult {
  id: string
  paymentId: string
  amount: number
  currency: string
  status: string
  speedRequested: string | null
  speedProcessed: string | null
  createdAt: number
}

export interface CreateLinkedAccountInput {
  email: string
  legalBusinessName: string
  businessType: string
  referenceId: string
}

export interface GatewayLinkedAccountResult {
  id: string
  status: string
  email: string | null
  legalBusinessName: string | null
}

export interface CreateTransferInput {
  linkedAccountId: string
  amountPaise: number
  currency: string
  onHold: boolean
  onHoldUntilEpochSeconds?: number
  notes: Record<string, string>
}

export interface GatewayTransferResult {
  id: string
  source: string | null
  recipient: string
  amount: number
  currency: string
  status: string
  settlementStatus: string | null
  settlementId: string | null
  onHold: boolean
  onHoldUntil: number | null
}

export interface GatewayTransferReversalResult {
  id: string
  transferId: string
  amount: number
  currency: string
}

export interface CreateGatewaySubscriptionPlanInput {
  period: 'monthly' | 'yearly'
  interval: number
  name: string
  description?: string
  amountPaise: number
  currency: string
  notes?: Record<string, string>
}

export interface GatewaySubscriptionPlanResult {
  id: string
  period: string
  interval: number
  amount: number
  currency: string
}

export interface CreateGatewaySubscriptionInput {
  planId: string
  totalCount: number
  quantity?: number
  customerNotify?: boolean
  startAtEpochSeconds?: number
  notes: Record<string, string>
}

export interface GatewaySubscriptionResult {
  id: string
  planId: string
  status: string
  shortUrl: string | null
  currentStart: number | null
  currentEnd: number | null
  chargeAt: number | null
  paidCount: number
  remainingCount: number
}

/**
 * Replaceable payment gateway abstraction.
 * Phase 5 implements this with RazorpayPaymentGatewayProvider (official Razorpay REST API v1/v2).
 * Never marks payments, refunds, or settlements completed without verified provider confirmation.
 */
export interface PaymentGatewayProvider {
  isEnabled(): boolean
  getMode(): 'test' | 'live'
  getPublicKeyId(): string | null
  isRouteEnabled(): boolean
  isAutoCapture(): boolean

  initiateBookingPayment(input: {
    bookingReference: string
    amountPaise: number
    currency: string
    paymentMode: PaymentMethodChoice
  }): Promise<PaymentIntentInitResult>

  createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult>
  fetchOrder(orderId: string): Promise<GatewayOrderResult>
  fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]>
  fetchPayment(paymentId: string): Promise<GatewayPaymentResult>
  capturePayment(
    paymentId: string,
    amountPaise: number,
    currency: string,
  ): Promise<GatewayPaymentResult>

  verifyCheckoutSignature(input: {
    orderId: string
    paymentId: string
    signature: string
  }): boolean

  verifyWebhookSignature(input: {
    rawBody: Buffer | string
    signature: string
  }): boolean

  createRefund(input: CreateGatewayRefundInput): Promise<GatewayRefundResult>
  fetchRefund(paymentId: string, refundId: string): Promise<GatewayRefundResult>

  createLinkedAccount(input: CreateLinkedAccountInput): Promise<GatewayLinkedAccountResult>
  fetchLinkedAccount(accountId: string): Promise<GatewayLinkedAccountResult>
  createTransfer(paymentId: string, input: CreateTransferInput): Promise<GatewayTransferResult>
  fetchTransfer(transferId: string): Promise<GatewayTransferResult>
  reverseTransfer(
    transferId: string,
    input: { amountPaise: number; notes: Record<string, string> },
  ): Promise<GatewayTransferReversalResult>

  createSubscriptionPlan(
    input: CreateGatewaySubscriptionPlanInput,
  ): Promise<GatewaySubscriptionPlanResult>
  createSubscription(input: CreateGatewaySubscriptionInput): Promise<GatewaySubscriptionResult>
  fetchSubscription(subscriptionId: string): Promise<GatewaySubscriptionResult>
  cancelSubscription(
    subscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<GatewaySubscriptionResult>
  verifySubscriptionCheckoutSignature(input: {
    subscriptionId: string
    paymentId: string
    signature: string
  }): boolean
  verifySubscriptionWebhookSignature(input: {
    rawBody: Buffer | string
    signature: string
  }): boolean
}

export function timingSafeHexCompare(expectedHex: string, providedHex: string): boolean {
  const expected = expectedHex.trim().toLowerCase()
  const provided = providedHex.trim().toLowerCase()
  if (!expected || !provided || expected.length !== provided.length) {
    return false
  }
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(provided, 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

export function computeRazorpayCheckoutSignature(
  orderId: string,
  paymentId: string,
  keySecret: string,
): string {
  return crypto.createHmac('sha256', keySecret).update(`${orderId}|${paymentId}`).digest('hex')
}

export function computeRazorpaySubscriptionSignature(
  paymentId: string,
  subscriptionId: string,
  keySecret: string,
): string {
  // Official Razorpay Subscriptions signature format: HMAC_SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, key_secret)
  return crypto
    .createHmac('sha256', keySecret)
    .update(`${paymentId}|${subscriptionId}`)
    .digest('hex')
}

export function computeRazorpayWebhookSignature(
  rawBody: Buffer | string,
  webhookSecret: string,
): string {
  return crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')
}

function sanitizePaymentMethodDetail(raw: Record<string, unknown>): string | null {
  const method = typeof raw.method === 'string' ? raw.method : null
  if (!method) return null
  if (method === 'upi') return 'UPI'
  if (method === 'card') {
    const card = raw.card as Record<string, unknown> | undefined
    const network = typeof card?.network === 'string' ? card.network : 'Card'
    const cardType = typeof card?.type === 'string' ? card.type : ''
    return cardType ? `${network} ${cardType}` : network
  }
  if (method === 'netbanking') {
    return typeof raw.bank === 'string' ? `Netbanking (${raw.bank})` : 'Netbanking'
  }
  if (method === 'wallet') {
    return typeof raw.wallet === 'string' ? `Wallet (${raw.wallet})` : 'Wallet'
  }
  return method
}

function mapRazorpayPayment(raw: Record<string, unknown>): GatewayPaymentResult {
  return {
    id: String(raw.id ?? ''),
    orderId: typeof raw.order_id === 'string' ? raw.order_id : null,
    amount: Number(raw.amount ?? 0),
    currency: String(raw.currency ?? 'INR'),
    status: String(raw.status ?? 'created'),
    captured: Boolean(raw.captured) || raw.status === 'captured',
    method: typeof raw.method === 'string' ? raw.method : null,
    methodDetail: sanitizePaymentMethodDetail(raw),
    feePaise: typeof raw.fee === 'number' ? raw.fee : null,
    taxPaise: typeof raw.tax === 'number' ? raw.tax : null,
    errorCode: typeof raw.error_code === 'string' ? raw.error_code : null,
    errorDescription: typeof raw.error_description === 'string' ? raw.error_description : null,
    createdAt: Number(raw.created_at ?? 0),
  }
}

export class RazorpayPaymentGatewayProvider implements PaymentGatewayProvider {
  private readonly enabled: boolean
  private readonly mode: 'test' | 'live'
  private readonly keyId: string
  private readonly keySecret: string
  private readonly webhookSecret: string
  private readonly subscriptionWebhookSecret: string
  private readonly apiBaseUrl: string
  private readonly routeEnabled: boolean
  private readonly autoCapture: boolean
  private readonly timeoutMs: number

  constructor(config: Pick<
    AppEnv,
    | 'PAYMENTS_ENABLED'
    | 'RAZORPAY_MODE'
    | 'RAZORPAY_KEY_ID'
    | 'RAZORPAY_KEY_SECRET'
    | 'RAZORPAY_WEBHOOK_SECRET'
    | 'RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET'
    | 'RAZORPAY_API_BASE_URL'
    | 'RAZORPAY_ROUTE_ENABLED'
    | 'RAZORPAY_AUTO_CAPTURE'
    | 'RAZORPAY_API_TIMEOUT_MS'
  >) {
    this.enabled = config.PAYMENTS_ENABLED
    this.mode = config.RAZORPAY_MODE
    this.keyId = config.RAZORPAY_KEY_ID
    this.keySecret = config.RAZORPAY_KEY_SECRET
    this.webhookSecret = config.RAZORPAY_WEBHOOK_SECRET
    this.subscriptionWebhookSecret =
      config.RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET || config.RAZORPAY_WEBHOOK_SECRET
    this.apiBaseUrl = config.RAZORPAY_API_BASE_URL.replace(/\/+$/, '')
    this.routeEnabled = config.PAYMENTS_ENABLED && config.RAZORPAY_ROUTE_ENABLED
    this.autoCapture = config.RAZORPAY_AUTO_CAPTURE
    this.timeoutMs = config.RAZORPAY_API_TIMEOUT_MS
  }

  isEnabled(): boolean {
    return this.enabled && Boolean(this.keyId && this.keySecret)
  }

  getMode(): 'test' | 'live' {
    return this.mode
  }

  getPublicKeyId(): string | null {
    return this.isEnabled() ? this.keyId : null
  }

  isRouteEnabled(): boolean {
    return this.isEnabled() && this.routeEnabled
  }

  isAutoCapture(): boolean {
    return this.autoCapture
  }

  private assertPaymentsEnabled(): void {
    if (!this.isEnabled()) {
      throw new AppError(
        503,
        'PAYMENTS_DISABLED',
        'Online Razorpay payments are currently disabled or merchant credentials are not configured.',
      )
    }
  }

  private assertRouteEnabled(): void {
    this.assertPaymentsEnabled()
    if (!this.routeEnabled) {
      throw new AppError(
        503,
        'ROUTE_NOT_ENABLED',
        'Razorpay Route marketplace settlements are not enabled for this merchant environment.',
      )
    }
  }

  private async requestRazorpay<T>(
    method: 'GET' | 'POST',
    endpoint: string,
    body?: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    this.assertPaymentsEnabled()

    const url = `${this.apiBaseUrl}${endpoint}`
    const authHeader = `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`

    let response: Response
    try {
      const fetchInit: RequestInit = {
        method,
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...extraHeaders,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      }
      if (method !== 'GET' && body) {
        fetchInit.body = JSON.stringify(body)
      }
      response = await fetch(url, fetchInit)
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'TimeoutError'
      throw new AppError(
        504,
        'PAYMENT_ORDER_FAILED',
        isTimeout
          ? 'Payment gateway request timed out. Please retry shortly.'
          : 'Unable to reach Razorpay payment gateway. Please try again shortly.',
      )
    }

    const parsed = (await response.json().catch(() => ({}))) as Record<string, unknown>

    if (!response.ok) {
      const errObj = parsed.error as Record<string, unknown> | undefined
      const safeDescription =
        typeof errObj?.description === 'string'
          ? errObj.description
          : `Razorpay API returned HTTP ${response.status}.`
      throw new AppError(
        response.status >= 400 && response.status < 500 ? 400 : 502,
        'PAYMENT_ORDER_FAILED',
        safeDescription,
      )
    }

    return parsed as T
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
        metadata: {
          mode: 'AFTER_PARKING',
          razorpayEnabled: this.isEnabled(),
          note: 'Final settlement calculated at check-out and payable online via Razorpay.',
        },
      }
    }

    return {
      provider: this.isEnabled()
        ? PaymentProviderType.RAZORPAY
        : PaymentProviderType.DEFERRED_PHASE_5_GATEWAY,
      externalReference: null,
      paymentStatus: PaymentStatus.PENDING,
      metadata: {
        mode: 'UPFRONT',
        razorpayEnabled: this.isEnabled(),
        razorpayMode: this.mode,
        note: this.isEnabled()
          ? 'Awaiting Razorpay Checkout order creation and verified capture.'
          : 'Payments disabled in this environment; booking remains PENDING_PAYMENT until hold expires.',
      },
    }
  }

  async createOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>('POST', '/v1/orders', {
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      payment_capture: this.autoCapture ? 1 : 0,
      notes: input.notes,
    })

    return {
      id: String(raw.id ?? ''),
      amount: Number(raw.amount ?? 0),
      amountPaid: Number(raw.amount_paid ?? 0),
      amountDue: Number(raw.amount_due ?? 0),
      currency: String(raw.currency ?? input.currency),
      receipt: String(raw.receipt ?? input.receipt),
      status: String(raw.status ?? 'created'),
      createdAt: Number(raw.created_at ?? 0),
    }
  }

  async fetchOrder(orderId: string): Promise<GatewayOrderResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/orders/${encodeURIComponent(orderId)}`,
    )
    return {
      id: String(raw.id ?? orderId),
      amount: Number(raw.amount ?? 0),
      amountPaid: Number(raw.amount_paid ?? 0),
      amountDue: Number(raw.amount_due ?? 0),
      currency: String(raw.currency ?? 'INR'),
      receipt: String(raw.receipt ?? ''),
      status: String(raw.status ?? 'created'),
      createdAt: Number(raw.created_at ?? 0),
    }
  }

  async fetchOrderPayments(orderId: string): Promise<GatewayPaymentResult[]> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/orders/${encodeURIComponent(orderId)}/payments`,
    )
    const items = Array.isArray(raw.items) ? raw.items : []
    return items.map((item) => mapRazorpayPayment(item as Record<string, unknown>))
  }

  async fetchPayment(paymentId: string): Promise<GatewayPaymentResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/payments/${encodeURIComponent(paymentId)}`,
    )
    return mapRazorpayPayment(raw)
  }

  async capturePayment(
    paymentId: string,
    amountPaise: number,
    currency: string,
  ): Promise<GatewayPaymentResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'POST',
      `/v1/payments/${encodeURIComponent(paymentId)}/capture`,
      { amount: amountPaise, currency },
    )
    return mapRazorpayPayment(raw)
  }

  verifyCheckoutSignature(input: {
    orderId: string
    paymentId: string
    signature: string
  }): boolean {
    if (!this.keySecret) return false
    const expected = computeRazorpayCheckoutSignature(
      input.orderId,
      input.paymentId,
      this.keySecret,
    )
    return timingSafeHexCompare(expected, input.signature)
  }

  verifyWebhookSignature(input: {
    rawBody: Buffer | string
    signature: string
  }): boolean {
    if (!this.webhookSecret) return false
    const expected = computeRazorpayWebhookSignature(input.rawBody, this.webhookSecret)
    return timingSafeHexCompare(expected, input.signature)
  }

  async createRefund(input: CreateGatewayRefundInput): Promise<GatewayRefundResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'POST',
      `/v1/payments/${encodeURIComponent(input.paymentId)}/refund`,
      {
        amount: input.amountPaise,
        speed: input.speed ?? 'normal',
        notes: input.notes,
      },
      {
        'X-Refund-Idempotency': input.idempotencyKey,
      },
    )

    return {
      id: String(raw.id ?? ''),
      paymentId: String(raw.payment_id ?? input.paymentId),
      amount: Number(raw.amount ?? input.amountPaise),
      currency: String(raw.currency ?? 'INR'),
      status: String(raw.status ?? 'pending'),
      speedRequested: typeof raw.speed_requested === 'string' ? raw.speed_requested : null,
      speedProcessed: typeof raw.speed_processed === 'string' ? raw.speed_processed : null,
      createdAt: Number(raw.created_at ?? 0),
    }
  }

  async fetchRefund(paymentId: string, refundId: string): Promise<GatewayRefundResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/payments/${encodeURIComponent(paymentId)}/refunds/${encodeURIComponent(refundId)}`,
    )
    return {
      id: String(raw.id ?? refundId),
      paymentId: String(raw.payment_id ?? paymentId),
      amount: Number(raw.amount ?? 0),
      currency: String(raw.currency ?? 'INR'),
      status: String(raw.status ?? 'pending'),
      speedRequested: typeof raw.speed_requested === 'string' ? raw.speed_requested : null,
      speedProcessed: typeof raw.speed_processed === 'string' ? raw.speed_processed : null,
      createdAt: Number(raw.created_at ?? 0),
    }
  }

  async createLinkedAccount(input: CreateLinkedAccountInput): Promise<GatewayLinkedAccountResult> {
    this.assertRouteEnabled()
    const raw = await this.requestRazorpay<Record<string, unknown>>('POST', '/v2/accounts', {
      email: input.email,
      type: 'route',
      reference_id: input.referenceId,
      legal_business_name: input.legalBusinessName,
      business_type: input.businessType,
    })

    return {
      id: String(raw.id ?? ''),
      status: String(raw.status ?? 'created'),
      email: typeof raw.email === 'string' ? raw.email : input.email,
      legalBusinessName:
        typeof raw.legal_business_name === 'string'
          ? raw.legal_business_name
          : input.legalBusinessName,
    }
  }

  async fetchLinkedAccount(accountId: string): Promise<GatewayLinkedAccountResult> {
    this.assertRouteEnabled()
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v2/accounts/${encodeURIComponent(accountId)}`,
    )
    return {
      id: String(raw.id ?? accountId),
      status: String(raw.status ?? 'created'),
      email: typeof raw.email === 'string' ? raw.email : null,
      legalBusinessName:
        typeof raw.legal_business_name === 'string' ? raw.legal_business_name : null,
    }
  }

  async createTransfer(
    paymentId: string,
    input: CreateTransferInput,
  ): Promise<GatewayTransferResult> {
    this.assertRouteEnabled()
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'POST',
      `/v1/payments/${encodeURIComponent(paymentId)}/transfers`,
      {
        transfers: [
          {
            account: input.linkedAccountId,
            amount: input.amountPaise,
            currency: input.currency,
            on_hold: input.onHold ? 1 : 0,
            ...(input.onHold && input.onHoldUntilEpochSeconds
              ? { on_hold_until: input.onHoldUntilEpochSeconds }
              : {}),
            notes: input.notes,
          },
        ],
      },
    )

    const items = Array.isArray(raw.items) ? raw.items : []
    const item = (items[0] ?? raw) as Record<string, unknown>

    return {
      id: String(item.id ?? ''),
      source: typeof item.source === 'string' ? item.source : paymentId,
      recipient: String(item.recipient ?? input.linkedAccountId),
      amount: Number(item.amount ?? input.amountPaise),
      currency: String(item.currency ?? input.currency),
      status: String(item.status ?? 'created'),
      settlementStatus:
        typeof item.settlement_status === 'string' ? item.settlement_status : null,
      settlementId:
        typeof item.recipient_settlement_id === 'string' ? item.recipient_settlement_id : null,
      onHold: Boolean(item.on_hold),
      onHoldUntil: typeof item.on_hold_until === 'number' ? item.on_hold_until : null,
    }
  }

  async fetchTransfer(transferId: string): Promise<GatewayTransferResult> {
    this.assertRouteEnabled()
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/transfers/${encodeURIComponent(transferId)}`,
    )
    return {
      id: String(raw.id ?? transferId),
      source: typeof raw.source === 'string' ? raw.source : null,
      recipient: String(raw.recipient ?? ''),
      amount: Number(raw.amount ?? 0),
      currency: String(raw.currency ?? 'INR'),
      status: String(raw.status ?? 'created'),
      settlementStatus:
        typeof raw.settlement_status === 'string' ? raw.settlement_status : null,
      settlementId:
        typeof raw.recipient_settlement_id === 'string' ? raw.recipient_settlement_id : null,
      onHold: Boolean(raw.on_hold),
      onHoldUntil: typeof raw.on_hold_until === 'number' ? raw.on_hold_until : null,
    }
  }

  async reverseTransfer(
    transferId: string,
    input: { amountPaise: number; notes: Record<string, string> },
  ): Promise<GatewayTransferReversalResult> {
    this.assertRouteEnabled()
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'POST',
      `/v1/transfers/${encodeURIComponent(transferId)}/reversals`,
      {
        amount: input.amountPaise,
        notes: input.notes,
      },
    )
    return {
      id: String(raw.id ?? ''),
      transferId: String(raw.transfer_id ?? transferId),
      amount: Number(raw.amount ?? input.amountPaise),
      currency: String(raw.currency ?? 'INR'),
    }
  }

  async createSubscriptionPlan(
    input: CreateGatewaySubscriptionPlanInput,
  ): Promise<GatewaySubscriptionPlanResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>('POST', '/v1/plans', {
      period: input.period,
      interval: input.interval,
      item: {
        name: input.name,
        amount: input.amountPaise,
        currency: input.currency,
        ...(input.description ? { description: input.description } : {}),
      },
      ...(input.notes ? { notes: input.notes } : {}),
    })

    const item = (raw.item as Record<string, unknown> | undefined) ?? {}
    return {
      id: String(raw.id ?? ''),
      period: String(raw.period ?? input.period),
      interval: Number(raw.interval ?? input.interval),
      amount: Number(item.amount ?? input.amountPaise),
      currency: String(item.currency ?? input.currency),
    }
  }

  async createSubscription(
    input: CreateGatewaySubscriptionInput,
  ): Promise<GatewaySubscriptionResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>('POST', '/v1/subscriptions', {
      plan_id: input.planId,
      total_count: input.totalCount,
      quantity: input.quantity ?? 1,
      customer_notify: input.customerNotify === false ? 0 : 1,
      ...(input.startAtEpochSeconds ? { start_at: input.startAtEpochSeconds } : {}),
      notes: input.notes,
    })

    return {
      id: String(raw.id ?? ''),
      planId: String(raw.plan_id ?? input.planId),
      status: String(raw.status ?? 'created'),
      shortUrl: typeof raw.short_url === 'string' ? raw.short_url : null,
      currentStart: typeof raw.current_start === 'number' ? raw.current_start : null,
      currentEnd: typeof raw.current_end === 'number' ? raw.current_end : null,
      chargeAt: typeof raw.charge_at === 'number' ? raw.charge_at : null,
      paidCount: Number(raw.paid_count ?? 0),
      remainingCount: Number(raw.remaining_count ?? input.totalCount),
    }
  }

  async fetchSubscription(subscriptionId: string): Promise<GatewaySubscriptionResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'GET',
      `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    )
    return {
      id: String(raw.id ?? subscriptionId),
      planId: String(raw.plan_id ?? ''),
      status: String(raw.status ?? 'created'),
      shortUrl: typeof raw.short_url === 'string' ? raw.short_url : null,
      currentStart: typeof raw.current_start === 'number' ? raw.current_start : null,
      currentEnd: typeof raw.current_end === 'number' ? raw.current_end : null,
      chargeAt: typeof raw.charge_at === 'number' ? raw.charge_at : null,
      paidCount: Number(raw.paid_count ?? 0),
      remainingCount: Number(raw.remaining_count ?? 0),
    }
  }

  async cancelSubscription(
    subscriptionId: string,
    cancelAtCycleEnd: boolean,
  ): Promise<GatewaySubscriptionResult> {
    const raw = await this.requestRazorpay<Record<string, unknown>>(
      'POST',
      `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
      { cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 },
    )
    return {
      id: String(raw.id ?? subscriptionId),
      planId: String(raw.plan_id ?? ''),
      status: String(raw.status ?? 'cancelled'),
      shortUrl: typeof raw.short_url === 'string' ? raw.short_url : null,
      currentStart: typeof raw.current_start === 'number' ? raw.current_start : null,
      currentEnd: typeof raw.current_end === 'number' ? raw.current_end : null,
      chargeAt: typeof raw.charge_at === 'number' ? raw.charge_at : null,
      paidCount: Number(raw.paid_count ?? 0),
      remainingCount: Number(raw.remaining_count ?? 0),
    }
  }

  verifySubscriptionCheckoutSignature(input: {
    subscriptionId: string
    paymentId: string
    signature: string
  }): boolean {
    if (!this.keySecret) return false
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
    if (!this.subscriptionWebhookSecret) return false
    const expected = computeRazorpayWebhookSignature(
      input.rawBody,
      this.subscriptionWebhookSecret,
    )
    return timingSafeHexCompare(expected, input.signature)
  }
}
