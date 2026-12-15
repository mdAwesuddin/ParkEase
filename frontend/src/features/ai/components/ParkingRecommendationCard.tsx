import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useSubmitRecommendationFeedbackMutation } from '@/features/ai/aiApi'
import type { RecommendedListingItem } from '@/features/ai/aiTypes'
import { RecommendationExplanation } from './RecommendationExplanation'

export function ParkingRecommendationCard({
  item,
  coordsSuffix = '',
}: {
  item: RecommendedListingItem
  coordsSuffix?: string
}) {
  const [feedbackSent, setFeedbackSent] = useState<'HELPFUL' | 'NOT_HELPFUL' | null>(null)
  const [submitFeedback] = useSubmitRecommendationFeedbackMutation()

  const handleFeedback = async (kind: 'HELPFUL' | 'NOT_HELPFUL') => {
    setFeedbackSent(kind)
    try {
      await submitFeedback({
        listingId: item.listing.id,
        feedbackKind: kind,
        rankPosition: item.rankPosition,
        scoreSnapshot: item.score,
      }).unwrap()
    } catch {
      // Keep UI non-blocking
    }
  }

  return (
    <div
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-3"
      data-testid="parking-recommendation-card"
    >
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <Badge variant="default" className="text-[10px]">
                #{item.rankPosition} Recommended
              </Badge>
              <Badge variant="neutral" className="text-[10px]">
                {item.listing.category.replace(/_/g, ' ')}
              </Badge>
            </div>
            <h3 className="text-sm font-bold text-brand-navy leading-snug">
              {item.listing.title}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              {item.listing.addressLine1}, {item.listing.city}
            </p>
          </div>
          <div className="text-right shrink-0">
            {item.estimatedTotalFormatted ? (
              <>
                <p className="text-sm font-bold text-brand-navy tabular-nums">
                  {item.estimatedTotalFormatted}
                </p>
                <p className="text-[10px] text-slate-500">verified quote</p>
              </>
            ) : item.listing.startingHourlyRate !== null ? (
              <>
                <p className="text-sm font-bold text-brand-navy tabular-nums">
                  ₹{item.listing.startingHourlyRate}/hr
                </p>
                <p className="text-[10px] text-slate-500">starting rate</p>
              </>
            ) : null}
          </div>
        </div>

        <RecommendationExplanation
          explanations={item.explanations}
          score={item.score}
          breakdown={item.scoreBreakdown}
          personalizationApplied={item.personalizationApplied}
        />
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleFeedback('HELPFUL')}
            aria-label="Mark recommendation helpful"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] border transition-colors ${
              feedbackSent === 'HELPFUL'
                ? 'border-brand-teal bg-brand-teal-soft text-brand-teal font-semibold'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50'
            }`}
          >
            <ThumbsUp className="h-3 w-3" />
            Helpful
          </button>
          <button
            type="button"
            onClick={() => handleFeedback('NOT_HELPFUL')}
            aria-label="Mark recommendation not helpful"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] border transition-colors ${
              feedbackSent === 'NOT_HELPFUL'
                ? 'border-amber-300 bg-amber-50 text-amber-800 font-semibold'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50'
            }`}
          >
            <ThumbsDown className="h-3 w-3" />
          </button>
        </div>

        <Button asChild size="sm" className="h-8 rounded-lg text-xs">
          <Link to={`/parking/${item.listing.id}${coordsSuffix}`}>View &amp; Book</Link>
        </Button>
      </div>
    </div>
  )
}
