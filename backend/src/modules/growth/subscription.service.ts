import crypto from 'node:crypto'
import {
  BillingInterval,
  ListingStatus,
  SubscriptionPaymentStatus,
  SubscriptionStatus,
  type OwnerSubscription,
  type Prisma,
  type PrismaClient,
  type SubscriptionPlan,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import type { PaymentGatewayProvider } from '../bookings/payment.provider.js'
import type { EmailService } from '../email/email.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'

function generateInvoiceRef(): string {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, '0')
  const d = String(now.getUTCDate()).padStart(2, '0')
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `SUB-${y}${m}${d}-${rand}`
}

function addBillingPeriod(start: Date, interval: BillingInterval): Date {
  const end = new Date(start.getTime())
  if (interval === BillingInterval.ANNUAL) {
    end.setUTCFullYear(end.getUTCFullYear() + 1)
  } else {
    end.setUTCMonth(end.getUTCMonth() + 1)
  }
  return end
}

export function serializeSubscriptionPlan(plan: SubscriptionPlan) {
  return {
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    monthlyPricePaise: plan.monthlyPricePaise,
    annualPricePaise: plan.annualPricePaise,
    currency: plan.currency,
    trialDays: plan.trialDays,
    gracePeriodDays: plan.gracePeriodDays,
    maxActiveListings: plan.maxActiveListings,
    analyticsAccess: plan.analyticsAccess,
    advancedAiInsights: plan.advancedAiInsights,
    promotionsAllowed: plan.promotionsAllowed,
    maxActivePromotions: plan.maxActivePromotions,
    featuredListingSlots: plan.featuredListingSlots,
    commissionOverrideBps: plan.commissionOverrideBps,
    razorpayMonthlyPlanId: plan.razorpayMonthlyPlanId,
    razorpayAnnualPlanId: plan.razorpayAnnualPlanId,
    isActive: plan.isActive,
    effectiveFrom: plan.effectiveFrom.toISOString(),
    effectiveUntil: plan.effectiveUntil ? plan.effectiveUntil.toISOString() : null,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
  }
}

export function serializeOwnerSubscription(
  sub: OwnerSubscription & { plan?: SubscriptionPlan },
) {
  return {
    id: sub.id,
    ownerId: sub.ownerId,
    planId: sub.planId,
    plan: sub.plan ? serializeSubscriptionPlan(sub.plan) : undefined,
    billingInterval: sub.billingInterval,
    status: sub.status,
    razorpaySubscriptionId: sub.razorpaySubscriptionId,
    currentPeriodStart: sub.currentPeriodStart.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    trialEndsAt: sub.trialEndsAt ? sub.trialEndsAt.toISOString() : null,
    gracePeriodEndsAt: sub.gracePeriodEndsAt ? sub.gracePeriodEndsAt.toISOString() : null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    cancelledAt: sub.cancelledAt ? sub.cancelledAt.toISOString() : null,
    cancellationReason: sub.cancellationReason,
    planSnapshot: sub.planSnapshotJson,
    createdAt: sub.createdAt.toISOString(),
    updatedAt: sub.updatedAt.toISOString(),
  }
}

export class SubscriptionService {
  private readonly prisma: PrismaClient
  private readonly paymentProvider: PaymentGatewayProvider
  private readonly audit: AdminAuditService
  private readonly emailService?: EmailService
  private readonly realtimeService?: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    paymentProvider: PaymentGatewayProvider
    audit: AdminAuditService
    emailService?: EmailService
    realtimeService?: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.paymentProvider = deps.paymentProvider
    this.audit = deps.audit
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  // ============================================================================
  // PUBLIC / OWNER PLAN DISCOVERY & ENTITLEMENTS
  // ============================================================================

  async listActivePlans() {
    const now = new Date()
    const plans = await this.prisma.subscriptionPlan.findMany({
      where: {
        isActive: true,
        effectiveFrom: { lte: now },
        OR: [{ effectiveUntil: null }, { effectiveUntil: { gt: now } }],
      },
      orderBy: [{ monthlyPricePaise: 'asc' }, { createdAt: 'asc' }],
    })
    return plans.map(serializeSubscriptionPlan)
  }

  async getOwnerCurrentSubscriptionAndUsage(ownerId: string) {
    const [subscription, activeListingsCount, activePromotionsCount, activeFeaturedEntitlementCount] =
      await Promise.all([
        this.prisma.ownerSubscription.findFirst({
          where: {
            ownerId,
            status: {
              in: [
                SubscriptionStatus.ACTIVE,
                SubscriptionStatus.TRIALING,
                SubscriptionStatus.PAST_DUE,
                SubscriptionStatus.PAUSED,
              ],
            },
          },
          include: {
            plan: true,
            payments: {
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.parkingListing.count({
          where: {
            ownerId,
            status: { in: [ListingStatus.APPROVED, ListingStatus.PENDING_REVIEW] },
          },
        }),
        this.prisma.promotionCampaign.count({
          where: {
            ownerId,
            status: { in: ['ACTIVE', 'SCHEDULED'] },
          },
        }),
        this.prisma.featuredListing.count({
          where: {
            ownerId,
            status: 'ACTIVE',
            fundedBySubscriptionEntitlement: true,
            endsAt: { gt: new Date() },
          },
        }),
      ])

    const latestExpiredOrCancelled = !subscription
      ? await this.prisma.ownerSubscription.findFirst({
          where: { ownerId },
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
        })
      : null

    const effective = subscription
    const inGracePeriod =
      effective?.status === SubscriptionStatus.PAST_DUE &&
      effective.gracePeriodEndsAt !== null &&
      effective.gracePeriodEndsAt > new Date()

    const hasActiveEntitlements =
      effective !== null &&
      (effective.status === SubscriptionStatus.ACTIVE ||
        effective.status === SubscriptionStatus.TRIALING ||
        inGracePeriod)

    return {
      paymentsEnabled: this.paymentProvider.isEnabled(),
      razorpayKeyId: this.paymentProvider.getPublicKeyId(),
      subscription: effective ? serializeOwnerSubscription(effective) : null,
      lastInactiveSubscription: latestExpiredOrCancelled
        ? serializeOwnerSubscription(latestExpiredOrCancelled)
        : null,
      inGracePeriod,
      entitlements: hasActiveEntitlements && effective
        ? {
            maxActiveListings: effective.plan.maxActiveListings,
            analyticsAccess: effective.plan.analyticsAccess,
            advancedAiInsights: effective.plan.advancedAiInsights,
            promotionsAllowed: effective.plan.promotionsAllowed,
            maxActivePromotions: effective.plan.maxActivePromotions,
            featuredListingSlots: effective.plan.featuredListingSlots,
          }
        : null,
      usage: {
        activeListingsCount,
        activePromotionsCount,
        activeFeaturedEntitlementCount,
      },
      recentPayments: (effective?.payments ?? []).map((p) => ({
        id: p.id,
        invoiceReference: p.invoiceReference,
        amountPaise: p.amountPaise,
        currency: p.currency,
        status: p.status,
        billingPeriodStart: p.billingPeriodStart.toISOString(),
        billingPeriodEnd: p.billingPeriodEnd.toISOString(),
        razorpayOrderId: p.razorpayOrderId,
        razorpayPaymentId: p.razorpayPaymentId,
        signatureVerified: p.signatureVerified,
        failureReason: p.failureReason,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
    }
  }

  /**
   * Backend entitlement check enforced when submitting/activating a parking listing.
   * Non-destructive: never deletes existing listings or interrupts confirmed bookings;
   * only blocks creating/submitting NEW active listings beyond the plan limit.
   */
  async assertOwnerCanSubmitListing(ownerId: string, excludingListingId?: string) {
    const activeSub = await this.prisma.ownerSubscription.findFirst({
      where: {
        ownerId,
        status: {
          in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE],
        },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    })

    if (!activeSub) {
      // Check if an expired/past-due subscription existed and active plans exist
      return
    }

    if (
      activeSub.status === SubscriptionStatus.PAST_DUE &&
      (!activeSub.gracePeriodEndsAt || activeSub.gracePeriodEndsAt <= new Date())
    ) {
      throw new AppError(
        403,
        'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
        'Your subscription payment is past due and grace period has ended. Please settle billing before submitting new listings. Existing approved listings and confirmed bookings remain intact.',
      )
    }

    if (activeSub.plan.maxActiveListings !== null) {
      const currentCount = await this.prisma.parkingListing.count({
        where: {
          ownerId,
          status: { in: [ListingStatus.APPROVED, ListingStatus.PENDING_REVIEW] },
          ...(excludingListingId ? { id: { not: excludingListingId } } : {}),
        },
      })

      if (currentCount >= activeSub.plan.maxActiveListings) {
        throw new AppError(
          403,
          'SUBSCRIPTION_ENTITLEMENT_EXCEEDED',
          `Your current plan (${activeSub.plan.name}) allows up to ${activeSub.plan.maxActiveListings} active/submitted parking listings. Upgrade your subscription to submit additional listings.`,
        )
      }
    }
  }

  // ============================================================================
  // OWNER CHECKOUT, VERIFICATION, PLAN CHANGE & CANCELLATION
  // ============================================================================

  async initiateSubscriptionCheckout(
    ownerId: string,
    input: { planId: string; billingInterval: BillingInterval },
  ) {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: input.planId } })
    if (!plan) {
      throw new AppError(404, 'SUBSCRIPTION_PLAN_NOT_FOUND', 'Subscription plan not found.')
    }
    if (!plan.isActive) {
      throw new AppError(400, 'SUBSCRIPTION_PLAN_INACTIVE', 'Selected subscription plan is not currently active.')
    }

    const existingActive = await this.prisma.ownerSubscription.findFirst({
      where: {
        ownerId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
      },
      include: { plan: true },
    })
    if (existingActive && existingActive.planId === plan.id && existingActive.billingInterval === input.billingInterval) {
      throw new AppError(
        409,
        'SUBSCRIPTION_ALREADY_ACTIVE',
        `You already have an active ${plan.name} (${input.billingInterval}) subscription.`,
      )
    }

    const now = new Date()
    const pricePaise =
      input.billingInterval === BillingInterval.ANNUAL
        ? plan.annualPricePaise
        : plan.monthlyPricePaise
    const periodEnd = addBillingPeriod(now, input.billingInterval)

    // Case 1: Zero-price Free Plan -> activate immediately without payment
    if (pricePaise === 0) {
      const subscription = await this.prisma.$transaction(async (tx) => {
        if (existingActive) {
          await tx.ownerSubscription.update({
            where: { id: existingActive.id },
            data: { status: SubscriptionStatus.CANCELLED, cancelledAt: now },
          })
        }
        return tx.ownerSubscription.create({
          data: {
            ownerId,
            planId: plan.id,
            billingInterval: input.billingInterval,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            planSnapshotJson: serializeSubscriptionPlan(plan) as unknown as Prisma.InputJsonValue,
          },
          include: { plan: true },
        })
      })

      this.realtimeService?.emitGrowthEvent({
        userId: ownerId,
        event: 'growth:subscription_activated',
        payload: { subscriptionId: subscription.id, planCode: plan.code, status: subscription.status },
      })

      return {
        mode: 'FREE_ACTIVATED' as const,
        requiresPayment: false,
        subscription: serializeOwnerSubscription(subscription),
        checkout: null,
      }
    }

    // Case 2: Configured Trial Period -> activate as TRIALING only if owner has never trialed this plan
    if (plan.trialDays > 0) {
      const priorTrialCount = await this.prisma.ownerSubscription.count({
        where: { ownerId, planId: plan.id, trialEndsAt: { not: null } },
      })
      if (priorTrialCount === 0) {
        const trialEnd = new Date(now.getTime() + plan.trialDays * 24 * 60 * 60 * 1000)
        const subscription = await this.prisma.$transaction(async (tx) => {
          if (existingActive) {
            await tx.ownerSubscription.update({
              where: { id: existingActive.id },
              data: { status: SubscriptionStatus.CANCELLED, cancelledAt: now },
            })
          }
          return tx.ownerSubscription.create({
            data: {
              ownerId,
              planId: plan.id,
              billingInterval: input.billingInterval,
              status: SubscriptionStatus.TRIALING,
              currentPeriodStart: now,
              currentPeriodEnd: trialEnd,
              trialEndsAt: trialEnd,
              planSnapshotJson: serializeSubscriptionPlan(plan) as unknown as Prisma.InputJsonValue,
            },
            include: { plan: true },
          })
        })

        this.realtimeService?.emitGrowthEvent({
          userId: ownerId,
          event: 'growth:subscription_activated',
          payload: { subscriptionId: subscription.id, planCode: plan.code, status: subscription.status },
        })

        return {
          mode: 'TRIAL_ACTIVATED' as const,
          requiresPayment: false,
          subscription: serializeOwnerSubscription(subscription),
          checkout: null,
        }
      }
    }

    // Case 3: Paid Plan -> MUST verify payment via Razorpay Subscriptions or Razorpay Order
    if (!this.paymentProvider.isEnabled()) {
      throw new AppError(
        503,
        'SUBSCRIPTION_BILLING_UNAVAILABLE',
        'Online subscription billing is currently disabled because Razorpay credentials are not configured.',
      )
    }

    const razorpayPlanId =
      input.billingInterval === BillingInterval.ANNUAL
        ? plan.razorpayAnnualPlanId
        : plan.razorpayMonthlyPlanId

    let razorpaySubscriptionId: string | null = null
    let razorpayOrderId: string | null = null
    let shortUrl: string | null = null

    if (razorpayPlanId) {
      const gwSub = await this.paymentProvider.createSubscription({
        planId: razorpayPlanId,
        totalCount: input.billingInterval === BillingInterval.ANNUAL ? 5 : 60,
        notes: {
          ownerId,
          internalPlanId: plan.id,
          planCode: plan.code,
          billingInterval: input.billingInterval,
        },
      })
      razorpaySubscriptionId = gwSub.id
      shortUrl = gwSub.shortUrl
    } else {
      const gwOrder = await this.paymentProvider.createOrder({
        amountPaise: pricePaise,
        currency: plan.currency,
        receipt: `sub_${ownerId.slice(0, 8)}_${Date.now()}`,
        notes: {
          purpose: 'OWNER_SUBSCRIPTION',
          ownerId,
          internalPlanId: plan.id,
          billingInterval: input.billingInterval,
        },
      })
      razorpayOrderId = gwOrder.id
    }

    // Create subscription in PAST_DUE (awaiting verified payment; NEVER ACTIVE before payment verification!)
    const { subscription, payment } = await this.prisma.$transaction(async (tx) => {
      const createdSub = await tx.ownerSubscription.create({
        data: {
          ownerId,
          planId: plan.id,
          billingInterval: input.billingInterval,
          status: SubscriptionStatus.PAST_DUE,
          razorpaySubscriptionId,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          planSnapshotJson: serializeSubscriptionPlan(plan) as unknown as Prisma.InputJsonValue,
        },
        include: { plan: true },
      })

      const createdPayment = await tx.subscriptionPayment.create({
        data: {
          subscriptionId: createdSub.id,
          ownerId,
          billingPeriodStart: now,
          billingPeriodEnd: periodEnd,
          amountPaise: pricePaise,
          currency: plan.currency,
          status: SubscriptionPaymentStatus.CREATED,
          razorpayOrderId,
          invoiceReference: generateInvoiceRef(),
        },
      })

      return { subscription: createdSub, payment: createdPayment }
    })

    return {
      mode: razorpaySubscriptionId ? ('RAZORPAY_SUBSCRIPTION' as const) : ('RAZORPAY_ORDER' as const),
      requiresPayment: true,
      subscription: serializeOwnerSubscription(subscription),
      checkout: {
        keyId: this.paymentProvider.getPublicKeyId(),
        amountPaise: pricePaise,
        currency: plan.currency,
        razorpaySubscriptionId,
        razorpayOrderId,
        shortUrl,
        invoiceReference: payment.invoiceReference,
        subscriptionId: subscription.id,
      },
    }
  }

  /**
   * Verifies Razorpay subscription or order payment signature + authoritative gateway payment status
   * before activating the owner subscription. Never trusts browser callback payloads alone.
   */
  async verifySubscriptionPayment(
    ownerId: string,
    input: {
      subscriptionId: string
      razorpayPaymentId: string
      razorpaySignature: string
      razorpayOrderId?: string
      razorpaySubscriptionId?: string
    },
  ) {
    const subscription = await this.prisma.ownerSubscription.findUnique({
      where: { id: input.subscriptionId },
      include: {
        plan: true,
        payments: { orderBy: { createdAt: 'desc' }, take: 1 },
      },
    })

    if (!subscription || subscription.ownerId !== ownerId) {
      throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'Subscription not found.')
    }

    const latestPayment = subscription.payments[0]
    if (!latestPayment) {
      throw new AppError(400, 'SUBSCRIPTION_PAYMENT_FAILED', 'No pending billing invoice found for this subscription.')
    }

    // Prevent duplicate verification/double charge
    if (latestPayment.status === SubscriptionPaymentStatus.CAPTURED && subscription.status === SubscriptionStatus.ACTIVE) {
      return {
        alreadyVerified: true,
        subscription: serializeOwnerSubscription(subscription),
      }
    }

    // 1. Cryptographic HMAC signature verification
    let signatureValid = false
    if (subscription.razorpaySubscriptionId && input.razorpaySubscriptionId) {
      if (subscription.razorpaySubscriptionId !== input.razorpaySubscriptionId) {
        throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'Subscription identifier mismatch.')
      }
      signatureValid = this.paymentProvider.verifySubscriptionCheckoutSignature({
        subscriptionId: subscription.razorpaySubscriptionId,
        paymentId: input.razorpayPaymentId,
        signature: input.razorpaySignature,
      })
    } else if (latestPayment.razorpayOrderId && input.razorpayOrderId) {
      if (latestPayment.razorpayOrderId !== input.razorpayOrderId) {
        throw new AppError(400, 'PAYMENT_SIGNATURE_INVALID', 'Order identifier mismatch.')
      }
      signatureValid = this.paymentProvider.verifyCheckoutSignature({
        orderId: latestPayment.razorpayOrderId,
        paymentId: input.razorpayPaymentId,
        signature: input.razorpaySignature,
      })
    }

    if (!signatureValid) {
      throw new AppError(
        400,
        'PAYMENT_SIGNATURE_INVALID',
        'Invalid payment verification signature. Subscription was not activated.',
      )
    }

    // 2. Authoritative gateway payment verification (amount, currency, captured state)
    const gwPayment = await this.paymentProvider.fetchPayment(input.razorpayPaymentId)
    if (gwPayment.amount !== latestPayment.amountPaise) {
      throw new AppError(
        400,
        'PAYMENT_AMOUNT_MISMATCH',
        'Gateway payment amount does not match the subscription billing invoice.',
      )
    }
    if (gwPayment.currency.toUpperCase() !== latestPayment.currency.toUpperCase()) {
      throw new AppError(400, 'PAYMENT_CURRENCY_MISMATCH', 'Payment currency mismatch.')
    }
    if (!gwPayment.captured && gwPayment.status !== 'captured' && gwPayment.status !== 'authorized') {
      throw new AppError(
        400,
        'PAYMENT_NOT_CAPTURED',
        `Payment is in state "${gwPayment.status}" and has not been captured.`,
      )
    }

    const now = new Date()
    const activated = await this.prisma.$transaction(async (tx) => {
      // Supersede any older active subscription for this owner
      await tx.ownerSubscription.updateMany({
        where: {
          ownerId,
          id: { not: subscription.id },
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] },
        },
        data: { status: SubscriptionStatus.CANCELLED, cancelledAt: now },
      })

      await tx.subscriptionPayment.update({
        where: { id: latestPayment.id },
        data: {
          status: SubscriptionPaymentStatus.CAPTURED,
          razorpayPaymentId: input.razorpayPaymentId,
          signatureVerified: true,
          paidAt: now,
        },
      })

      return tx.ownerSubscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.ACTIVE,
          gracePeriodEndsAt: null,
        },
        include: { plan: true },
      })
    })

    this.realtimeService?.emitGrowthEvent({
      userId: ownerId,
      event: 'growth:subscription_activated',
      payload: { subscriptionId: activated.id, planCode: activated.plan.code, status: activated.status },
    })

    return {
      alreadyVerified: false,
      subscription: serializeOwnerSubscription(activated),
    }
  }

  async changeOwnerPlan(
    ownerId: string,
    input: { planId: string; billingInterval?: BillingInterval },
  ) {
    const current = await this.prisma.ownerSubscription.findFirst({
      where: {
        ownerId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    })

    const targetInterval = input.billingInterval ?? current?.billingInterval ?? BillingInterval.MONTHLY
    return this.initiateSubscriptionCheckout(ownerId, {
      planId: input.planId,
      billingInterval: targetInterval,
    })
  }

  async cancelOwnerSubscription(
    ownerId: string,
    input: { cancelAtPeriodEnd: boolean; reason?: string },
  ) {
    const current = await this.prisma.ownerSubscription.findFirst({
      where: {
        ownerId,
        status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] },
      },
      include: { plan: true },
      orderBy: { createdAt: 'desc' },
    })

    if (!current) {
      throw new AppError(404, 'SUBSCRIPTION_NOT_FOUND', 'No active subscription found to cancel.')
    }

    if (current.razorpaySubscriptionId && this.paymentProvider.isEnabled()) {
      try {
        await this.paymentProvider.cancelSubscription(
          current.razorpaySubscriptionId,
          input.cancelAtPeriodEnd,
        )
      } catch {
        // Record internal cancellation intent even if remote provider already cancelled
      }
    }

    const now = new Date()
    const updated = await this.prisma.ownerSubscription.update({
      where: { id: current.id },
      data: {
        cancelAtPeriodEnd: input.cancelAtPeriodEnd,
        ...(input.cancelAtPeriodEnd
          ? { cancellationReason: input.reason ?? null }
          : {
              status: SubscriptionStatus.CANCELLED,
              cancelledAt: now,
              cancellationReason: input.reason ?? null,
            }),
      },
      include: { plan: true },
    })

    return serializeOwnerSubscription(updated)
  }

  async getOwnerSubscriptionHistory(ownerId: string, page: number, limit: number) {
    const skip = (page - 1) * limit
    const [payments, totalPayments, subscriptions] = await Promise.all([
      this.prisma.subscriptionPayment.findMany({
        where: { ownerId },
        include: {
          subscription: { include: { plan: { select: { name: true, code: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.subscriptionPayment.count({ where: { ownerId } }),
      this.prisma.ownerSubscription.findMany({
        where: { ownerId },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ])

    return {
      subscriptions: subscriptions.map(serializeOwnerSubscription),
      payments: payments.map((p) => ({
        id: p.id,
        subscriptionId: p.subscriptionId,
        planName: p.subscription.plan.name,
        planCode: p.subscription.plan.code,
        invoiceReference: p.invoiceReference,
        amountPaise: p.amountPaise,
        currency: p.currency,
        status: p.status,
        billingPeriodStart: p.billingPeriodStart.toISOString(),
        billingPeriodEnd: p.billingPeriodEnd.toISOString(),
        razorpayOrderId: p.razorpayOrderId,
        razorpayPaymentId: p.razorpayPaymentId,
        razorpayInvoiceId: p.razorpayInvoiceId,
        signatureVerified: p.signatureVerified,
        failureReason: p.failureReason,
        paidAt: p.paidAt ? p.paidAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total: totalPayments,
        totalPages: Math.max(1, Math.ceil(totalPayments / limit)),
      },
    }
  }

  // ============================================================================
  // RAZORPAY SUBSCRIPTION WEBHOOK SYNCHRONIZATION
  // ============================================================================

  /**
   * Synchronizes Razorpay recurring subscription webhook events into OwnerSubscription
   * and SubscriptionPayment idempotently, handling duplicates and out-of-order deliveries.
   */
  async handleSubscriptionWebhookEvent(
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<{ handled: boolean; summary: string }> {
    const subEntity = (
      (payload.subscription as Record<string, unknown> | undefined)?.entity ?? null
    ) as Record<string, unknown> | null
    const paymentEntity = (
      (payload.payment as Record<string, unknown> | undefined)?.entity ?? null
    ) as Record<string, unknown> | null
    const invoiceEntity = (
      (payload.invoice as Record<string, unknown> | undefined)?.entity ?? null
    ) as Record<string, unknown> | null

    const rzpSubId =
      (typeof subEntity?.id === 'string' ? subEntity.id : null) ??
      (typeof invoiceEntity?.subscription_id === 'string' ? invoiceEntity.subscription_id : null)

    if (!rzpSubId) {
      return { handled: false, summary: 'Not a subscription event payload' }
    }

    const subscription = await this.prisma.ownerSubscription.findUnique({
      where: { razorpaySubscriptionId: rzpSubId },
      include: { plan: true },
    })

    if (!subscription) {
      return { handled: true, summary: `Unknown Razorpay subscription ${rzpSubId}; ignored safely` }
    }

    const now = new Date()

    if (eventType === 'subscription.authenticated' || eventType === 'subscription.activated') {
      if (subscription.status === SubscriptionStatus.CANCELLED) {
        return { handled: true, summary: 'Ignored out-of-order activation for already cancelled subscription' }
      }
      const nextStart =
        typeof subEntity?.current_start === 'number'
          ? new Date(subEntity.current_start * 1000)
          : subscription.currentPeriodStart
      const nextEnd =
        typeof subEntity?.current_end === 'number'
          ? new Date(subEntity.current_end * 1000)
          : subscription.currentPeriodEnd

      await this.prisma.ownerSubscription.update({
        where: { id: subscription.id },
        data: {
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: nextStart,
          currentPeriodEnd: nextEnd,
          gracePeriodEndsAt: null,
        },
      })
      this.realtimeService?.emitGrowthEvent({
        userId: subscription.ownerId,
        event: 'growth:subscription_activated',
        payload: { subscriptionId: subscription.id, status: SubscriptionStatus.ACTIVE },
      })
      return { handled: true, summary: `Subscription ${subscription.id} activated via ${eventType}` }
    }

    if (eventType === 'subscription.charged' || eventType === 'invoice.paid') {
      const paymentId = typeof paymentEntity?.id === 'string' ? paymentEntity.id : null
      const invoiceId = typeof invoiceEntity?.id === 'string' ? invoiceEntity.id : null
      const amountPaise =
        typeof paymentEntity?.amount === 'number'
          ? paymentEntity.amount
          : subscription.billingInterval === BillingInterval.ANNUAL
            ? subscription.plan.annualPricePaise
            : subscription.plan.monthlyPricePaise

      const nextStart =
        typeof subEntity?.current_start === 'number'
          ? new Date(subEntity.current_start * 1000)
          : now
      const nextEnd =
        typeof subEntity?.current_end === 'number'
          ? new Date(subEntity.current_end * 1000)
          : addBillingPeriod(nextStart, subscription.billingInterval)

      await this.prisma.$transaction(async (tx) => {
        // Deduplicate payment by razorpayPaymentId or razorpayInvoiceId
        const existingPayment = paymentId
          ? await tx.subscriptionPayment.findUnique({ where: { razorpayPaymentId: paymentId } })
          : invoiceId
            ? await tx.subscriptionPayment.findUnique({ where: { razorpayInvoiceId: invoiceId } })
            : null

        if (!existingPayment) {
          await tx.subscriptionPayment.create({
            data: {
              subscriptionId: subscription.id,
              ownerId: subscription.ownerId,
              billingPeriodStart: nextStart,
              billingPeriodEnd: nextEnd,
              amountPaise,
              currency: subscription.plan.currency,
              status: SubscriptionPaymentStatus.CAPTURED,
              razorpayPaymentId: paymentId,
              razorpayInvoiceId: invoiceId,
              signatureVerified: true,
              invoiceReference: generateInvoiceRef(),
              paidAt: now,
            },
          })
        }

        await tx.ownerSubscription.update({
          where: { id: subscription.id },
          data: {
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: nextStart,
            currentPeriodEnd: nextEnd,
            gracePeriodEndsAt: null,
          },
        })
      })

      this.realtimeService?.emitGrowthEvent({
        userId: subscription.ownerId,
        event: 'growth:subscription_renewed',
        payload: { subscriptionId: subscription.id, amountPaise, currentPeriodEnd: nextEnd.toISOString() },
      })
      return { handled: true, summary: `Subscription ${subscription.id} renewal captured (${paymentId ?? invoiceId ?? 'webhook'})` }
    }

    if (
      eventType === 'subscription.pending' ||
      eventType === 'subscription.halted' ||
      eventType === 'invoice.payment_failed'
    ) {
      const graceEnd = new Date(
        now.getTime() + subscription.plan.gracePeriodDays * 24 * 60 * 60 * 1000,
      )
      const failureReason =
        typeof paymentEntity?.error_description === 'string'
          ? paymentEntity.error_description
          : `Recurring billing failed (${eventType})`
      const paymentId = typeof paymentEntity?.id === 'string' ? paymentEntity.id : null
      const invoiceId = typeof invoiceEntity?.id === 'string' ? invoiceEntity.id : null

      await this.prisma.$transaction(async (tx) => {
        await tx.ownerSubscription.update({
          where: { id: subscription.id },
          data: {
            status: SubscriptionStatus.PAST_DUE,
            gracePeriodEndsAt: subscription.gracePeriodEndsAt ?? graceEnd,
          },
        })

        const existingPayment = paymentId
          ? await tx.subscriptionPayment.findUnique({ where: { razorpayPaymentId: paymentId } })
          : invoiceId
            ? await tx.subscriptionPayment.findUnique({ where: { razorpayInvoiceId: invoiceId } })
            : null

        if (!existingPayment) {
          await tx.subscriptionPayment.create({
            data: {
              subscriptionId: subscription.id,
              ownerId: subscription.ownerId,
              billingPeriodStart: subscription.currentPeriodStart,
              billingPeriodEnd: subscription.currentPeriodEnd,
              amountPaise:
                subscription.billingInterval === BillingInterval.ANNUAL
                  ? subscription.plan.annualPricePaise
                  : subscription.plan.monthlyPricePaise,
              currency: subscription.plan.currency,
              status: SubscriptionPaymentStatus.FAILED,
              razorpayPaymentId: paymentId,
              razorpayInvoiceId: invoiceId,
              invoiceReference: generateInvoiceRef(),
              failureReason,
            },
          })
        }
      })

      this.realtimeService?.emitGrowthEvent({
        userId: subscription.ownerId,
        event: 'growth:subscription_payment_failed',
        payload: {
          subscriptionId: subscription.id,
          gracePeriodEndsAt: graceEnd.toISOString(),
          reason: failureReason,
        },
      })
      if (this.emailService) {
        const ownerUser = await this.prisma.user.findUnique({
          where: { id: subscription.ownerId },
          select: {
            email: true,
            ownerProfile: { select: { subscriptionAlertsEnabled: true } },
          },
        })
        if (ownerUser && (ownerUser.ownerProfile?.subscriptionAlertsEnabled ?? true)) {
          await this.emailService.sendTrustOpsNotificationSafe({
            to: ownerUser.email,
            eventType: 'GROWTH_SUBSCRIPTION_PAYMENT_FAILED',
            dedupeKey: `sub-failed:${subscription.id}:${paymentId ?? invoiceId ?? now.toISOString().slice(0, 10)}`,
            details: {
              subject: 'Action Required: Parqorbit Owner Subscription Renewal Failed',
              heading: 'Subscription Payment Failed',
              summary: `Renewal for your ${subscription.plan.name} plan failed (${failureReason}). Your existing listings and confirmed bookings remain intact during your grace period until ${graceEnd.toISOString().slice(0, 10)}.`,
              reference: subscription.id.slice(0, 8).toUpperCase(),
              status: 'PAST_DUE',
            },
          })
        }
      }
      return { handled: true, summary: `Subscription ${subscription.id} moved to PAST_DUE (${eventType})` }
    }

    if (eventType === 'subscription.cancelled' || eventType === 'subscription.completed') {
      const nextStatus =
        eventType === 'subscription.cancelled'
          ? SubscriptionStatus.CANCELLED
          : SubscriptionStatus.EXPIRED
      await this.prisma.ownerSubscription.update({
        where: { id: subscription.id },
        data: {
          status: nextStatus,
          cancelledAt: eventType === 'subscription.cancelled' ? now : subscription.cancelledAt,
        },
      })
      return { handled: true, summary: `Subscription ${subscription.id} updated to ${nextStatus}` }
    }

    return { handled: false, summary: `Unhandled subscription event ${eventType}` }
  }

  /**
   * Periodic lifecycle sweeper:
   * - Ends TRIALING / cancelAtPeriodEnd subscriptions whose period has elapsed -> EXPIRED/CANCELLED
   * - Ends PAST_DUE subscriptions whose grace period has elapsed -> EXPIRED
   * Strictly non-destructive: existing listings and confirmed bookings are never deleted or cancelled.
   */
  async sweepExpiredSubscriptions(now = new Date()) {
    const [expiredTrials, expiredGrace, cancelledAtEnd] = await Promise.all([
      this.prisma.ownerSubscription.updateMany({
        where: {
          status: SubscriptionStatus.TRIALING,
          trialEndsAt: { lte: now },
        },
        data: { status: SubscriptionStatus.EXPIRED },
      }),
      this.prisma.ownerSubscription.updateMany({
        where: {
          status: SubscriptionStatus.PAST_DUE,
          gracePeriodEndsAt: { lte: now },
        },
        data: { status: SubscriptionStatus.EXPIRED },
      }),
      this.prisma.ownerSubscription.updateMany({
        where: {
          status: SubscriptionStatus.ACTIVE,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: { lte: now },
        },
        data: { status: SubscriptionStatus.CANCELLED, cancelledAt: now },
      }),
    ])

    return {
      expiredTrials: expiredTrials.count,
      expiredGrace: expiredGrace.count,
      cancelledAtEnd: cancelledAtEnd.count,
    }
  }

  // ============================================================================
  // ADMIN PLAN & SUBSCRIPTION MANAGEMENT
  // ============================================================================

  async adminListPlans() {
    const plans = await this.prisma.subscriptionPlan.findMany({
      orderBy: [{ isActive: 'desc' }, { monthlyPricePaise: 'asc' }],
      include: {
        _count: {
          select: {
            subscriptions: {
              where: { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
            },
          },
        },
      },
    })

    return plans.map((p) => ({
      ...serializeSubscriptionPlan(p),
      activeSubscribersCount: p._count.subscriptions,
    }))
  }

  async adminCreatePlan(
    adminUserId: string,
    input: {
      code: string
      name: string
      description?: string | null
      monthlyPricePaise: number
      annualPricePaise: number
      currency: string
      trialDays: number
      gracePeriodDays: number
      maxActiveListings?: number | null
      analyticsAccess: boolean
      advancedAiInsights: boolean
      promotionsAllowed: boolean
      maxActivePromotions: number
      featuredListingSlots: number
      commissionOverrideBps?: number | null
      razorpayMonthlyPlanId?: string | null
      razorpayAnnualPlanId?: string | null
      isActive: boolean
      effectiveFrom?: string
      effectiveUntil?: string | null
    },
  ) {
    const existing = await this.prisma.subscriptionPlan.findUnique({ where: { code: input.code } })
    if (existing) {
      throw new AppError(409, 'VALIDATION_ERROR', `Subscription plan code "${input.code}" already exists.`)
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const plan = await tx.subscriptionPlan.create({
        data: {
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          monthlyPricePaise: input.monthlyPricePaise,
          annualPricePaise: input.annualPricePaise,
          currency: input.currency,
          trialDays: input.trialDays,
          gracePeriodDays: input.gracePeriodDays,
          maxActiveListings: input.maxActiveListings ?? null,
          analyticsAccess: input.analyticsAccess,
          advancedAiInsights: input.advancedAiInsights,
          promotionsAllowed: input.promotionsAllowed,
          maxActivePromotions: input.maxActivePromotions,
          featuredListingSlots: input.featuredListingSlots,
          commissionOverrideBps: input.commissionOverrideBps ?? null,
          razorpayMonthlyPlanId: input.razorpayMonthlyPlanId ?? null,
          razorpayAnnualPlanId: input.razorpayAnnualPlanId ?? null,
          isActive: input.isActive,
          effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : new Date(),
          effectiveUntil: input.effectiveUntil ? new Date(input.effectiveUntil) : null,
          createdByAdminId: adminUserId,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'SUBSCRIPTION_PLAN_CREATED',
          entityType: 'SUBSCRIPTION_PLAN',
          entityId: plan.id,
          after: serializeSubscriptionPlan(plan),
        },
        tx,
      )

      return plan
    })

    return serializeSubscriptionPlan(created)
  }

  async adminUpdatePlan(
    adminUserId: string,
    planId: string,
    input: Partial<{
      name: string
      description: string | null
      monthlyPricePaise: number
      annualPricePaise: number
      trialDays: number
      gracePeriodDays: number
      maxActiveListings: number | null
      analyticsAccess: boolean
      advancedAiInsights: boolean
      promotionsAllowed: boolean
      maxActivePromotions: number
      featuredListingSlots: number
      commissionOverrideBps: number | null
      razorpayMonthlyPlanId: string | null
      razorpayAnnualPlanId: string | null
      isActive: boolean
      effectiveUntil: string | null
      reason: string
    }>,
  ) {
    const existing = await this.prisma.subscriptionPlan.findUnique({ where: { id: planId } })
    if (!existing) {
      throw new AppError(404, 'SUBSCRIPTION_PLAN_NOT_FOUND', 'Subscription plan not found.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const plan = await tx.subscriptionPlan.update({
        where: { id: planId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.monthlyPricePaise !== undefined
            ? { monthlyPricePaise: input.monthlyPricePaise }
            : {}),
          ...(input.annualPricePaise !== undefined ? { annualPricePaise: input.annualPricePaise } : {}),
          ...(input.trialDays !== undefined ? { trialDays: input.trialDays } : {}),
          ...(input.gracePeriodDays !== undefined ? { gracePeriodDays: input.gracePeriodDays } : {}),
          ...(input.maxActiveListings !== undefined
            ? { maxActiveListings: input.maxActiveListings }
            : {}),
          ...(input.analyticsAccess !== undefined ? { analyticsAccess: input.analyticsAccess } : {}),
          ...(input.advancedAiInsights !== undefined
            ? { advancedAiInsights: input.advancedAiInsights }
            : {}),
          ...(input.promotionsAllowed !== undefined
            ? { promotionsAllowed: input.promotionsAllowed }
            : {}),
          ...(input.maxActivePromotions !== undefined
            ? { maxActivePromotions: input.maxActivePromotions }
            : {}),
          ...(input.featuredListingSlots !== undefined
            ? { featuredListingSlots: input.featuredListingSlots }
            : {}),
          ...(input.commissionOverrideBps !== undefined
            ? { commissionOverrideBps: input.commissionOverrideBps }
            : {}),
          ...(input.razorpayMonthlyPlanId !== undefined
            ? { razorpayMonthlyPlanId: input.razorpayMonthlyPlanId }
            : {}),
          ...(input.razorpayAnnualPlanId !== undefined
            ? { razorpayAnnualPlanId: input.razorpayAnnualPlanId }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.effectiveUntil !== undefined
            ? { effectiveUntil: input.effectiveUntil ? new Date(input.effectiveUntil) : null }
            : {}),
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'SUBSCRIPTION_PLAN_UPDATED',
          entityType: 'SUBSCRIPTION_PLAN',
          entityId: plan.id,
          reason: input.reason,
          before: serializeSubscriptionPlan(existing),
          after: serializeSubscriptionPlan(plan),
        },
        tx,
      )

      return plan
    })

    return serializeSubscriptionPlan(updated)
  }

  async adminListSubscriptions(query: {
    status?: SubscriptionStatus
    planId?: string
    page: number
    limit: number
  }) {
    const where: Prisma.OwnerSubscriptionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
    }
    const skip = (query.page - 1) * query.limit

    const [items, total] = await Promise.all([
      this.prisma.ownerSubscription.findMany({
        where,
        include: {
          plan: true,
          owner: { select: { id: true, email: true, ownerProfile: { select: { businessName: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.ownerSubscription.count({ where }),
    ])

    return {
      subscriptions: items.map((s) => ({
        ...serializeOwnerSubscription(s),
        ownerEmail: s.owner.email,
        ownerBusinessName: s.owner.ownerProfile?.businessName ?? null,
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }
}
