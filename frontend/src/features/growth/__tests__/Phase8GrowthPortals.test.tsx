import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CouponDiscountCard, CouponInput } from '../components/CouponComponents'
import {
  LoyaltyBalanceCard,
  LoyaltyTransactionList,
  ReferralDashboard,
} from '../components/RewardsComponents'
import { SeoHead } from '../components/SeoHead'
import {
  SubscriptionPlanCard,
  SubscriptionStatusBadge,
} from '../components/SubscriptionComponents'
import {
  FeaturedListingCard,
  GrowthMetricCard,
  RevenueBreakdownChart,
} from '../components/PromotionAndAnalyticsComponents'

describe('Phase 8 Growth & Monetization — Frontend Components', () => {
  it('renders CouponInput apply/remove flow and server-verified savings banner', () => {
    const onApply = vi.fn()
    const onRemove = vi.fn()
    const onChange = vi.fn()

    const { rerender } = render(
      <CouponInput
        value="SAVE20"
        appliedCode={null}
        onChange={onChange}
        onApply={onApply}
        onRemove={onRemove}
      />,
    )

    fireEvent.click(screen.getByTestId('coupon-apply-btn'))
    expect(onApply).toHaveBeenCalledWith('SAVE20')

    rerender(
      <CouponInput
        value="SAVE20"
        appliedCode="SAVE20"
        appliedDiscountPaise={5000}
        onChange={onChange}
        onApply={onApply}
        onRemove={onRemove}
      />,
    )
    expect(screen.getByTestId('applied-coupon-banner')).toHaveTextContent('SAVE20 applied')
    expect(screen.getByTestId('applied-coupon-banner')).toHaveTextContent('₹50.00')
  })

  it('renders CouponDiscountCard with percentage headline and code copy', () => {
    render(
      <CouponDiscountCard
        coupon={{
          id: 'c1',
          code: 'HYD25',
          name: 'Hyderabad 25% Off',
          description: 'Valid on covered garages',
          discountType: 'PERCENTAGE',
          discountValue: 2500,
          discountPercent: 25,
          minBookingValuePaise: 15000,
          maxDiscountPaise: 5000,
          startsAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86400_000).toISOString(),
          totalRedemptionLimit: 100,
          currentRedemptions: 4,
          perCustomerLimit: 1,
          firstBookingOnly: true,
          newCustomerOnly: false,
          stackable: false,
          restorationPolicy: 'RESTORE_ON_CANCEL',
          eligibleListingIds: [],
          eligibleOwnerIds: [],
          eligibleVehicleTypes: [],
          eligibleCities: [],
          eligibleCustomerIds: [],
          applicablePaymentPolicies: [],
          validTimeStart: null,
          validTimeEnd: null,
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }}
      />,
    )
    expect(screen.getByText('25% OFF')).toBeInTheDocument()
    expect(screen.getByText('HYD25')).toBeInTheDocument()
    expect(screen.getByText('First Booking')).toBeInTheDocument()
  })

  it('renders ReferralDashboard and LoyaltyBalanceCard with explicit non-cash promotional disclaimer', () => {
    render(
      <MemoryRouter>
        <ReferralDashboard
          data={{
            program: {
              id: 'r1',
              isActive: true,
              referrerRewardType: 'LOYALTY_POINTS',
              referrerRewardValue: 150,
              referredRewardType: 'LOYALTY_POINTS',
              referredRewardValue: 100,
              minQualifyingBookingPaise: 10000,
              qualifyingBookingStatus: 'COMPLETED',
              requirePaidBooking: true,
              maxReferralsPerCustomer: 20,
              referralExpiryDays: 30,
              rewardExpiryDays: 90,
              startsAt: null,
              expiresAt: null,
              updatedAt: new Date().toISOString(),
            },
            referralCode: 'PQABCD1234',
            shareUrl: 'http://localhost:5173/login?ref=PQABCD1234',
            stats: {
              totalSignups: 3,
              totalQualified: 2,
              totalRewarded: 2,
              totalPointsEarned: 300,
              remainingQuota: 17,
            },
            referredBy: null,
            recentReferrals: [],
          }}
        />
        <LoyaltyBalanceCard
          data={{
            program: {
              id: 'l1',
              isActive: true,
              pointsPer100Inr: 50,
              earnBasis: 'DISCOUNTED_AMOUNT',
              pointRedemptionValuePaise: 100,
              minPointsToRedeem: 20,
              maxRedemptionPctBps: 5000,
              pointsExpiryDays: 180,
              tiers: [],
              updatedAt: new Date().toISOString(),
              disclaimer: 'Non-withdrawable promotional rewards.',
            },
            account: {
              id: 'a1',
              customerId: 'u1',
              pointsBalance: 350,
              lifetimeEarnedPoints: 450,
              lifetimeRedeemedPoints: 100,
              currentTier: 'Silver',
              nextTier: { name: 'Gold', pointsNeeded: 550, minLifetimePoints: 1000 },
              estimatedRedemptionValuePaise: 35000,
              canRedeem: true,
              nonCashNotice: 'Points are promotional booking rewards only and cannot be withdrawn or transferred as cash.',
            },
            recentTransactions: [],
          }}
        />
        <LoyaltyTransactionList transactions={[]} />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('my-referral-code')).toHaveTextContent('PQABCD1234')
    expect(screen.getByTestId('loyalty-points-balance')).toHaveTextContent('350')
    expect(screen.getByText(/cannot be withdrawn or transferred as cash/i)).toBeInTheDocument()
  })

  it('renders SubscriptionPlanCard, FeaturedListingCard with Sponsored disclosure, GrowthMetricCard, RevenueBreakdownChart & SeoHead', () => {
    const onSelect = vi.fn()
    render(
      <>
        <SeoHead
          title="Parking in Hyderabad"
          description="Verified parking facilities in Hyderabad"
          canonicalPath="/parking-in/hyderabad"
        />
        <SubscriptionStatusBadge status="ACTIVE" />
        <SubscriptionPlanCard
          plan={{
            id: 'p1',
            code: 'GROWTH',
            name: 'Growth Plan',
            description: 'For multi-site operators',
            monthlyPricePaise: 99900,
            annualPricePaise: 999900,
            currency: 'INR',
            trialDays: 14,
            gracePeriodDays: 7,
            maxActiveListings: 10,
            analyticsAccess: true,
            advancedAiInsights: true,
            promotionsAllowed: true,
            maxActivePromotions: 5,
            featuredListingSlots: 2,
            commissionOverrideBps: null,
            razorpayMonthlyPlanId: null,
            razorpayAnnualPlanId: null,
            isActive: true,
            effectiveFrom: new Date().toISOString(),
            effectiveUntil: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }}
          billingInterval="MONTHLY"
          isCurrentPlan={false}
          onSelect={onSelect}
        />
        <FeaturedListingCard
          item={{
            id: 'fl1',
            listingId: 'l1',
            listingTitle: 'Gachibowli Hub',
            listingCity: 'Hyderabad',
            listingStatus: 'APPROVED',
            ownerId: 'o1',
            packageId: 'pkg1',
            packageName: '7-Day Spotlight',
            placementType: 'SPONSORED_SLOT',
            status: 'ACTIVE',
            targetCity: 'Hyderabad',
            startsAt: new Date().toISOString(),
            endsAt: new Date(Date.now() + 86400_000).toISOString(),
            amountPaise: 50000,
            currency: 'INR',
            fundedBySubscriptionEntitlement: false,
            razorpayOrderId: 'order_1',
            razorpayPaymentId: 'pay_1',
            impressionsCount: 250,
            clicksCount: 25,
            ctrPercent: 10,
            pausedReason: null,
            disclosureLabel: 'Sponsored',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }}
        />
        <GrowthMetricCard label="Platform Revenue" value="₹1,250.00" accent />
        <RevenueBreakdownChart
          items={[
            { label: 'Captured Bookings', amountPaise: 125000, colorClass: 'bg-brand-navy' },
          ]}
        />
      </>,
    )

    expect(document.title).toBe('Parking in Hyderabad | Parqorbit')
    expect(screen.getByText('Growth Plan')).toBeInTheDocument()
    expect(screen.getByText('Sponsored')).toBeInTheDocument()
    expect(screen.getByText('Gachibowli Hub')).toBeInTheDocument()
    expect(screen.getAllByText('₹1,250.00').length).toBeGreaterThanOrEqual(2)
    fireEvent.click(screen.getByRole('button', { name: /Start 14-Day Trial/i }))
    expect(onSelect).toHaveBeenCalled()
  })
})
