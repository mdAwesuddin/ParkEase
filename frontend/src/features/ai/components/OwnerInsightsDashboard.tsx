import { useState } from 'react'
import { BarChart3, Clock, IndianRupee, Loader2, Sparkles, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  useGetOwnerDemandForecastQuery,
  useGetOwnerInsightsQuery,
  useGetOwnerPricingRecommendationsQuery,
} from '@/features/ai/aiApi'
import { DemandForecastChart } from './DemandForecastChart'
import { PricingRecommendationCard } from './PricingRecommendationCard'

export function OwnerInsightsDashboard() {
  const [selectedListingId, setSelectedListingId] = useState<string>('')
  const [days, setDays] = useState<number>(30)
  const [horizonDays, setHorizonDays] = useState<number>(7)

  const listingParam = selectedListingId || undefined
  const { data: insights, isLoading: loadingInsights } = useGetOwnerInsightsQuery({
    listingId: listingParam,
    days,
  })
  const { data: forecast, isLoading: loadingForecast } = useGetOwnerDemandForecastQuery({
    listingId: listingParam,
    horizonDays,
  })
  const { data: pricingData, isLoading: loadingPricing } = useGetOwnerPricingRecommendationsQuery({
    listingId: listingParam,
  })

  return (
    <div className="space-y-6" data-testid="owner-insights-dashboard">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedListingId}
            onChange={(e) => setSelectedListingId(e.target.value)}
            aria-label="Filter by parking listing"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-brand-navy"
          >
            <option value="">All My Listings</option>
            {insights?.listings?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} ({l.city})
              </option>
            ))}
          </select>

          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            aria-label="Analytics period"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-brand-navy"
          >
            <option value={7}>Last 7 Days</option>
            <option value={30}>Last 30 Days</option>
            <option value={90}>Last 90 Days</option>
          </select>

          <select
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value))}
            aria-label="Forecast horizon"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-brand-navy"
          >
            <option value={7}>7-Day Forecast</option>
            <option value={14}>14-Day Forecast</option>
          </select>
        </div>

        <Badge variant={insights?.aiEnhanced ? 'teal' : 'neutral'} className="text-[11px]">
          {insights?.aiEnhanced ? `AI-Assisted (${insights.providerUsed})` : 'Verified Data Engine'}
        </Badge>
      </div>

      {/* KPI Metrics & AI Summary */}
      {loadingInsights ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
          Loading verified booking and Phase 5 revenue metrics…
        </div>
      ) : insights?.metrics ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <BarChart3 className="h-3.5 w-3.5 text-brand-teal" />
                Total / Completed Bookings
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {insights.metrics.totalBookings}{' '}
                <span className="text-sm font-medium text-slate-400">
                  / {insights.metrics.completedBookings}
                </span>
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Cancellation rate: {insights.metrics.cancellationRatePct}%
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <IndianRupee className="h-3.5 w-3.5 text-brand-teal" />
                Verified Net Revenue
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {insights.metrics.revenue.netEarningsFormatted}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Pending uncollected: {insights.metrics.revenue.pendingUncollectedFormatted}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5 text-brand-teal" />
                Real Booked Occupancy
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {insights.metrics.occupancyRatePct}%
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                {insights.metrics.bookedBayHours}h booked across {insights.metrics.totalConfiguredBays} bays
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-brand-teal" />
                Avg Booking Duration
              </p>
              <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
                {insights.metrics.averageDurationMinutes} min
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                No-show rate: {insights.metrics.noShowRatePct}%
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-brand-teal/25 bg-brand-teal-soft/50 p-5 space-y-3">
            <h2 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-brand-teal" />
              Business &amp; Demand Insights
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">{insights.summary}</p>
            {insights.insights.length > 0 && (
              <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
                {insights.insights.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-slate-500">{insights.metrics.revenue.sourceOfTruth}</p>
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          {insights?.insufficientDataMessage ?? 'No owner analytics available yet.'}
        </div>
      )}

      {/* Demand Forecasting */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-brand-navy">Parking Demand Forecasting</h2>
        {loadingForecast ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
            Computing chronological demand forecast…
          </div>
        ) : forecast ? (
          <DemandForecastChart forecast={forecast} />
        ) : null}
      </section>

      {/* Advisory Smart Pricing Recommendations */}
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-brand-navy">
            Advisory Smart Pricing Recommendations
          </h2>
          <p className="text-xs text-slate-500">
            Owner-set prices remain authoritative. Parqorbit never modifies pricing automatically.
          </p>
        </div>

        {loadingPricing ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
            Analyzing listing pricing and comparable public listings…
          </div>
        ) : pricingData && pricingData.recommendations.length > 0 ? (
          <div className="grid md:grid-cols-2 gap-4">
            {pricingData.recommendations.map((rec) => (
              <PricingRecommendationCard key={rec.id} item={rec} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
            No pricing recommendations available yet. Configure pricing on at least one listing.
          </div>
        )}
      </section>
    </div>
  )
}
