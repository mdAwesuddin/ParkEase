import { CheckCircle2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { RecommendationScoreBreakdown } from '@/features/ai/aiTypes'

export function RecommendationExplanation({
  explanations,
  score,
  breakdown,
  personalizationApplied,
}: {
  explanations: string[]
  score: number
  breakdown: RecommendationScoreBreakdown
  personalizationApplied: boolean
}) {
  return (
    <div className="space-y-2" data-testid="recommendation-explanation">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="teal" className="text-[11px] tabular-nums">
          Match Score {score}/100
        </Badge>
        {personalizationApplied && (
          <Badge variant="amber" className="text-[10px]">
            Personalized
          </Badge>
        )}
      </div>

      <ul className="space-y-1">
        {explanations.map((reason) => (
          <li key={reason} className="flex items-start gap-1.5 text-xs text-slate-600">
            <CheckCircle2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand-teal" />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[10px] text-slate-400 tabular-nums">
        <span>Distance {breakdown.distanceScore}/22</span>
        <span>Price {breakdown.priceScore}/18</span>
        <span>Availability {breakdown.availabilityScore}/20</span>
        <span>Amenities {breakdown.amenityScore}/12</span>
        <span>Quality {breakdown.qualityScore}/10</span>
        {breakdown.preferenceBonus > 0 && <span>Prefs +{breakdown.preferenceBonus}</span>}
      </div>
    </div>
  )
}
