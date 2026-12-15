import { useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck, Sparkles, Wand2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  useGenerateListingDescriptionMutation,
  useImproveListingDescriptionMutation,
} from '@/features/ai/aiApi'
import type { ListingWriterDraft } from '@/features/ai/aiTypes'
import { extractApiError } from '@/features/auth/authApi'
import type {
  ListingVehicleType as VehicleType,
  ParkingCategory,
} from '@/features/parking/parkingTypes'

export function ListingAIWriter({
  title,
  category,
  city,
  addressLine1,
  landmark,
  capacities,
  amenityCodes,
  operatingHoursSummary,
  hourlyRateInr,
  dailyRateInr,
  currency,
  paymentPolicy,
  rules,
  entranceInstructions,
  existingDescription,
  onApplyTitle,
  onApplyDescription,
}: {
  title: string
  category: ParkingCategory
  city: string
  addressLine1: string
  landmark: string
  capacities: Array<{ vehicleType: VehicleType; totalCapacity: number; maxHeightCm?: number | null }>
  amenityCodes: string[]
  operatingHoursSummary: string
  hourlyRateInr?: number
  dailyRateInr?: number
  currency: string
  paymentPolicy: 'UPFRONT' | 'AFTER_PARKING' | 'BOTH'
  rules: string
  entranceInstructions: string
  existingDescription: string
  onApplyTitle: (nextTitle: string) => void
  onApplyDescription: (nextDescription: string) => void
}) {
  const [tone, setTone] = useState<'PROFESSIONAL' | 'FRIENDLY' | 'CONCISE'>('PROFESSIONAL')
  const [draft, setDraft] = useState<ListingWriterDraft | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null)

  const [generateDesc, { isLoading: isGenerating }] = useGenerateListingDescriptionMutation()
  const [improveDesc, { isLoading: isImproving }] = useImproveListingDescriptionMutation()
  const isBusy = isGenerating || isImproving

  const buildInputPayload = () => ({
    title,
    category,
    city: city.trim() || 'Hyderabad',
    addressLine1,
    landmark,
    capacities: capacities.length > 0 ? capacities : [{ vehicleType: 'SEDAN', totalCapacity: 10 }],
    amenityCodes,
    operatingHoursSummary,
    hourlyRateInr: hourlyRateInr && hourlyRateInr > 0 ? hourlyRateInr : undefined,
    dailyRateInr: dailyRateInr && dailyRateInr > 0 ? dailyRateInr : undefined,
    currency: currency || 'INR',
    paymentPolicy,
    rules,
    entranceInstructions,
    existingDescription,
    tone,
  })

  const handleRun = async (mode: 'generate' | 'improve') => {
    setErrorMessage(null)
    setAppliedNotice(null)
    try {
      const payload = buildInputPayload()
      const res =
        mode === 'improve'
          ? await improveDesc(payload).unwrap()
          : await generateDesc(payload).unwrap()
      setDraft(res)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div
      className="rounded-2xl border border-brand-teal/25 bg-brand-teal-soft/50 p-4 space-y-3"
      data-testid="listing-ai-writer"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-brand-teal" />
          <div>
            <h3 className="text-sm font-bold text-brand-navy">AI Listing Writing Assistant</h3>
            <p className="text-xs text-slate-500">
              Generates clear titles, descriptions &amp; highlights strictly from your entered capacities, amenities &amp; pricing. Never invents features or auto-publishes.
            </p>
          </div>
        </div>
        <select
          value={tone}
          onChange={(e) => setTone(e.target.value as 'PROFESSIONAL' | 'FRIENDLY' | 'CONCISE')}
          aria-label="Writing tone"
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-brand-navy"
        >
          <option value="PROFESSIONAL">Professional tone</option>
          <option value="FRIENDLY">Friendly tone</option>
          <option value="CONCISE">Concise tone</option>
        </select>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={isBusy}
          data-testid="ai-writer-generate-btn"
          onClick={() => handleRun('generate')}
        >
          {isGenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Generate from Listing Details
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isBusy || existingDescription.trim().length < 5}
          data-testid="ai-writer-improve-btn"
          onClick={() => handleRun('improve')}
        >
          {isImproving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          Improve Current Description
        </Button>
      </div>

      {errorMessage && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {errorMessage}
        </p>
      )}

      {appliedNotice && (
        <p className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {appliedNotice}
        </p>
      )}

      {draft && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          data-testid="listing-ai-writer-result"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-navy">
              <ShieldCheck className="h-4 w-4 text-brand-teal" />
              Fact-Checked Draft Ready (Editable)
            </div>
            <Badge variant={draft.aiEnhanced ? 'teal' : 'neutral'} className="text-[10px]">
              {draft.aiEnhanced ? `AI (${draft.providerUsed})` : 'Grounded Template Engine'}
            </Badge>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
              Suggested Titles (click to apply)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {draft.titleSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    onApplyTitle(suggestion)
                    setAppliedNotice('Title applied — you can still edit it freely before saving.')
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-brand-navy hover:border-brand-teal hover:bg-brand-teal-soft transition-colors"
                >
                  + {suggestion}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Suggested Description
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                data-testid="ai-writer-apply-desc-btn"
                onClick={() => {
                  onApplyDescription(draft.description)
                  setAppliedNotice(
                    'Description applied into the editable form field. Review before saving or submitting.',
                  )
                }}
              >
                Use Description
              </Button>
            </div>
            <p className="whitespace-pre-wrap rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed">
              {draft.description}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                Listing Highlights
              </p>
              <ul className="space-y-1 text-slate-600 list-disc pl-4">
                {draft.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                Short Summary
              </p>
              <p className="text-slate-600">{draft.shortSummary}</p>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">{draft.disclaimer}</p>
        </div>
      )}
    </div>
  )
}
