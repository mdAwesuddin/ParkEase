import { useState } from 'react'
import { Check, IndianRupee, Info, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  useAcceptPricingRecommendationMutation,
  useDismissPricingRecommendationMutation,
} from '@/features/ai/aiApi'
import type { PricingRecommendationItem } from '@/features/ai/aiTypes'
import { extractApiError } from '@/features/auth/authApi'

export function PricingRecommendationCard({ item }: { item: PricingRecommendationItem }) {
  const [customInr, setCustomInr] = useState(String((item.suggestedTargetHourlyPaise / 100).toFixed(0)))
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [actedStatus, setActedStatus] = useState(item.status)

  const [acceptRec, { isLoading: isAccepting }] = useAcceptPricingRecommendationMutation()
  const [dismissRec, { isLoading: isDismissing }] = useDismissPricingRecommendationMutation()

  const handleAccept = async () => {
    setErrorMessage(null)
    setStatusMessage(null)
    const parsedInr = Number(customInr)
    if (!Number.isFinite(parsedInr) || parsedInr < 1) {
      setErrorMessage('Enter a valid hourly rate of at least ₹1.')
      return
    }
    try {
      const res = await acceptRec({
        id: item.id,
        appliedHourlyRatePaise: Math.round(parsedInr * 100),
      }).unwrap()
      setActedStatus('ACCEPTED')
      setStatusMessage(`Applied ${res.newHourlyRateFormatted}/hr and recorded in pricing history.`)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleDismiss = async () => {
    setErrorMessage(null)
    setStatusMessage(null)
    try {
      await dismissRec({ id: item.id, reason: 'Owner kept current rate' }).unwrap()
      setActedStatus('DISMISSED')
      setStatusMessage('Recommendation dismissed. Your current rate remains unchanged.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
      data-testid="pricing-recommendation-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-brand-navy">{item.listingTitle}</h3>
          <p className="text-xs text-slate-500">
            {item.city} • {item.vehicleType ? item.vehicleType.replace(/_/g, ' ') : 'Default Rate'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="neutral" className="text-[10px]">
            Confidence: {item.confidenceLevel}
          </Badge>
          <Badge
            variant={actedStatus === 'ACCEPTED' ? 'teal' : actedStatus === 'DISMISSED' ? 'outline' : 'amber'}
            className="text-[10px]"
          >
            {actedStatus}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3">
        <div>
          <p className="text-[11px] text-slate-500">Current Owner Price</p>
          <p className="text-base font-bold text-brand-navy tabular-nums">
            {item.currentHourlyRateFormatted}/hr
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">Advisory Range</p>
          <p className="text-base font-bold text-brand-teal tabular-nums">
            {item.suggestedRangeFormatted}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-slate-500">30d Activity</p>
          <p className="text-xs font-semibold text-brand-navy mt-1 tabular-nums">
            {item.historicalBookings30d} bookings • {item.estimatedOccupancy30dPct}% occ.
          </p>
        </div>
      </div>

      <div className="space-y-1.5 text-xs">
        <p className="font-semibold text-brand-navy">Supporting Factors</p>
        <ul className="list-disc pl-4 space-y-1 text-slate-600">
          {item.factors.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </div>

      {item.considerations.length > 0 && (
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 space-y-1 text-[11px] text-slate-500">
          {item.considerations.map((c) => (
            <p key={c} className="flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
              <span>{c}</span>
            </p>
          ))}
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs text-red-700 font-medium">
          {errorMessage}
        </p>
      )}
      {statusMessage && <p className="text-xs text-emerald-700 font-medium">{statusMessage}</p>}

      {actedStatus === 'SUGGESTED' && (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <div className="flex items-center gap-1.5">
            <IndianRupee className="h-3.5 w-3.5 text-slate-400" />
            <Input
              type="number"
              min={1}
              step={1}
              value={customInr}
              onChange={(e) => setCustomInr(e.target.value)}
              aria-label="Accepted hourly rate in INR"
              className="w-24 h-8 text-xs tabular-nums"
            />
            <span className="text-xs text-slate-500">/hr</span>
          </div>
          <Button
            type="button"
            size="sm"
            className="h-8 text-xs"
            disabled={isAccepting || isDismissing}
            data-testid="accept-pricing-rec-btn"
            onClick={handleAccept}
          >
            <Check className="h-3.5 w-3.5" />
            {isAccepting ? 'Applying…' : 'Accept & Update Price'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={isAccepting || isDismissing}
            onClick={handleDismiss}
          >
            <X className="h-3.5 w-3.5" />
            Keep Current Price
          </Button>
        </div>
      )}
    </div>
  )
}
