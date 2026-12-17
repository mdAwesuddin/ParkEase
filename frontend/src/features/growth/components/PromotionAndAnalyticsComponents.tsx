import { useState, type FormEvent } from 'react'
import { BarChart3, Eye, Megaphone, MousePointerClick, Sparkles, Tag } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  formatInrPaise,
  type FeaturedListingDto,
  type GrowthCampaignDto,
  type GrowthCampaignType,
  type OwnerPromotionDto,
} from '../growthTypes'

export function PromotionCard({
  promotion,
  actions,
}: {
  promotion: OwnerPromotionDto
  actions?: React.ReactNode
}) {
  const discountLabel =
    promotion.discountType === 'PERCENTAGE'
      ? `${(promotion.discountValue / 100).toFixed(0)}% OFF`
      : `${formatInrPaise(promotion.discountValue)} OFF`

  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm font-bold text-brand-navy">{promotion.name}</h3>
            {promotion.description && (
              <p className="text-xs text-slate-600 mt-0.5">{promotion.description}</p>
            )}
          </div>
          <Badge
            variant={
              promotion.status === 'ACTIVE'
                ? 'teal'
                : promotion.status === 'DISABLED_BY_ADMIN'
                  ? 'amber'
                  : 'neutral'
            }
          >
            {promotion.status}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="teal">
            <Tag className="h-3 w-3 mr-1" />
            {discountLabel}
          </Badge>
          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
            Uses: {promotion.currentUsage}
            {promotion.usageLimit ? ` / ${promotion.usageLimit}` : ''}
          </span>
          {promotion.budgetCapPaise && (
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
              Budget: {formatInrPaise(promotion.budgetSpentPaise)} /{' '}
              {formatInrPaise(promotion.budgetCapPaise)}
            </span>
          )}
        </div>

        <p className="text-[11px] text-slate-500">
          {new Date(promotion.startsAt).toLocaleDateString('en-IN')} –{' '}
          {new Date(promotion.endsAt).toLocaleDateString('en-IN')} · Min duration{' '}
          {promotion.minBookingDurationMinutes}m
        </p>

        {promotion.adminDisabledReason && (
          <p className="text-[11px] text-red-600 bg-red-50 rounded-lg px-2.5 py-1.5">
            Admin note: {promotion.adminDisabledReason}
          </p>
        )}

        {actions && <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">{actions}</div>}
      </CardContent>
    </Card>
  )
}

export function FeaturedListingCard({
  item,
  actions,
}: {
  item: FeaturedListingDto
  actions?: React.ReactNode
}) {
  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Badge variant="teal" className="text-[10px]">
                <Sparkles className="h-3 w-3 mr-1" />
                {item.disclosureLabel}
              </Badge>
              <span className="text-[11px] text-slate-500">{item.placementType}</span>
            </div>
            <h3 className="font-heading text-sm font-bold text-brand-navy mt-1">
              {item.listingTitle ?? item.listingId}
            </h3>
            <p className="text-[11px] text-slate-500">
              {item.packageName} · {item.targetCity || item.listingCity || 'All cities'}
            </p>
          </div>
          <Badge variant={item.status === 'ACTIVE' ? 'teal' : 'neutral'}>{item.status}</Badge>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center rounded-xl bg-surface-soft p-2.5 text-xs">
          <div>
            <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
              <Eye className="h-3 w-3" /> Impressions
            </p>
            <p className="font-bold text-brand-navy tabular-nums">{item.impressionsCount}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
              <MousePointerClick className="h-3 w-3" /> Clicks
            </p>
            <p className="font-bold text-brand-navy tabular-nums">{item.clicksCount}</p>
          </div>
          <div>
            <p className="text-[10px] text-slate-500">CTR</p>
            <p className="font-bold text-brand-teal tabular-nums">{item.ctrPercent}%</p>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>
            {new Date(item.startsAt).toLocaleDateString('en-IN')} –{' '}
            {new Date(item.endsAt).toLocaleDateString('en-IN')}
          </span>
          <span className="font-semibold text-brand-navy">
            {item.fundedBySubscriptionEntitlement
              ? 'Plan Entitlement'
              : formatInrPaise(item.amountPaise, item.currency)}
          </span>
        </div>

        {actions && <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">{actions}</div>}
      </CardContent>
    </Card>
  )
}

export function CampaignPerformanceCard({
  campaign,
  onTransition,
  isBusy,
}: {
  campaign: GrowthCampaignDto
  onTransition?: (id: string, status: 'ACTIVE' | 'PAUSED' | 'ENDED', notify?: boolean) => void
  isBusy?: boolean
}) {
  return (
    <Card className="border-slate-200">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-brand-teal" />
              <h3 className="font-heading text-sm font-bold text-brand-navy">{campaign.name}</h3>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {campaign.campaignType} · {new Date(campaign.startsAt).toLocaleDateString('en-IN')} –{' '}
              {new Date(campaign.endsAt).toLocaleDateString('en-IN')}
            </p>
          </div>
          <Badge variant={campaign.status === 'ACTIVE' ? 'teal' : 'neutral'}>
            {campaign.status}
          </Badge>
        </div>

        {campaign.description && <p className="text-xs text-slate-600">{campaign.description}</p>}

        {campaign.budgetCapPaise > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-slate-600">
              <span>Budget Consumed</span>
              <span className="font-semibold tabular-nums">
                {formatInrPaise(campaign.budgetSpentPaise)} /{' '}
                {formatInrPaise(campaign.budgetCapPaise)} ({campaign.budgetUtilizationPercent}%)
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-brand-teal transition-all"
                style={{ width: `${Math.min(100, campaign.budgetUtilizationPercent)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Redemptions: {campaign.redemptionsCount}</span>
          {campaign.linkedCoupon && (
            <span className="font-mono font-bold text-brand-teal">
              Coupon: {campaign.linkedCoupon.code}
            </span>
          )}
        </div>

        {onTransition && campaign.status !== 'ENDED' && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
            {campaign.status !== 'ACTIVE' && (
              <Button
                size="sm"
                variant="navy"
                disabled={isBusy}
                onClick={() => onTransition(campaign.id, 'ACTIVE', false)}
              >
                Activate
              </Button>
            )}
            {campaign.status === 'ACTIVE' && (
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => onTransition(campaign.id, 'PAUSED')}
              >
                Pause
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-red-600 hover:bg-red-50"
              disabled={isBusy}
              onClick={() => onTransition(campaign.id, 'ENDED')}
            >
              End Campaign
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function CampaignEditor({
  onSubmit,
  isSubmitting,
}: {
  onSubmit: (payload: Record<string, unknown>) => Promise<void> | void
  isSubmitting?: boolean
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [campaignType, setCampaignType] = useState<GrowthCampaignType>('COUPON')
  const [budgetInr, setBudgetInr] = useState('5000')
  const [days, setDays] = useState('30')

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const now = new Date()
    const end = new Date(now.getTime() + Math.max(1, Number(days) || 30) * 24 * 60 * 60 * 1000)
    await onSubmit({
      name: name.trim(),
      description: description.trim() || null,
      campaignType,
      startsAt: now.toISOString(),
      endsAt: end.toISOString(),
      budgetCapPaise: Math.max(0, Math.round(Number(budgetInr) * 100)),
      targetAudience: { roles: ['CUSTOMER'] },
    })
    setName('')
    setDescription('')
  }

  return (
    <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
      <div className="space-y-1">
        <Label htmlFor="camp-name" className="text-xs">Campaign Name *</Label>
        <Input
          id="camp-name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Monsoon Commuter Offer"
          className="h-9 text-xs"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="camp-type" className="text-xs">Type</Label>
        <select
          id="camp-type"
          value={campaignType}
          onChange={(e) => setCampaignType(e.target.value as GrowthCampaignType)}
          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
        >
          <option value="COUPON">Coupon Campaign</option>
          <option value="REFERRAL">Referral Campaign</option>
          <option value="LOYALTY">Loyalty Campaign</option>
          <option value="FEATURED_LISTING">Featured Listing</option>
          <option value="OWNER_PROMOTION">Owner Promotion</option>
          <option value="RETENTION_EMAIL">Retention Email</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="camp-budget" className="text-xs">Budget Cap (INR)</Label>
        <Input
          id="camp-budget"
          type="number"
          min="0"
          value={budgetInr}
          onChange={(e) => setBudgetInr(e.target.value)}
          className="h-9 text-xs"
        />
      </div>
      <div className="flex gap-2">
        <div className="w-20 space-y-1">
          <Label htmlFor="camp-days" className="text-xs">Days</Label>
          <Input
            id="camp-days"
            type="number"
            min="1"
            max="365"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <Button type="submit" variant="navy" className="h-9 flex-1 mt-auto text-xs" disabled={isSubmitting}>
          Create Draft
        </Button>
      </div>
    </form>
  )
}

export function GrowthMetricCard({
  label,
  value,
  subtext,
  accent = false,
}: {
  label: string
  value: string | number
  subtext?: string
  accent?: boolean
}) {
  return (
    <Card className="border-slate-200">
      <CardContent className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
        <p
          className={`font-heading text-2xl font-extrabold mt-1 tabular-nums ${
            accent ? 'text-brand-teal' : 'text-brand-navy'
          }`}
        >
          {value}
        </p>
        {subtext && <p className="text-[11px] text-slate-500 mt-0.5">{subtext}</p>}
      </CardContent>
    </Card>
  )
}

export function RevenueBreakdownChart({
  items,
}: {
  items: Array<{ label: string; amountPaise: number; colorClass: string }>
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.amountPaise))

  return (
    <Card className="border-slate-200">
      <CardContent className="p-5 space-y-4">
        <h3 className="font-heading text-sm font-bold text-brand-navy flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-brand-teal" />
          Captured Revenue &amp; Financial Breakdown
        </h3>
        <div className="space-y-3">
          {items.map((item) => {
            const widthPct = Math.max(item.amountPaise > 0 ? 4 : 0, Math.round((item.amountPaise / maxVal) * 100))
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{item.label}</span>
                  <span className="font-bold text-brand-navy tabular-nums">
                    {formatInrPaise(item.amountPaise)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${item.colorClass}`}
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}
