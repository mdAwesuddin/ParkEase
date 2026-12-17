import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, Gift, Megaphone, Sparkles, Tag } from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { CouponDiscountCard } from '@/features/growth/components/CouponComponents'
import {
  LoyaltyBalanceCard,
  LoyaltyTransactionList,
  ReferralDashboard,
} from '@/features/growth/components/RewardsComponents'
import { SeoHead } from '@/features/growth/components/SeoHead'
import {
  useGetAvailableCouponsQuery,
  useGetMyLoyaltyQuery,
  useGetMyReferralsQuery,
  useGetPublicActiveCampaignsQuery,
} from '@/features/growth/growthApi'

type OffersTab = 'coupons' | 'referrals' | 'loyalty'

export function OffersPage() {
  const [activeTab, setActiveTab] = useState<OffersTab>('coupons')
  const user = useAppSelector((state) => state.auth.user)
  const isCustomer = Boolean(user?.roles.includes('CUSTOMER'))

  const { data: couponsData, isLoading: loadingCoupons } = useGetAvailableCouponsQuery()
  const { data: campaignsData } = useGetPublicActiveCampaignsQuery()
  const { data: referralsData, isLoading: loadingReferrals } = useGetMyReferralsQuery(undefined, {
    skip: !isCustomer,
  })
  const { data: loyaltyData, isLoading: loadingLoyalty } = useGetMyLoyaltyQuery(undefined, {
    skip: !isCustomer,
  })

  const coupons = couponsData?.coupons ?? []
  const campaigns = campaignsData?.campaigns ?? []

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <SeoHead
        title="Parking Offers, Coupons & Loyalty Rewards"
        description="Explore verified Parqorbit parking coupons, referral invitations, and promotional loyalty rewards."
        canonicalPath="/offers"
      />
      <Navbar />

      <main className="flex-1 container py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <Badge variant="teal" className="text-[11px]">
              <Sparkles className="h-3 w-3 mr-1" />
              Parqorbit Growth &amp; Rewards
            </Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Offers, Referrals &amp; Loyalty
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Apply verified promotional codes at booking checkout, invite fellow drivers, and track
              non-cash promotional loyalty points earned on completed bookings.
            </p>
          </div>
          <Button asChild variant="navy">
            <Link to="/search">Find Eligible Parking</Link>
          </Button>
        </div>

        {/* Tab switcher */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <Button
            size="sm"
            variant={activeTab === 'coupons' ? 'navy' : 'outline'}
            onClick={() => setActiveTab('coupons')}
          >
            <Tag className="h-4 w-4 text-brand-teal" />
            Offers &amp; Coupons ({coupons.length})
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'referrals' ? 'navy' : 'outline'}
            onClick={() => setActiveTab('referrals')}
          >
            <Gift className="h-4 w-4 text-brand-teal" />
            Refer &amp; Earn
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'loyalty' ? 'navy' : 'outline'}
            onClick={() => setActiveTab('loyalty')}
          >
            <Award className="h-4 w-4 text-brand-teal" />
            Loyalty Points
          </Button>
        </div>

        {activeTab === 'coupons' && (
          <div className="space-y-6">
            {campaigns.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-heading text-lg font-bold text-brand-navy flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-brand-teal" />
                  Active Marketplace Campaigns
                </h2>
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {campaigns.map((c) => (
                    <Card key={c.id} className="border-brand-teal/30 bg-white">
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="teal">{c.campaignType}</Badge>
                          <span className="text-[11px] text-slate-500">
                            Ends {new Date(c.endsAt).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                        <h3 className="font-heading text-sm font-bold text-brand-navy">{c.name}</h3>
                        {c.description && <p className="text-xs text-slate-600">{c.description}</p>}
                        {c.linkedCoupon && (
                          <p className="text-xs font-mono font-bold text-brand-teal">
                            Code: {c.linkedCoupon.code}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-3">
              <h2 className="font-heading text-lg font-bold text-brand-navy">
                Available Promotional Coupons
              </h2>
              {loadingCoupons ? (
                <p className="text-sm text-slate-500 py-8 text-center">Loading active offers…</p>
              ) : coupons.length === 0 ? (
                <Card className="border-slate-200">
                  <CardContent className="p-8 text-center space-y-2">
                    <p className="font-heading text-base font-bold text-brand-navy">
                      No active promotional coupons right now
                    </p>
                    <p className="text-xs text-slate-500">
                      Check back soon or browse parking listings directly to see owner-run discounts.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {coupons.map((coupon) => (
                    <CouponDiscountCard key={coupon.id} coupon={coupon} />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'referrals' && (
          <div>
            {!isCustomer ? (
              <Card className="border-slate-200">
                <CardContent className="p-8 text-center space-y-3">
                  <h2 className="font-heading text-lg font-bold text-brand-navy">
                    Sign in as a Driver to Access Your Referral Code
                  </h2>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Every driver account receives a unique referral link to invite friends and unlock
                    promotional rewards after qualifying completed bookings.
                  </p>
                  <Button asChild variant="navy">
                    <Link to="/user/login">Driver Sign In</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : loadingReferrals || !referralsData ? (
              <p className="text-sm text-slate-500 py-8 text-center">Loading referral dashboard…</p>
            ) : (
              <ReferralDashboard data={referralsData} />
            )}
          </div>
        )}

        {activeTab === 'loyalty' && (
          <div className="space-y-5">
            {!isCustomer ? (
              <Card className="border-slate-200">
                <CardContent className="p-8 text-center space-y-3">
                  <h2 className="font-heading text-lg font-bold text-brand-navy">
                    Sign in to View Your Loyalty Points
                  </h2>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    Track points earned from completed paid bookings and redeem eligible balances
                    directly inside booking checkout.
                  </p>
                  <Button asChild variant="navy">
                    <Link to="/user/login">Driver Sign In</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : loadingLoyalty || !loyaltyData ? (
              <p className="text-sm text-slate-500 py-8 text-center">Loading loyalty rewards…</p>
            ) : (
              <>
                <LoyaltyBalanceCard data={loyaltyData} />
                <LoyaltyTransactionList transactions={loyaltyData.recentTransactions} />
              </>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
