import { useState, type FormEvent } from 'react'
import { AlertTriangle, Award, CheckCircle2, Gift, Megaphone, Tag } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import {
  CampaignEditor,
  CampaignPerformanceCard,
} from '@/features/growth/components/PromotionAndAnalyticsComponents'
import {
  useActivateAdminCouponMutation,
  useCreateAdminCampaignMutation,
  useCreateAdminCouponMutation,
  useDeactivateAdminCouponMutation,
  useGetAdminCampaignsQuery,
  useGetAdminCouponsQuery,
  useGetAdminLoyaltyQuery,
  useGetAdminReferralsQuery,
  useTransitionAdminCampaignMutation,
  useUpdateAdminLoyaltyConfigMutation,
  useUpdateAdminReferralConfigMutation,
} from '@/features/growth/growthApi'
import { formatInrPaise, type DiscountType } from '@/features/growth/growthTypes'

export function AdminCampaignsPage() {
  const [tab, setTab] = useState<'campaigns' | 'coupons' | 'referrals' | 'loyalty'>('campaigns')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Coupon creation form
  const [couponCode, setCouponCode] = useState('')
  const [couponName, setCouponName] = useState('')
  const [discountType, setDiscountType] = useState<DiscountType>('PERCENTAGE')
  const [discountVal, setDiscountVal] = useState('10')
  const [minOrderInr, setMinOrderInr] = useState('0')
  const [maxDiscountInr, setMaxDiscountInr] = useState('100')
  const [totalLimit, setTotalLimit] = useState('100')

  const { data: campaignsData } = useGetAdminCampaignsQuery({ page: 1, limit: 30 })
  const { data: couponsData } = useGetAdminCouponsQuery({ page: 1, limit: 30 })
  const { data: referralsData } = useGetAdminReferralsQuery({ page: 1, limit: 20 })
  const { data: loyaltyData } = useGetAdminLoyaltyQuery({ page: 1, limit: 20 })

  const [createCampaign, { isLoading: savingCampaign }] = useCreateAdminCampaignMutation()
  const [transitionCampaign, { isLoading: transitioning }] = useTransitionAdminCampaignMutation()
  const [createCoupon, { isLoading: savingCoupon }] = useCreateAdminCouponMutation()
  const [activateCoupon] = useActivateAdminCouponMutation()
  const [deactivateCoupon] = useDeactivateAdminCouponMutation()
  const [updateReferralConfig, { isLoading: savingRef }] = useUpdateAdminReferralConfigMutation()
  const [updateLoyaltyConfig, { isLoading: savingLoyalty }] = useUpdateAdminLoyaltyConfigMutation()

  // Referral config quick toggle state
  const [refActive, setRefActive] = useState<boolean | null>(null)
  const [refReferrerPts, setRefReferrerPts] = useState('100')
  const [refReferredPts, setRefReferredPts] = useState('100')

  // Loyalty config quick state
  const [loyActive, setLoyActive] = useState<boolean | null>(null)
  const [loyEarnPer100, setLoyEarnPer100] = useState('10')
  const [loyPointValPaise, setLoyPointValPaise] = useState('100')

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    setFeedback(null)
    const now = new Date()
    const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    try {
      await createCoupon({
        code: couponCode.trim().toUpperCase(),
        name: couponName.trim(),
        discountType,
        discountValue: Math.round(Number(discountVal) * 100),
        minBookingValuePaise: Math.round(Number(minOrderInr) * 100),
        maxDiscountPaise: Number(maxDiscountInr) > 0 ? Math.round(Number(maxDiscountInr) * 100) : null,
        startsAt: now.toISOString(),
        expiresAt: expires.toISOString(),
        totalRedemptionLimit: Number(totalLimit) > 0 ? Number(totalLimit) : null,
        perCustomerLimit: 1,
        status: 'ACTIVE',
      }).unwrap()
      setCouponCode('')
      setCouponName('')
      setFeedback('Coupon created and activated.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Campaigns, Coupons & Rewards Management"
      subtitle="Manage marketplace growth campaigns, promotional coupons, referral rules, and configurable loyalty tiers with full audit logging."
    >
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tab === 'campaigns' ? 'navy' : 'outline'}
          onClick={() => setTab('campaigns')}
        >
          <Megaphone className="h-3.5 w-3.5 text-brand-teal" />
          Campaigns ({campaignsData?.campaigns.length ?? 0})
        </Button>
        <Button
          size="sm"
          variant={tab === 'coupons' ? 'navy' : 'outline'}
          onClick={() => setTab('coupons')}
        >
          <Tag className="h-3.5 w-3.5 text-brand-teal" />
          Coupons ({couponsData?.coupons.length ?? 0})
        </Button>
        <Button
          size="sm"
          variant={tab === 'referrals' ? 'navy' : 'outline'}
          onClick={() => setTab('referrals')}
        >
          <Gift className="h-3.5 w-3.5 text-brand-teal" />
          Referral Program
        </Button>
        <Button
          size="sm"
          variant={tab === 'loyalty' ? 'navy' : 'outline'}
          onClick={() => setTab('loyalty')}
        >
          <Award className="h-3.5 w-3.5 text-brand-teal" />
          Loyalty Program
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

      {tab === 'campaigns' && (
        <div className="space-y-5">
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-3">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Create Growth Campaign
              </h2>
              <CampaignEditor
                isSubmitting={savingCampaign}
                onSubmit={async (payload) => {
                  setErrorMsg(null)
                  setFeedback(null)
                  try {
                    await createCampaign(payload).unwrap()
                    setFeedback('Growth campaign draft created.')
                  } catch (err) {
                    setErrorMsg(extractApiError(err).message)
                  }
                }}
              />
            </CardContent>
          </Card>

          <div className="grid md:grid-cols-2 gap-4">
            {(campaignsData?.campaigns ?? []).map((campaign) => (
              <CampaignPerformanceCard
                key={campaign.id}
                campaign={campaign}
                isBusy={transitioning}
                onTransition={(id, status, notify) => {
                  setErrorMsg(null)
                  setFeedback(null)
                  void transitionCampaign({ id, status, notifyEligibleUsers: notify })
                    .unwrap()
                    .then(() => setFeedback(`Campaign transitioned to ${status}.`))
                    .catch((err) => setErrorMsg(extractApiError(err).message))
                }}
              />
            ))}
          </div>
        </div>
      )}

      {tab === 'coupons' && (
        <div className="space-y-5">
          <Card className="border-slate-200">
            <CardContent className="p-5 space-y-4">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Create Promotional Coupon
              </h2>
              <form onSubmit={handleCreateCoupon} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <Label className="text-xs">Code *</Label>
                  <Input
                    required
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="PARK20"
                    className="h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Coupon Name *</Label>
                  <Input
                    required
                    value={couponName}
                    onChange={(e) => setCouponName(e.target.value)}
                    placeholder="20% Weekend Discount"
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Discount Type</Label>
                  <select
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED">Fixed Amount (INR)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {discountType === 'PERCENTAGE' ? 'Percent (%)' : 'Amount (INR)'}
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    value={discountVal}
                    onChange={(e) => setDiscountVal(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Min Booking (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={minOrderInr}
                    onChange={(e) => setMinOrderInr(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Max Discount (INR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={maxDiscountInr}
                    onChange={(e) => setMaxDiscountInr(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Total Limit</Label>
                  <Input
                    type="number"
                    min="1"
                    value={totalLimit}
                    onChange={(e) => setTotalLimit(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <Button type="submit" variant="navy" className="h-9 text-xs" disabled={savingCoupon}>
                  Create Coupon
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-slate-200">
            <CardContent className="p-5 divide-y divide-slate-100 text-xs">
              {(couponsData?.coupons ?? []).length === 0 ? (
                <p className="text-slate-500 py-4 text-center">No coupons configured yet.</p>
              ) : (
                couponsData!.coupons.map((c) => (
                  <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-brand-navy">
                        <span className="font-mono text-brand-teal mr-2">{c.code}</span>
                        {c.name}
                      </p>
                      <p className="text-slate-500">
                        {c.discountType === 'PERCENTAGE'
                          ? `${(c.discountValue / 100).toFixed(0)}%`
                          : formatInrPaise(c.discountValue)}{' '}
                        · Used {c.currentRedemptions}
                        {c.totalRedemptionLimit ? ` / ${c.totalRedemptionLimit}` : ''} · Expires{' '}
                        {new Date(c.expiresAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={c.status === 'ACTIVE' ? 'teal' : 'neutral'}>{c.status}</Badge>
                      {c.status === 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => void deactivateCoupon(c.id)}
                        >
                          Pause
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="navy"
                          className="h-7 text-[11px]"
                          onClick={() => void activateCoupon(c.id)}
                        >
                          Activate
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'referrals' && referralsData && (
        <Card className="border-slate-200">
          <CardContent className="p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Referral Program Configuration
              </h2>
              <Badge variant={referralsData.config.isActive ? 'teal' : 'neutral'}>
                {referralsData.config.isActive ? 'ACTIVE' : 'INACTIVE'}
              </Badge>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Referrer Reward (Points)</Label>
                <Input
                  type="number"
                  min="0"
                  value={refReferrerPts}
                  onChange={(e) => setRefReferrerPts(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">New Customer Reward (Points)</Label>
                <Input
                  type="number"
                  min="0"
                  value={refReferredPts}
                  onChange={(e) => setRefReferredPts(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  variant="navy"
                  size="sm"
                  disabled={savingRef}
                  onClick={() => {
                    const nextActive = refActive ?? !referralsData.config.isActive
                    setRefActive(nextActive)
                    void updateReferralConfig({
                      isActive: nextActive,
                      referrerRewardValue: Number(refReferrerPts) || 0,
                      referredRewardValue: Number(refReferredPts) || 0,
                    })
                      .unwrap()
                      .then(() => setFeedback('Referral program configuration saved.'))
                      .catch((err) => setErrorMsg(extractApiError(err).message))
                  }}
                >
                  {referralsData.config.isActive ? 'Save & Pause' : 'Save & Activate'}
                </Button>
              </div>
            </div>
            <p className="text-slate-500">
              Total referrals tracked: <strong>{referralsData.summary.totalReferrals}</strong>.
              Rewards only unlock after qualifying completed paid bookings (never on bare account
              creation).
            </p>
          </CardContent>
        </Card>
      )}

      {tab === 'loyalty' && loyaltyData && (
        <Card className="border-slate-200">
          <CardContent className="p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-bold text-brand-navy">
                Customer Loyalty Program Configuration
              </h2>
              <Badge variant={loyaltyData.config.isActive ? 'teal' : 'neutral'}>
                {loyaltyData.config.isActive ? 'ACTIVE' : 'INACTIVE'}
              </Badge>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Points Earned per ₹100 Spent</Label>
                <Input
                  type="number"
                  min="0"
                  value={loyEarnPer100}
                  onChange={(e) => setLoyEarnPer100(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Redemption Value per Point (Paise)</Label>
                <Input
                  type="number"
                  min="0"
                  value={loyPointValPaise}
                  onChange={(e) => setLoyPointValPaise(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <Button
                variant="navy"
                size="sm"
                disabled={savingLoyalty}
                onClick={() => {
                  const nextActive = loyActive ?? !loyaltyData.config.isActive
                  setLoyActive(nextActive)
                  void updateLoyaltyConfig({
                    isActive: nextActive,
                    pointsPer100Inr: Number(loyEarnPer100) || 0,
                    pointRedemptionValuePaise: Number(loyPointValPaise) || 0,
                  })
                    .unwrap()
                    .then(() => setFeedback('Loyalty program configuration updated.'))
                    .catch((err) => setErrorMsg(extractApiError(err).message))
                }}
              >
                {loyaltyData.config.isActive ? 'Save & Pause' : 'Save & Activate'}
              </Button>
            </div>
            <p className="text-slate-500">
              Enrolled drivers: <strong>{loyaltyData.totals.enrolledCustomers}</strong> ·
              Outstanding points: <strong>{loyaltyData.totals.outstandingPoints}</strong>.{' '}
              {loyaltyData.config.disclaimer}
            </p>
          </CardContent>
        </Card>
      )}
    </AdminLayout>
  )
}
