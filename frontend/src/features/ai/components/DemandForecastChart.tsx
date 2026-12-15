import { AlertTriangle, Calendar, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { OwnerDemandForecast } from '@/features/ai/aiTypes'

export function DemandForecastChart({ forecast }: { forecast: OwnerDemandForecast }) {
  if (forecast.insufficientData) {
    return (
      <div
        className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 space-y-3"
        data-testid="demand-forecast-insufficient"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-brand-navy">
              More Historical Booking Data Required for Forecasting
            </h3>
            <p className="text-xs text-slate-700 leading-relaxed">{forecast.reason}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl bg-white p-3 border border-amber-100">
            <p className="text-[11px] text-slate-500">Observed Span</p>
            <p className="text-base font-bold text-brand-navy tabular-nums">
              {forecast.historicalStats.observedSpanDays ?? 0} day(s)
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 border border-amber-100">
            <p className="text-[11px] text-slate-500">Non-Cancelled Bookings</p>
            <p className="text-base font-bold text-brand-navy tabular-nums">
              {forecast.historicalStats.nonCancelledBookings}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 border border-amber-100">
            <p className="text-[11px] text-slate-500">Avg Daily Bookings</p>
            <p className="text-base font-bold text-brand-navy tabular-nums">
              {forecast.historicalStats.averageDailyBookings ?? 0}
            </p>
          </div>
          <div className="rounded-xl bg-white p-3 border border-amber-100">
            <p className="text-[11px] text-slate-500">Cancellation Rate</p>
            <p className="text-base font-bold text-brand-navy tabular-nums">
              {forecast.historicalStats.historicalCancellationRatePct ?? 0}%
            </p>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">{forecast.disclaimer}</p>
      </div>
    )
  }

  const maxUpper = Math.max(1, ...forecast.dailyForecast.map((d) => d.upperBound))

  return (
    <div
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      data-testid="demand-forecast-chart"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-brand-teal" />
            Next {forecast.horizonDays}-Day Parking Demand Forecast
          </h3>
          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
            <Calendar className="h-3.5 w-3.5" />
            {forecast.periodStart.slice(0, 10)} to {forecast.periodEnd.slice(0, 10)} • Generated{' '}
            {new Date(forecast.generatedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="teal" className="text-[11px]">
            Confidence: {forecast.confidenceLevel}
          </Badge>
          {forecast.backtestMae !== null && (
            <Badge variant="neutral" className="text-[11px] tabular-nums">
              Holdout MAE: {forecast.backtestMae}
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {forecast.dailyForecast.map((day) => {
          const expectedPct = Math.round((day.expectedBookings / maxUpper) * 100)
          const upperPct = Math.round((day.upperBound / maxUpper) * 100)
          return (
            <div key={day.date} className="grid grid-cols-12 items-center gap-2 text-xs">
              <div className="col-span-4 sm:col-span-3 font-medium text-brand-navy truncate">
                {day.dayOfWeek.slice(0, 3)}, {day.date}
              </div>
              <div className="col-span-5 sm:col-span-6">
                <div className="relative h-5 rounded-lg bg-slate-100 overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 bg-brand-teal/20 rounded-lg"
                    style={{ width: `${Math.max(4, upperPct)}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 bg-brand-teal rounded-lg"
                    style={{ width: `${Math.max(4, expectedPct)}%` }}
                  />
                </div>
              </div>
              <div className="col-span-3 text-right tabular-nums text-slate-700">
                <span className="font-bold text-brand-navy">{day.expectedBookings}</span>
                <span className="text-[10px] text-slate-400 ml-1">
                  ({day.lowerBound}–{day.upperBound})
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {forecast.weekdayVsWeekend && (
        <div className="flex flex-wrap gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <span>
            Weekday avg: <strong className="text-brand-navy">{forecast.weekdayVsWeekend.weekdayAverage}/day</strong>
          </span>
          <span>
            Weekend avg: <strong className="text-brand-navy">{forecast.weekdayVsWeekend.weekendAverage}/day</strong>
          </span>
          <span>
            Stronger segment: <strong className="text-brand-teal">{forecast.weekdayVsWeekend.strongerSegment}</strong>
          </span>
        </div>
      )}

      <p className="text-[11px] text-slate-400">{forecast.disclaimer}</p>
    </div>
  )
}
