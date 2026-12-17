import { useState } from 'react'
import { Award, Check, Copy, Gift, Info, Share2, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  formatInrPaise,
  type CustomerLoyaltySummaryDto,
  type CustomerReferralDashboardDto,
  type LoyaltyTransactionDto,
} from '../growthTypes'

export function ReferralCodeDisplay({
  code,
  shareUrl,
}: {
  code: string
  shareUrl: string
}) {
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null)

  const copyText = (text: string, field: 'code' | 'link') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {})
    }
    setCopiedField(field)
    window.setTimeout(() => setCopiedField(null), 1800)
  }

  return (
    <div className="rounded-2xl border border-brand-teal/30 bg-brand-teal-soft/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-teal">
            Your Personal Referral Code
          </p>
          <p
            data-testid="my-referral-code"
            className="font-mono text-2xl font-extrabold text-brand-navy tracking-wider mt-0.5"
          >
            {code}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => copyText(code, 'code')}
            className="bg-white"
          >
            {copiedField === 'code' ? <Check className="h-3.5 w-3.5 text-brand-teal" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedField === 'code' ? 'Code Copied' : 'Copy Code'}
          </Button>
          <Button size="sm" variant="navy" onClick={() => copyText(shareUrl, 'link')}>
            {copiedField === 'link' ? <Check className="h-3.5 w-3.5 text-brand-teal" /> : <Share2 className="h-3.5 w-3.5 text-brand-teal" />}
            {copiedField === 'link' ? 'Link Copied' : 'Copy Invite Link'}
          </Button>
        </div>
      </div>
      <p className="text-xs text-slate-600 break-all">
        Share link: <span className="font-mono text-brand-navy">{shareUrl}</span>
      </p>
    </div>
  )
}

export function ReferralDashboard({ data }: { data: CustomerReferralDashboardDto }) {
  return (
    <div className="space-y-5">
      {!data.program.isActive && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <Info className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            The Parqorbit referral campaign is currently paused or awaiting activation by an administrator.
            Your referral code is ready to share once active.
          </p>
        </div>
      )}

      <ReferralCodeDisplay code={data.referralCode} shareUrl={data.shareUrl} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Invited Drivers
            </p>
            <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1 tabular-nums">
              {data.stats.totalSignups}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Qualified Bookings
            </p>
            <p className="font-heading text-2xl font-extrabold text-brand-teal mt-1 tabular-nums">
              {data.stats.totalQualified}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Reward Points Earned
            </p>
            <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1 tabular-nums">
              {data.stats.totalPointsEarned}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Remaining Invites
            </p>
            <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1 tabular-nums">
              {data.stats.remainingQuota}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-slate-200">
        <CardContent className="p-5 space-y-3">
          <h3 className="font-heading text-sm font-bold text-brand-navy flex items-center gap-2">
            <Gift className="h-4 w-4 text-brand-teal" />
            How Referral Rewards Work
          </h3>
          <div className="grid sm:grid-cols-3 gap-3 text-xs text-slate-600">
            <div className="rounded-xl bg-surface-soft p-3">
              <p className="font-bold text-brand-navy">1. Share Your Link</p>
              <p className="mt-1">Invite new drivers using your unique referral code or invite URL.</p>
            </div>
            <div className="rounded-xl bg-surface-soft p-3">
              <p className="font-bold text-brand-navy">2. Qualifying Booking</p>
              <p className="mt-1">
                Rewards unlock only after the invited driver completes a{' '}
                {data.program.requirePaidBooking ? 'paid ' : ''}
                {data.program.qualifyingBookingStatus.toLowerCase()} booking
                {data.program.minQualifyingBookingPaise > 0
                  ? ` of at least ${formatInrPaise(data.program.minQualifyingBookingPaise)}`
                  : ''}
                .
              </p>
            </div>
            <div className="rounded-xl bg-surface-soft p-3">
              <p className="font-bold text-brand-navy">3. Both Parties Earn</p>
              <p className="mt-1">
                You receive {data.program.referrerRewardValue} loyalty points and your friend receives{' '}
                {data.program.referredRewardValue} loyalty points.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200">
        <CardContent className="p-5 space-y-3">
          <h3 className="font-heading text-sm font-bold text-brand-navy flex items-center gap-2">
            <Users className="h-4 w-4 text-brand-teal" />
            Referral History
          </h3>
          {data.recentReferrals.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              No referrals recorded yet. Share your link to start earning rewards.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentReferrals.map((r) => (
                <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-brand-navy">{r.referredEmailMasked}</p>
                    <p className="text-[11px] text-slate-500">
                      Joined {new Date(r.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={r.status === 'REWARDED' ? 'teal' : 'neutral'}>
                      {r.status}
                    </Badge>
                    {r.status === 'REWARDED' && (
                      <span className="font-bold text-brand-teal">
                        +{r.referrerRewardValue} pts
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export function LoyaltyBalanceCard({ data }: { data: CustomerLoyaltySummaryDto }) {
  return (
    <Card className="border-slate-200 bg-gradient-to-br from-brand-navy to-slate-900 text-white shadow-md">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-teal">
              Parqorbit Loyalty Rewards
            </p>
            <p
              data-testid="loyalty-points-balance"
              className="font-heading text-4xl font-extrabold mt-1 tabular-nums"
            >
              {data.account.pointsBalance.toLocaleString('en-IN')}{' '}
              <span className="text-base font-semibold text-slate-300">points</span>
            </p>
          </div>
          <Badge variant="teal" className="text-xs px-3 py-1">
            <Award className="h-3.5 w-3.5 mr-1" />
            {data.account.currentTier}
          </Badge>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs border-t border-white/10 pt-3">
          <div>
            <p className="text-slate-400">Lifetime Earned</p>
            <p className="font-bold text-white tabular-nums">
              {data.account.lifetimeEarnedPoints.toLocaleString('en-IN')} pts
            </p>
          </div>
          <div>
            <p className="text-slate-400">Lifetime Redeemed</p>
            <p className="font-bold text-white tabular-nums">
              {data.account.lifetimeRedeemedPoints.toLocaleString('en-IN')} pts
            </p>
          </div>
          <div>
            <p className="text-slate-400">Booking Discount Value</p>
            <p className="font-bold text-brand-teal tabular-nums">
              {data.program.isActive
                ? formatInrPaise(data.account.estimatedRedemptionValuePaise)
                : 'Program Inactive'}
            </p>
          </div>
        </div>

        {data.account.nextTier && (
          <p className="text-xs text-slate-300">
            Earn <span className="font-bold text-white">{data.account.nextTier.pointsNeeded}</span>{' '}
            more points to reach <span className="font-bold text-brand-teal">{data.account.nextTier.name}</span>.
          </p>
        )}

        <p className="text-[11px] text-slate-400 border-t border-white/10 pt-2.5">
          {data.account.nonCashNotice}
        </p>
      </CardContent>
    </Card>
  )
}

export function LoyaltyTransactionList({
  transactions,
}: {
  transactions: LoyaltyTransactionDto[]
}) {
  if (transactions.length === 0) {
    return (
      <Card className="border-slate-200">
        <CardContent className="p-6 text-center text-xs text-slate-500">
          No loyalty transactions yet. Complete eligible paid bookings to earn promotional points.
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-slate-200">
      <CardContent className="p-5">
        <h3 className="font-heading text-sm font-bold text-brand-navy mb-3">
          Points Ledger History
        </h3>
        <div className="divide-y divide-slate-100">
          {transactions.map((tx) => {
            const positive = tx.pointsDelta > 0
            return (
              <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-brand-navy truncate">{tx.description}</p>
                  <p className="text-[11px] text-slate-500">
                    {new Date(tx.createdAt).toLocaleString('en-IN')} · {tx.type}
                    {tx.expiresAt ? ` · Expires ${new Date(tx.expiresAt).toLocaleDateString('en-IN')}` : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p
                    className={`font-bold tabular-nums ${
                      positive ? 'text-brand-teal' : 'text-amber-700'
                    }`}
                  >
                    {positive ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                  </p>
                  <p className="text-[11px] text-slate-400 tabular-nums">
                    Bal: {tx.balanceAfter}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
