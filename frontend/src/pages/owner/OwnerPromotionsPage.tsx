import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Megaphone, Plus, Sparkles } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import {
  FeaturedListingCard,
  GrowthMetricCard,
  PromotionCard,
} from '@/features/growth/components/PromotionAndAnalyticsComponents'
import {
  useCreateOwnerFeaturedListingMutation,
  useCreateOwnerPromotionMutation,
  useGetOwnerFeaturedListingsQuery,
  useGetOwnerGrowthOverviewQuery,
  useGetOwnerPromotionsQuery,
  useUpdateOwnerPromotionMutation,
} from '@/features/growth/growthApi'
import { formatInrPaise, type DiscountType } from '@/features/growth/growthTypes'
import { useGetOwnerListingsQuery } from '@/features/parking/parkingApi'

export function OwnerPromotionsPage() {
  const location = useLocation()
  const [tab, setTab] = useState<'campaigns' | 'featured' | 'create'>(
    location.pathname.endsWith('/create') ? 'create' : 'campaigns',
  )
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Create promo form state
  const [promoName, setPromoName] = useState('')
  const [promoDesc, setPromoDesc] = useState('')
  const [promoListingId, setPromoListingId] = useState('')
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE')
  const [discountInput, setDiscountInput] = useState('15')
  const [durationDays, setDurationDays] = useState('14')
  const [budgetInr, setBudgetInr] = useState('2500')

  // Featured listing form state
  const [featListingId, setFeatListingId] = useState('')
  const [featPackageId, setFeatPackageId] = useState('')
  const [useEntitlement, setUseEntitlement] = useState(false)

  const { data: promoData } = useGetOwnerPromotionsQuery()
  const { data: featuredData } = useGetOwnerFeaturedListingsQuery()
  const { data: growthData } = useGetOwnerGrowthOverviewQuery()
  const { data: listingsData } = useGetOwnerListingsQuery({ page: 1, limit: 50 })

  const [createPromo, { isLoading: creatingPromo }] = useCreateOwnerPromotionMutation()
  const [updatePromo] = useUpdateOwnerPromotionMutation()
  const [createFeatured, { isLoading: creatingFeatured }] = useCreateOwnerFeaturedListingMutation()

  const ownerListings = listingsData?.listings ?? []
  const approvedListings = ownerListings.filter((l) => l.status === 'APPROVED')
  const promotions = promoData?.promotions ?? []
  const featuredListings = featuredData?.featuredListings ?? []
  const packages = featuredData?.packages ?? []

  const handleCreatePromotion = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    const targetListing = promoListingId || approvedListings[0]?.id || ownerListings[0]?.id
    if (!targetListing) {
      setErrorMsg('Create at least one parking listing before launching a promotional campaign.')
      return
    }
    const now = new Date()
    const endsAt = new Date(
      now.getTime() + Math.max(1, Number(durationDays) || 14) * 24 * 60 * 60 * 1000,
    )
    const discountValue =
      discountType === 'PERCENTAGE'
        ? Math.round(Number(discountInput) * 100) // % to bps
        : Math.round(Number(discountInput) * 100) // INR to paise

    try {
      await createPromo({
        name: promoName.trim(),
        description: promoDesc.trim() || null,
        eligibleListingIds: [targetListing],
        discountType,
        discountValue,
        minBookingDurationMinutes: 60,
        applicableVehicleTypes: [],
        startsAt: now.toISOString(),
        endsAt: endsAt.toISOString(),
        budgetCapPaise: Number(budgetInr) > 0 ? Math.round(Number(budgetInr) * 100) : null,
        stackableWithCoupons: false,
        activateImmediately: true,
      }).unwrap()
      setPromoName('')
      setPromoDesc('')
      setFeedback('Owner promotional campaign created and activated.')
      setTab('campaigns')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleCreateFeatured = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    const listingId = featListingId || approvedListings[0]?.id
    const packageId = featPackageId || packages[0]?.id
    if (!listingId || !packageId) {
      setErrorMsg('Select both an APPROVED listing and an active featured placement package.')
      return
    }
    try {
      const res = await createFeatured({
        listingId,
        packageId,
        useSubscriptionEntitlement: useEntitlement,
      }).unwrap()
      setFeedback(
        res.requiresPayment
          ? `Featured placement order ${res.checkout?.razorpayOrderId ?? ''} initiated. Complete verified Razorpay payment to activate.`
          : 'Featured placement activated and disclosed clearly in marketplace search.',
      )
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
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              Owner Growth &amp; Sponsored Visibility
            </Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Promotions &amp; Featured Listings
            </h1>
            <p className="text-sm text-slate-600">
              Launch time-bound listing discounts or sponsor approved facilities with transparent
              disclosure and impression analytics.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={tab === 'campaigns' ? 'navy' : 'outline'}
              onClick={() => setTab('campaigns')}
            >
              <Megaphone className="h-3.5 w-3.5 text-brand-teal" />
              Promo Campaigns ({promotions.length})
            </Button>
            <Button
              size="sm"
              variant={tab === 'featured' ? 'navy' : 'outline'}
              onClick={() => setTab('featured')}
            >
              <Sparkles className="h-3.5 w-3.5 text-brand-teal" />
              Featured Listings ({featuredListings.length})
            </Button>
            <Button
              size="sm"
              variant={tab === 'create' ? 'navy' : 'default'}
              onClick={() => setTab('create')}
            >
              <Plus className="h-3.5 w-3.5" />
              New Campaign
            </Button>
          </div>
        </div>

        {/* Owner Growth Summary KPIs */}
        {growthData && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <GrowthMetricCard
              label="Active Campaigns"
              value={growthData.promotions.activeCampaigns}
              subtext={`${growthData.promotions.totalRedemptions} redemptions`}
            />
            <GrowthMetricCard
              label="Featured Impressions"
              value={growthData.featuredListings.totalImpressions}
              subtext={`${growthData.featuredListings.totalClicks} clicks (${growthData.featuredListings.ctrPercent}% CTR)`}
              accent
            />
            <GrowthMetricCard
              label="Owner Net Earnings"
              value={formatInrPaise(growthData.financials.netEarningsPaise)}
              subtext="Verified earnings ledger"
            />
            <GrowthMetricCard
              label="Featured Slots Remaining"
              value={featuredData?.subscriptionEntitlement.remainingSlots ?? 0}
              subtext={
                growthData.subscription
                  ? `${growthData.subscription.planName} (${growthData.subscription.status})`
                  : 'No active plan'
              }
            />
          </div>
        )}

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

        {tab === 'campaigns' && (
          <div className="space-y-4">
            {promotions.length === 0 ? (
              <Card className="border-slate-200">
                <CardContent className="p-8 text-center space-y-2">
                  <p className="font-heading text-base font-bold text-brand-navy">
                    No Owner Promotional Campaigns Yet
                  </p>
                  <p className="text-xs text-slate-500">
                    Create weekend, off-peak, or limited-duration offers to attract more bookings.
                  </p>
                  <Button size="sm" variant="navy" onClick={() => setTab('create')}>
                    Create First Promotion
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {promotions.map((promo) => (
                  <PromotionCard
                    key={promo.id}
                    promotion={promo}
                    actions={
                      promo.status !== 'DISABLED_BY_ADMIN' && promo.status !== 'ENDED' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void updatePromo({
                              id: promo.id,
                              body: { status: promo.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' },
                            })
                          }
                        >
                          {promo.status === 'ACTIVE' ? 'Pause' : 'Resume'}
                        </Button>
                      ) : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'create' && (
          <Card className="border-slate-200 max-w-2xl">
            <CardContent className="p-6 space-y-4">
              <h2 className="font-heading text-lg font-bold text-brand-navy">
                Create Owner Promotional Campaign
              </h2>
              <form onSubmit={handleCreatePromotion} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="promo-name">Campaign Name *</Label>
                    <Input
                      id="promo-name"
                      required
                      value={promoName}
                      onChange={(e) => setPromoName(e.target.value)}
                      placeholder="e.g. Weekend Saver 15% Off"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="promo-listing">Eligible Listing *</Label>
                    <select
                      id="promo-listing"
                      value={promoListingId}
                      onChange={(e) => setPromoListingId(e.target.value)}
                      className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    >
                      {ownerListings.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title} ({l.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="promo-desc">Description</Label>
                  <Input
                    id="promo-desc"
                    value={promoDesc}
                    onChange={(e) => setPromoDesc(e.target.value)}
                    placeholder="Optional offer summary for drivers"
                  />
                </div>
                <div className="grid sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="promo-type">Discount Type</Label>
                    <select
                      id="promo-type"
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FIXED">Fixed (INR)</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="promo-val">
                      {discountType === 'PERCENTAGE' ? 'Percent (%)' : 'Amount (INR)'}
                    </Label>
                    <Input
                      id="promo-val"
                      type="number"
                      min="1"
                      max={discountType === 'PERCENTAGE' ? '80' : '10000'}
                      value={discountInput}
                      onChange={(e) => setDiscountInput(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="promo-days">Duration (Days)</Label>
                    <Input
                      id="promo-days"
                      type="number"
                      min="1"
                      max="180"
                      value={durationDays}
                      onChange={(e) => setDurationDays(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="promo-budget">Budget Cap (INR)</Label>
                    <Input
                      id="promo-budget"
                      type="number"
                      min="0"
                      value={budgetInr}
                      onChange={(e) => setBudgetInr(e.target.value)}
                    />
                  </div>
                </div>
                <Button type="submit" variant="navy" disabled={creatingPromo}>
                  {creatingPromo ? 'Creating…' : 'Launch Campaign'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}

        {tab === 'featured' && (
          <div className="space-y-6">
            <Card className="border-slate-200">
              <CardContent className="p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="font-heading text-base font-bold text-brand-navy">
                      Promote an Approved Parking Listing
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Only APPROVED listings from ACTIVE owners qualify. All placements display a
                      clear Sponsored/Featured disclosure badge and strictly respect search filters
                      and availability.
                    </p>
                  </div>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/owner/subscription">Manage Subscription</Link>
                  </Button>
                </div>

                {packages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No featured placement packages are currently published by administrators.
                  </p>
                ) : (
                  <form onSubmit={handleCreateFeatured} className="grid sm:grid-cols-3 gap-3 items-end">
                    <div className="space-y-1">
                      <Label htmlFor="feat-listing" className="text-xs">Approved Listing *</Label>
                      <select
                        id="feat-listing"
                        value={featListingId}
                        onChange={(e) => setFeatListingId(e.target.value)}
                        className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                      >
                        {approvedListings.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.title} ({l.city})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="feat-pkg" className="text-xs">Placement Package *</Label>
                      <select
                        id="feat-pkg"
                        value={featPackageId}
                        onChange={(e) => setFeatPackageId(e.target.value)}
                        className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                      >
                        {packages.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} ({pkg.durationDays}d · {formatInrPaise(pkg.pricePaise, pkg.currency)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      {(featuredData?.subscriptionEntitlement.remainingSlots ?? 0) > 0 && (
                        <label className="flex items-center gap-2 text-xs text-brand-navy font-medium">
                          <input
                            type="checkbox"
                            checked={useEntitlement}
                            onChange={(e) => setUseEntitlement(e.target.checked)}
                          />
                          Use subscription slot ({featuredData?.subscriptionEntitlement.remainingSlots} left)
                        </label>
                      )}
                      <Button
                        type="submit"
                        variant="navy"
                        className="w-full h-10"
                        disabled={creatingFeatured || approvedListings.length === 0}
                      >
                        {creatingFeatured ? 'Activating…' : 'Promote Listing'}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredListings.map((item) => (
                <FeaturedListingCard key={item.id} item={item} />
              ))}
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
