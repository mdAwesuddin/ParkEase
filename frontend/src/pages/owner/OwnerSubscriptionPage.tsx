import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, CreditCard, Crown, History, Layers } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  SubscriptionBillingHistory,
  SubscriptionPlanCard,
  SubscriptionStatusBadge,
} from '@/features/growth/components/SubscriptionComponents'
import {
  useCancelOwnerSubscriptionMutation,
  useCheckoutOwnerSubscriptionMutation,
  useGetOwnerSubscriptionHistoryQuery,
  useGetOwnerSubscriptionQuery,
  useGetSubscriptionPlansQuery,
} from '@/features/growth/growthApi'
import {
  formatInrPaise,
  type BillingInterval,
  type SubscriptionPlanDto,
} from '@/features/growth/growthTypes'

export function OwnerSubscriptionPage() {
  const location = useLocation()
  const initialTab = location.pathname.endsWith('/plans')
    ? 'plans'
    : location.pathname.endsWith('/history') || location.pathname.endsWith('/billing')
      ? 'history'
      : 'overview'

  const [tab, setTab] = useState<'overview' | 'plans' | 'history'>(initialTab)
  const [interval, setInterval] = useState<BillingInterval>('MONTHLY')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pendingCheckout, setPendingCheckout] = useState<{
    subscriptionId: string
    invoiceReference: string
    amountPaise: number
    currency: string
    razorpaySubscriptionId: string | null
    razorpayOrderId: string | null
    shortUrl: string | null
  } | null>(null)

  const { data: portal, isLoading } = useGetOwnerSubscriptionQuery()
  const { data: plansData } = useGetSubscriptionPlansQuery()
  const { data: historyData } = useGetOwnerSubscriptionHistoryQuery({ page: 1, limit: 25 })

  const [checkoutSub, { isLoading: isCheckingOut }] = useCheckoutOwnerSubscriptionMutation()
  const [cancelSub, { isLoading: isCancelling }] = useCancelOwnerSubscriptionMutation()

  const plans = plansData?.plans ?? []
  const currentSub = portal?.subscription ?? null

  const handleSelectPlan = async (plan: SubscriptionPlanDto) => {
    setErrorMsg(null)
    setFeedback(null)
    setPendingCheckout(null)
    try {
      const res = await checkoutSub({ planId: plan.id, billingInterval: interval }).unwrap()
      if (!res.requiresPayment) {
        setFeedback(
          res.mode === 'TRIAL_ACTIVATED'
            ? `Your ${plan.name} trial has been activated.`
            : `Your ${plan.name} plan is now active.`,
        )
        setTab('overview')
      } else if (res.checkout) {
        setPendingCheckout(res.checkout)
        setFeedback(
          `Billing invoice ${res.checkout.invoiceReference} created. Complete verified Razorpay checkout to activate ${plan.name}.`,
        )
      }
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleCancelRenewal = async () => {
    setErrorMsg(null)
    setFeedback(null)
    try {
      await cancelSub({
        cancelAtPeriodEnd: true,
        reason: 'Owner requested cancellation at end of current billing cycle',
      }).unwrap()
      setFeedback('Auto-renewal cancelled. Your existing entitlements remain active until period end.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />

      <main className="flex-1 container py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <Badge variant="teal">
              <Crown className="h-3.5 w-3.5 mr-1" />
              Owner Subscription &amp; Billing
            </Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Subscription Plan &amp; Entitlements
            </h1>
            <p className="text-sm text-slate-600">
              Manage your Parqorbit owner plan, monitor listing &amp; promotion usage, and view
              billing invoices.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={tab === 'overview' ? 'navy' : 'outline'}
              asChild
              onClick={() => setTab('overview')}
            >
              <Link to="/owner/subscription">
                <Layers className="h-3.5 w-3.5 text-brand-teal" />
                Current Plan
              </Link>
            </Button>
            <Button
              size="sm"
              variant={tab === 'plans' ? 'navy' : 'outline'}
              asChild
              onClick={() => setTab('plans')}
            >
              <Link to="/owner/subscription/plans">
                <Crown className="h-3.5 w-3.5 text-brand-teal" />
                Compare Plans ({plans.length})
              </Link>
            </Button>
            <Button
              size="sm"
              variant={tab === 'history' ? 'navy' : 'outline'}
              asChild
              onClick={() => setTab('history')}
            >
              <Link to="/owner/subscription/history">
                <History className="h-3.5 w-3.5 text-brand-teal" />
                Billing History
              </Link>
            </Button>
          </div>
        </div>

        {feedback && (
          <div className="rounded-2xl border border-brand-teal/40 bg-brand-teal-soft/50 p-4 text-xs font-semibold text-brand-navy flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        {pendingCheckout && (
          <Card className="border-amber-300 bg-amber-50/70">
            <CardContent className="p-5 space-y-2 text-xs text-amber-950">
              <p className="font-heading text-sm font-bold flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-amber-700" />
                Pending Razorpay Subscription Verification ({pendingCheckout.invoiceReference})
              </p>
              <p>
                Amount due: <strong>{formatInrPaise(pendingCheckout.amountPaise, pendingCheckout.currency)}</strong>.
                Subscriptions are never activated until payment is verified on the backend via HMAC
                signature or Razorpay webhook.
              </p>
              {pendingCheckout.shortUrl && (
                <a
                  href={pendingCheckout.shortUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block font-bold text-brand-teal underline"
                >
                  Open Razorpay Authorization Link
                </a>
              )}
            </CardContent>
          </Card>
        )}

        {isLoading ? (
          <p className="text-sm text-slate-500 py-8 text-center">Loading subscription status…</p>
        ) : (
          <>
            {tab === 'overview' && (
              <div className="grid lg:grid-cols-3 gap-5">
                <Card className="lg:col-span-2 border-slate-200">
                  <CardContent className="p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                          Active Subscription
                        </p>
                        <h2 className="font-heading text-2xl font-extrabold text-brand-navy mt-0.5">
                          {currentSub?.plan?.name ?? 'Standard Marketplace Access (No Active Plan)'}
                        </h2>
                      </div>
                      {currentSub && <SubscriptionStatusBadge status={currentSub.status} />}
                    </div>

                    {currentSub ? (
                      <div className="grid sm:grid-cols-3 gap-3 text-xs bg-surface-soft rounded-2xl p-4">
                        <div>
                          <p className="text-slate-500">Billing Cycle</p>
                          <p className="font-bold text-brand-navy mt-0.5">
                            {currentSub.billingInterval}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Current Period End</p>
                          <p className="font-bold text-brand-navy mt-0.5">
                            {new Date(currentSub.currentPeriodEnd).toLocaleDateString('en-IN')}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Renewal Status</p>
                          <p className="font-bold text-brand-navy mt-0.5">
                            {currentSub.cancelAtPeriodEnd ? 'Cancels at period end' : 'Auto-renew'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600">
                        Choose an owner subscription plan to unlock higher listing quotas,
                        promotional campaign tools, and featured visibility entitlements.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2">
                      <Button variant="navy" size="sm" onClick={() => setTab('plans')}>
                        {currentSub ? 'Change or Upgrade Plan' : 'Browse Subscription Plans'}
                      </Button>
                      {currentSub &&
                        !currentSub.cancelAtPeriodEnd &&
                        (currentSub.status === 'ACTIVE' || currentSub.status === 'TRIALING') && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isCancelling}
                            onClick={() => void handleCancelRenewal()}
                          >
                            Cancel Renewal at Period End
                          </Button>
                        )}
                    </div>
                  </CardContent>
                </Card>

                <Card className="border-slate-200">
                  <CardContent className="p-6 space-y-4">
                    <h3 className="font-heading text-sm font-bold text-brand-navy">
                      Current Entitlement Usage
                    </h3>
                    <div className="space-y-3 text-xs">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Active / Submitted Listings</span>
                        <span className="font-bold text-brand-navy tabular-nums">
                          {portal?.usage.activeListingsCount ?? 0} /{' '}
                          {portal?.entitlements?.maxActiveListings ?? '∞'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Active Promotions</span>
                        <span className="font-bold text-brand-navy tabular-nums">
                          {portal?.usage.activePromotionsCount ?? 0} /{' '}
                          {portal?.entitlements?.promotionsAllowed
                            ? portal.entitlements.maxActivePromotions || '∞'
                            : 0}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Featured Slots Used</span>
                        <span className="font-bold text-brand-navy tabular-nums">
                          {portal?.usage.activeFeaturedEntitlementCount ?? 0} /{' '}
                          {portal?.entitlements?.featuredListingSlots ?? 0}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-3">
                      Non-destructive billing guarantee: if a subscription expires, existing
                      approved listings and confirmed customer bookings are never deleted.
                    </p>
                  </CardContent>
                </Card>
              </div>
            )}

            {tab === 'plans' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-3">
                  <p className="text-xs text-slate-600">
                    All subscription plans and commercial pricing are configured by Parqorbit
                    administrators.
                  </p>
                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => setInterval('MONTHLY')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        interval === 'MONTHLY'
                          ? 'bg-brand-navy text-white'
                          : 'text-slate-600 hover:text-brand-navy'
                      }`}
                    >
                      Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setInterval('ANNUAL')}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                        interval === 'ANNUAL'
                          ? 'bg-brand-navy text-white'
                          : 'text-slate-600 hover:text-brand-navy'
                      }`}
                    >
                      Annual
                    </button>
                  </div>
                </div>

                {plans.length === 0 ? (
                  <Card className="border-slate-200">
                    <CardContent className="p-8 text-center text-xs text-slate-500">
                      No owner subscription plans are currently published by platform administrators.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {plans.map((plan) => (
                      <SubscriptionPlanCard
                        key={plan.id}
                        plan={plan}
                        billingInterval={interval}
                        isCurrentPlan={
                          currentSub?.planId === plan.id &&
                          currentSub?.billingInterval === interval &&
                          (currentSub.status === 'ACTIVE' || currentSub.status === 'TRIALING')
                        }
                        isSubmitting={isCheckingOut}
                        onSelect={(p) => void handleSelectPlan(p)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'history' && (
              <SubscriptionBillingHistory
                payments={historyData?.payments ?? portal?.recentPayments ?? []}
              />
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  )
}
