import { useState, type FormEvent } from 'react'
import { AlertTriangle, CheckCircle2, Crown, Percent, Sparkles } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { SubscriptionStatusBadge } from '@/features/growth/components/SubscriptionComponents'
import {
  useCreateAdminFeaturedPackageMutation,
  useCreateAdminScopedCommissionMutation,
  useCreateAdminSubscriptionPlanMutation,
  useGetAdminFeaturedPackagesQuery,
  useGetAdminScopedCommissionsQuery,
  useGetAdminSubscriptionPlansQuery,
  useGetAdminSubscriptionsQuery,
  useToggleAdminScopedCommissionMutation,
  useUpdateAdminFeaturedPackageMutation,
  useUpdateAdminSubscriptionPlanMutation,
} from '@/features/growth/growthApi'
import { formatInrPaise, type FeaturedPlacementType } from '@/features/growth/growthTypes'

export function AdminMonetizationPage() {
  const [tab, setTab] = useState<'commissions' | 'plans' | 'packages'>('commissions')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Commission form
  const [commName, setCommName] = useState('')
  const [commPct, setCommPct] = useState('0')
  const [commFixedInr, setCommFixedInr] = useState('0')
  const [commNotes, setCommNotes] = useState('')

  // Plan form
  const [planCode, setPlanCode] = useState('')
  const [planName, setPlanName] = useState('')
  const [monthlyInr, setMonthlyInr] = useState('0')
  const [annualInr, setAnnualInr] = useState('0')
  const [trialDays, setTrialDays] = useState('0')
  const [maxListings, setMaxListings] = useState('5')
  const [featuredSlots, setFeaturedSlots] = useState('0')
  const [promosAllowed, setPromosAllowed] = useState(true)

  // Featured package form
  const [pkgCode, setPkgCode] = useState('')
  const [pkgName, setPkgName] = useState('')
  const [pkgPlacement, setPkgPlacement] = useState<FeaturedPlacementType>('SEARCH_TOP')
  const [pkgDays, setPkgDays] = useState('7')
  const [pkgPriceInr, setPkgPriceInr] = useState('0')

  const { data: commData } = useGetAdminScopedCommissionsQuery()
  const { data: plansData } = useGetAdminSubscriptionPlansQuery()
  const { data: subsData } = useGetAdminSubscriptionsQuery({ page: 1, limit: 20 })
  const { data: pkgsData } = useGetAdminFeaturedPackagesQuery()

  const [createComm, { isLoading: savingComm }] = useCreateAdminScopedCommissionMutation()
  const [toggleComm] = useToggleAdminScopedCommissionMutation()
  const [createPlan, { isLoading: savingPlan }] = useCreateAdminSubscriptionPlanMutation()
  const [updatePlan] = useUpdateAdminSubscriptionPlanMutation()
  const [createPkg, { isLoading: savingPkg }] = useCreateAdminFeaturedPackageMutation()
  const [updatePkg] = useUpdateAdminFeaturedPackageMutation()

  const handleCreateCommission = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    try {
      await createComm({
        name: commName.trim(),
        commissionPercentBps: Math.round(Number(commPct) * 100),
        fixedFeePaise: Math.round(Number(commFixedInr) * 100),
        isActive: true,
        notes: commNotes.trim() || null,
      }).unwrap()
      setCommName('')
      setCommNotes('')
      setFeedback('Commission rule saved and audited. Historical bookings remain unchanged.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    try {
      await createPlan({
        code: planCode.trim().toUpperCase(),
        name: planName.trim(),
        monthlyPricePaise: Math.round(Number(monthlyInr) * 100),
        annualPricePaise: Math.round(Number(annualInr) * 100),
        currency: 'INR',
        trialDays: Number(trialDays) || 0,
        maxActiveListings: Number(maxListings) > 0 ? Number(maxListings) : null,
        promotionsAllowed: promosAllowed,
        maxActivePromotions: promosAllowed ? 5 : 0,
        featuredListingSlots: Number(featuredSlots) || 0,
        isActive: false,
      }).unwrap()
      setPlanCode('')
      setPlanName('')
      setFeedback('Subscription plan created as Draft (inactive). Activate explicitly when ready.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleCreatePackage = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    try {
      await createPkg({
        code: pkgCode.trim().toUpperCase(),
        name: pkgName.trim(),
        placementType: pkgPlacement,
        durationDays: Math.max(1, Number(pkgDays) || 7),
        pricePaise: Math.max(0, Math.round(Number(pkgPriceInr) * 100)),
        currency: 'INR',
        boostPriority: 20,
        isActive: false,
      }).unwrap()
      setPkgCode('')
      setPkgName('')
      setFeedback('Featured listing package created as inactive. Activate when ready.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Monetization & Billing Configuration"
      subtitle="Configure platform commission overrides, owner subscription plans, and featured visibility packages. All changes are audited and never alter historical booking snapshots."
    >
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tab === 'commissions' ? 'navy' : 'outline'}
          onClick={() => setTab('commissions')}
        >
          <Percent className="h-3.5 w-3.5 text-brand-teal" />
          Platform Commissions
        </Button>
        <Button
          size="sm"
          variant={tab === 'plans' ? 'navy' : 'outline'}
          onClick={() => setTab('plans')}
        >
          <Crown className="h-3.5 w-3.5 text-brand-teal" />
          Subscription Plans ({plansData?.plans.length ?? 0})
        </Button>
        <Button
          size="sm"
          variant={tab === 'packages' ? 'navy' : 'outline'}
          onClick={() => setTab('packages')}
        >
          <Sparkles className="h-3.5 w-3.5 text-brand-teal" />
          Featured Packages ({pkgsData?.packages.length ?? 0})
        </Button>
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

      {tab === 'commissions' && (
        <div className="space-y-5">
          {commData && (
            <div className="grid sm:grid-cols-3 gap-3">
              <Card className="border-slate-200">
                <CardContent className="p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Gross Captured Bookings
                  </p>
                  <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1">
                    {formatInrPaise(commData.financialImpact.totalGrossCapturedPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-slate-200">
                <CardContent className="p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Commission Collected
                  </p>
                  <p className="font-heading text-2xl font-extrabold text-brand-teal mt-1">
                    {formatInrPaise(commData.financialImpact.totalCommissionCollectedPaise)}
                  </p>
                </CardContent>
              </Card>
              <Card className="border-slate-200">
                <CardContent className="p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Default Unset Rate
                  </p>
                  <p className="font-heading text-2xl font-extrabold text-brand-navy mt-1">
                    {commData.defaultUnsetRatePercent}%
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Add Commission Configuration Rule
              </h2>
              <p className="text-xs text-slate-600">{commData?.commissionNote}</p>
              <form onSubmit={handleCreateCommission} className="grid sm:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Rule Name *</Label>
                  <Input
                    required
                    value={commName}
                    onChange={(e) => setCommName(e.target.value)}
                    placeholder="e.g. Standard Platform Fee"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Commission % (0–50)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    max="50"
                    value={commPct}
                    onChange={(e) => setCommPct(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Fixed Fee (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={commFixedInr}
                    onChange={(e) => setCommFixedInr(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <Button type="submit" variant="navy" className="h-9 text-xs" disabled={savingComm}>
                  Save Rule
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-3">
              <h3 className="font-heading text-sm font-bold text-brand-navy">
                Configured Commission Rules &amp; History
              </h3>
              {(commData?.configs ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  No commission rules configured — platform defaults to 0%.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {commData!.configs.map((c) => (
                    <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-bold text-brand-navy">
                          {c.name}{' '}
                          <Badge variant="neutral" className="ml-1 text-[10px]">
                            {c.scope}
                          </Badge>
                        </p>
                        <p className="text-slate-500">
                          {c.percentageDisplay}%{' '}
                          {c.fixedAmountPaise ? `+ ${formatInrPaise(c.fixedAmountPaise)}` : ''} ·
                          Effective {new Date(c.effectiveFrom).toLocaleDateString('en-IN')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={c.isActive ? 'teal' : 'neutral'}>
                          {c.isActive ? 'ACTIVE' : 'INACTIVE'}
                        </Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => void toggleComm({ id: c.id, isActive: !c.isActive })}
                        >
                          {c.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-5">
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Create Owner Subscription Plan
              </h2>
              <form onSubmit={handleCreatePlan} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Plan Code *</Label>
                  <Input
                    required
                    value={planCode}
                    onChange={(e) => setPlanCode(e.target.value.toUpperCase())}
                    placeholder="e.g. GROWTH"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Plan Name *</Label>
                  <Input
                    required
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    placeholder="e.g. Growth Operator"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Monthly Price (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={monthlyInr}
                    onChange={(e) => setMonthlyInr(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Annual Price (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={annualInr}
                    onChange={(e) => setAnnualInr(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Trial Days</Label>
                  <Input
                    type="number"
                    min="0"
                    value={trialDays}
                    onChange={(e) => setTrialDays(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Active Listings</Label>
                  <Input
                    type="number"
                    min="0"
                    value={maxListings}
                    onChange={(e) => setMaxListings(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Featured Slots</Label>
                  <Input
                    type="number"
                    min="0"
                    value={featuredSlots}
                    onChange={(e) => setFeaturedSlots(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs text-brand-navy">
                    <input
                      type="checkbox"
                      checked={promosAllowed}
                      onChange={(e) => setPromosAllowed(e.target.checked)}
                    />
                    Allow Owner Promos
                  </label>
                  <Button type="submit" variant="navy" className="h-9 w-full text-xs" disabled={savingPlan}>
                    Create Plan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(plansData?.plans ?? []).map((plan) => (
              <Card key={plan.id} className="border-slate-200">
                <CardContent className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-heading text-sm font-bold text-brand-navy">{plan.name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{plan.code}</p>
                    </div>
                    <Badge variant={plan.isActive ? 'teal' : 'neutral'}>
                      {plan.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </div>
                  <p className="font-bold text-brand-navy">
                    {formatInrPaise(plan.monthlyPricePaise)}/mo · {formatInrPaise(plan.annualPricePaise)}/yr
                  </p>
                  <p className="text-slate-600">
                    Listings: {plan.maxActiveListings ?? 'Unlimited'} · Featured slots:{' '}
                    {plan.featuredListingSlots} · Subscribers: {plan.activeSubscribersCount ?? 0}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full h-8 text-xs"
                    onClick={() =>
                      void updatePlan({ id: plan.id, body: { isActive: !plan.isActive } })
                    }
                  >
                    {plan.isActive ? 'Deactivate Plan' : 'Activate Plan'}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          {(subsData?.subscriptions ?? []).length > 0 && (
            <Card className="border-slate-200">
              <CardContent className="p-5 space-y-3">
                <h3 className="font-heading text-sm font-bold text-brand-navy">
                  Recent Owner Subscriptions
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {subsData!.subscriptions.map((s) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-brand-navy">
                          {s.ownerBusinessName || s.ownerEmail}
                        </p>
                        <p className="text-slate-500">
                          {s.plan?.name} ({s.billingInterval}) · Ends{' '}
                          {new Date(s.currentPeriodEnd).toLocaleDateString('en-IN')}
                        </p>
                      </div>
                      <SubscriptionStatusBadge status={s.status} />
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === 'packages' && (
        <div className="space-y-5">
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Create Featured Listing Visibility Package
              </h2>
              <form onSubmit={handleCreatePackage} className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Package Code *</Label>
                  <Input
                    required
                    value={pkgCode}
                    onChange={(e) => setPkgCode(e.target.value.toUpperCase())}
                    placeholder="e.g. TOP_7D"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Name *</Label>
                  <Input
                    required
                    value={pkgName}
                    onChange={(e) => setPkgName(e.target.value)}
                    placeholder="7-Day Search Spotlight"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Placement</Label>
                  <select
                    value={pkgPlacement}
                    onChange={(e) => setPkgPlacement(e.target.value as FeaturedPlacementType)}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="SEARCH_TOP">Search Top</option>
                    <option value="AREA_FEATURED">Area Featured</option>
                    <option value="SPONSORED_SLOT">Sponsored Slot</option>
                    <option value="CATEGORY_FEATURED">Category Featured</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Days</Label>
                    <Input
                      type="number"
                      min="1"
                      value={pkgDays}
                      onChange={(e) => setPkgDays(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">INR</Label>
                    <Input
                      type="number"
                      min="0"
                      value={pkgPriceInr}
                      onChange={(e) => setPkgPriceInr(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
                <Button type="submit" variant="navy" className="h-9 text-xs" disabled={savingPkg}>
                  Create Package
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(pkgsData?.packages ?? []).map((pkg) => (
              <Card key={pkg.id} className="border-slate-200">
                <CardContent className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-heading text-sm font-bold text-brand-navy">{pkg.name}</p>
                      <p className="text-slate-500">
                        {pkg.placementType} · {pkg.durationDays} days
                      </p>
                    </div>
                    <Badge variant={pkg.isActive ? 'teal' : 'neutral'}>
                      {pkg.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </div>
                  <p className="font-bold text-brand-navy">
                    {formatInrPaise(pkg.pricePaise, pkg.currency)}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full h-8 text-xs"
                    onClick={() =>
                      void updatePkg({ id: pkg.id, body: { isActive: !pkg.isActive } })
                    }
                  >
                    {pkg.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
