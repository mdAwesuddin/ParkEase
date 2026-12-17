import { CheckCircle2, CreditCard, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  formatInrPaise,
  type BillingInterval,
  type SubscriptionPaymentDto,
  type SubscriptionPlanDto,
  type SubscriptionStatus,
} from '../growthTypes'

export function SubscriptionStatusBadge({ status }: { status: SubscriptionStatus }) {
  const variant =
    status === 'ACTIVE' || status === 'TRIALING'
      ? 'teal'
      : status === 'PAST_DUE'
        ? 'amber'
        : 'neutral'
  return <Badge variant={variant}>{status.replace('_', ' ')}</Badge>
}

export function SubscriptionPlanCard({
  plan,
  billingInterval,
  isCurrentPlan,
  isSubmitting,
  onSelect,
}: {
  plan: SubscriptionPlanDto
  billingInterval: BillingInterval
  isCurrentPlan: boolean
  isSubmitting?: boolean
  onSelect: (plan: SubscriptionPlanDto) => void
}) {
  const pricePaise =
    billingInterval === 'ANNUAL' ? plan.annualPricePaise : plan.monthlyPricePaise

  return (
    <Card
      className={`border ${
        isCurrentPlan ? 'border-brand-teal ring-2 ring-brand-teal/20' : 'border-slate-200'
      } flex flex-col justify-between`}
    >
      <CardContent className="p-5 space-y-4 flex-1 flex flex-col justify-between">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-heading text-lg font-extrabold text-brand-navy">{plan.name}</h3>
              <p className="text-[11px] font-mono text-slate-400">{plan.code}</p>
            </div>
            {isCurrentPlan && <Badge variant="teal">Current Plan</Badge>}
          </div>

          {plan.description && <p className="text-xs text-slate-600">{plan.description}</p>}

          <div className="pt-1">
            <p className="font-heading text-3xl font-extrabold text-brand-navy tabular-nums">
              {pricePaise === 0 ? 'Free' : formatInrPaise(pricePaise, plan.currency)}
              {pricePaise > 0 && (
                <span className="text-xs font-medium text-slate-500">
                  {' '}
                  / {billingInterval === 'ANNUAL' ? 'year' : 'month'}
                </span>
              )}
            </p>
            {plan.trialDays > 0 && (
              <p className="text-[11px] font-semibold text-brand-teal mt-0.5">
                Includes {plan.trialDays}-day trial period
              </p>
            )}
          </div>

          <ul className="space-y-2 text-xs text-slate-700 pt-2 border-t border-slate-100">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-teal shrink-0" />
              {plan.maxActiveListings
                ? `Up to ${plan.maxActiveListings} active listings`
                : 'Unlimited active listings'}
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-teal shrink-0" />
              {plan.promotionsAllowed
                ? `Owner promotional campaigns (${plan.maxActivePromotions || 'Unlimited'} active)`
                : 'Standard listing pricing only'}
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-brand-teal shrink-0" />
              {plan.featuredListingSlots > 0
                ? `${plan.featuredListingSlots} featured listing slot(s) included`
                : 'Pay-as-you-go featured placements'}
            </li>
            <li className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-brand-teal shrink-0" />
              {plan.advancedAiInsights ? 'Advanced AI demand & pricing insights' : 'Standard owner analytics'}
            </li>
          </ul>
        </div>

        <Button
          variant={isCurrentPlan ? 'outline' : 'navy'}
          className="w-full mt-4"
          disabled={isCurrentPlan || isSubmitting}
          onClick={() => onSelect(plan)}
        >
          {isCurrentPlan
            ? 'Active Plan'
            : pricePaise === 0
              ? 'Switch to Free Plan'
              : plan.trialDays > 0
                ? `Start ${plan.trialDays}-Day Trial`
                : 'Subscribe / Upgrade'}
        </Button>
      </CardContent>
    </Card>
  )
}

export function SubscriptionBillingHistory({
  payments,
}: {
  payments: SubscriptionPaymentDto[]
}) {
  return (
    <Card className="border-slate-200">
      <CardContent className="p-5 space-y-3">
        <h3 className="font-heading text-sm font-bold text-brand-navy flex items-center gap-2">
          <CreditCard className="h-4 w-4 text-brand-teal" />
          Subscription Invoices &amp; Payment History
        </h3>
        {payments.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            No subscription billing records yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="py-2 pr-3 font-semibold">Invoice Ref</th>
                  <th className="py-2 pr-3 font-semibold">Plan</th>
                  <th className="py-2 pr-3 font-semibold">Billing Period</th>
                  <th className="py-2 pr-3 font-semibold">Amount</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-brand-navy">
                      {p.invoiceReference}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{p.planName ?? '—'}</td>
                    <td className="py-2.5 pr-3 text-slate-500">
                      {new Date(p.billingPeriodStart).toLocaleDateString('en-IN')} –{' '}
                      {new Date(p.billingPeriodEnd).toLocaleDateString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-3 font-bold text-brand-navy tabular-nums">
                      {formatInrPaise(p.amountPaise, p.currency)}
                    </td>
                    <td className="py-2.5">
                      <Badge
                        variant={
                          p.status === 'CAPTURED'
                            ? 'teal'
                            : p.status === 'FAILED'
                              ? 'amber'
                              : 'neutral'
                        }
                      >
                        {p.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
