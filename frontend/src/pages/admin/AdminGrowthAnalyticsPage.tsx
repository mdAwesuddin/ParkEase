import { useState } from 'react'
import { Download, Filter, Info } from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  GrowthMetricCard,
  RevenueBreakdownChart,
} from '@/features/growth/components/PromotionAndAnalyticsComponents'
import { useGetAdminGrowthOverviewQuery } from '@/features/growth/growthApi'
import { formatInrPaise } from '@/features/growth/growthTypes'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1'

export function AdminGrowthAnalyticsPage() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [city, setCity] = useState('')
  const token = useAppSelector((state) => state.auth.accessToken)

  const { data, isLoading, isFetching } = useGetAdminGrowthOverviewQuery({
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
    ...(city.trim() ? { city: city.trim() } : {}),
  })

  const handleExportCsv = async () => {
    const params = new URLSearchParams({ format: 'csv' })
    if (dateFrom) params.set('dateFrom', dateFrom)
    if (dateTo) params.set('dateTo', dateTo)
    if (city.trim()) params.set('city', city.trim())

    const res = await fetch(`${API_BASE_URL}/admin/growth/overview?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
    if (!res.ok) return
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'parqorbit-growth-overview.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <AdminLayout
      title="Growth Analytics & Business Intelligence"
      subtitle="Backend-aggregated customer acquisition, conversion, Phase 5 captured revenue, referrals, and owner subscription analytics."
      actions={
        <Button size="sm" variant="outline" onClick={() => void handleExportCsv()}>
          <Download className="h-4 w-4 text-brand-teal" />
          Export CSV Report
        </Button>
      }
    >
      {/* Filters */}
      <Card className="border-slate-200">
        <CardContent className="p-4 flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">From Date</Label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">To Date</Label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">City Filter</Label>
            <Input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="e.g. Hyderabad"
              className="h-9 text-xs"
            />
          </div>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setDateFrom('')
              setDateTo('')
              setCity('')
            }}
          >
            <Filter className="h-3.5 w-3.5" />
            Clear Filters
          </Button>
          {isFetching && <span className="text-xs text-slate-400 ml-auto">Refreshing…</span>}
        </CardContent>
      </Card>

      {isLoading || !data ? (
        <p className="text-sm text-slate-500 py-10 text-center">Loading growth intelligence…</p>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 flex items-start gap-2">
            <Info className="h-4 w-4 text-brand-teal shrink-0 mt-0.5" />
            <p>{data.financialAccuracyNotice}</p>
          </div>

          {/* Primary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <GrowthMetricCard
              label="Total Platform Revenue"
              value={formatInrPaise(data.revenue.totalPlatformRevenuePaise)}
              subtext="Commission + Subscriptions + Featured"
              accent
            />
            <GrowthMetricCard
              label="Captured Booking Volume"
              value={formatInrPaise(data.revenue.capturedCustomerPaymentsPaise)}
              subtext={`Net of refunds: ${formatInrPaise(data.revenue.refundAdjustedBookingVolumePaise)}`}
            />
            <GrowthMetricCard
              label="Customer Registrations"
              value={data.acquisition.newCustomerRegistrations}
              subtext={`First-booking conversion: ${data.acquisition.firstBookingConversionRatePercent}%`}
            />
            <GrowthMetricCard
              label="Active Subscriptions"
              value={data.subscriptions.activeSubscriptions}
              subtext={`Trialing: ${data.subscriptions.trialingSubscriptions} · Past due: ${data.subscriptions.pastDueSubscriptions}`}
            />
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <RevenueBreakdownChart
              items={[
                {
                  label: 'Captured Customer Payments',
                  amountPaise: data.revenue.capturedCustomerPaymentsPaise,
                  colorClass: 'bg-brand-navy',
                },
                {
                  label: 'Owner Net Earnings',
                  amountPaise: data.revenue.ownerNetEarningsPaise,
                  colorClass: 'bg-brand-teal',
                },
                {
                  label: 'Platform Commission Revenue',
                  amountPaise: data.revenue.platformCommissionRevenuePaise,
                  colorClass: 'bg-emerald-500',
                },
                {
                  label: 'Owner Subscription Revenue',
                  amountPaise: data.revenue.subscriptionRevenuePaise,
                  colorClass: 'bg-sky-500',
                },
                {
                  label: 'Featured Visibility Revenue',
                  amountPaise: data.revenue.promotionFeaturedRevenuePaise,
                  colorClass: 'bg-indigo-500',
                },
                {
                  label: 'Processed Refunds Deducted',
                  amountPaise: data.revenue.processedRefundsPaise,
                  colorClass: 'bg-amber-500',
                },
                {
                  label: 'Promotional Discounts Granted',
                  amountPaise: data.revenue.promotionalDiscountsGrantedPaise,
                  colorClass: 'bg-slate-400',
                },
              ]}
            />

            <div className="grid sm:grid-cols-2 gap-4">
              <Card className="border-slate-200">
                <CardContent className="p-4 space-y-2 text-xs">
                  <h3 className="font-heading text-sm font-bold text-brand-navy">
                    Booking Funnel &amp; Retention
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Bookings</span>
                    <span className="font-bold">{data.bookings.totalBookings}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Completed</span>
                    <span className="font-bold text-brand-teal">{data.bookings.completedBookings}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Cancellation Rate</span>
                    <span className="font-bold">{data.bookings.cancellationRatePercent}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Repeat Booking Rate</span>
                    <span className="font-bold">{data.bookings.repeatBookingRatePercent}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Avg Booking Value</span>
                    <span className="font-bold">
                      {formatInrPaise(data.bookings.averageBookingValuePaise)}
                    </span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-slate-200">
                <CardContent className="p-4 space-y-2 text-xs">
                  <h3 className="font-heading text-sm font-bold text-brand-navy">
                    Referral &amp; Loyalty Performance
                  </h3>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Referral Signups</span>
                    <span className="font-bold">{data.referrals.referralRegistrations}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Qualified Referrals</span>
                    <span className="font-bold text-brand-teal">{data.referrals.qualifiedReferrals}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Conversion Rate</span>
                    <span className="font-bold">{data.referrals.referralConversionRatePercent}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Points Issued</span>
                    <span className="font-bold">{data.referrals.totalPointsIssued}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Fraud Flags</span>
                    <span className="font-bold text-amber-700">{data.referrals.fraudFlagsCount}</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-slate-200 sm:col-span-2">
                <CardContent className="p-4 space-y-2 text-xs">
                  <h3 className="font-heading text-sm font-bold text-brand-navy">
                    Pending Obligations &amp; Owner Ecosystem
                  </h3>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <p className="text-slate-500">Pending Payment Obligations</p>
                      <p className="font-bold text-brand-navy">
                        {formatInrPaise(data.revenue.pendingPaymentObligationsPaise)} (
                        {data.revenue.pendingPaymentObligationsCount})
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Active Owners</p>
                      <p className="font-bold text-brand-navy">
                        {data.owners.activeOwners} ({data.owners.averageBookingsPerOwner} avg bookings)
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Failed Subscription Renewals</p>
                      <p className="font-bold text-amber-700">
                        {data.subscriptions.failedRenewalsCount}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
