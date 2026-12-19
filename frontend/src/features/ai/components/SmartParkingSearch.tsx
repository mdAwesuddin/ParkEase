import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowDown, CheckCircle2, Info, MapPin, RefreshCw, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useExecuteSmartParkingSearchMutation, useGetAIStatusQuery } from '@/features/ai/aiApi'
import type { SmartSearchResponse } from '@/features/ai/aiTypes'
import { extractApiError } from '@/features/auth/authApi'
import { NaturalLanguageSearchInput } from './NaturalLanguageSearchInput'

export function SmartParkingSearch({
  coords,
  onSmartResults,
  onClearSmartResults,
}: {
  coords: { lat: number; lng: number } | null
  onSmartResults: (result: SmartSearchResponse) => void
  onClearSmartResults: () => void
}) {
  const [query, setQuery] = useState('')
  const [lastResult, setLastResult] = useState<SmartSearchResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const { data: aiStatus } = useGetAIStatusQuery()
  const [executeSmartSearch, { isLoading }] = useExecuteSmartParkingSearchMutation()

  const runSearch = async (text: string) => {
    setErrorMessage(null)
    try {
      const res = await executeSmartSearch({
        query: text,
        latitude: coords?.lat,
        longitude: coords?.lng,
        radiusKm: 15,
        limit: 20,
      }).unwrap()
      setLastResult(res)
      onSmartResults(res)
    } catch (err) {
      const parsed = extractApiError(err)
      setErrorMessage(parsed.message)
    }
  }

  const handleClear = () => {
    setQuery('')
    setLastResult(null)
    setErrorMessage(null)
    onClearSmartResults()
  }

  const interpreted = lastResult?.interpreted

  return (
    <div
      className="rounded-2xl border border-brand-teal/25 bg-gradient-to-br from-brand-teal-soft/70 via-white to-white p-4 sm:p-5 shadow-sm space-y-3"
      data-testid="smart-parking-search"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-teal text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-brand-navy">
              AI Natural-Language Parking Search
            </h2>
            <p className="text-xs text-slate-500">
              AI interprets your parking request; Parqorbit search, live availability &amp; pricing engines verify every result.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {aiStatus && !aiStatus.aiEnabled ? (
            <Badge variant="amber" className="text-[11px]">
              Standard Search Mode
            </Badge>
          ) : (
            <Badge variant="teal" className="text-[11px]">
              AI-Assisted Search
            </Badge>
          )}
        </div>
      </div>

      <NaturalLanguageSearchInput
        value={query}
        onChange={setQuery}
        onSubmit={runSearch}
        onClear={handleClear}
        isLoading={isLoading}
      />

      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMessage} — Standard parking filters below remain fully available.
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => query.trim().length >= 2 && runSearch(query.trim())}
          >
            <RefreshCw className="h-3 w-3" />
            Retry
          </Button>
        </div>
      )}

      {interpreted && (
        <div
          className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
          data-testid="nl-search-interpreted-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-navy">
              <CheckCircle2 className="h-4 w-4 text-brand-teal" />
              <span>{interpreted.interpretationSummary}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Badge variant={interpreted.aiEnhanced ? 'teal' : 'neutral'} className="text-[10px]">
                {interpreted.aiEnhanced
                  ? `AI (${interpreted.providerUsed})`
                  : 'Standard Filter Match'}
              </Badge>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-slate-500"
                onClick={handleClear}
              >
                Use Standard Search
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {interpreted.location.query && (
              <Badge variant="outline" className="text-[11px]">
                Location: {interpreted.location.query}
              </Badge>
            )}
            {interpreted.vehicleType && (
              <Badge variant="outline" className="text-[11px]">
                Vehicle: {interpreted.vehicleType.replace(/_/g, ' ')}
              </Badge>
            )}
            {interpreted.category && (
              <Badge variant="outline" className="text-[11px]">
                Type: {interpreted.category.replace(/_/g, ' ')}
              </Badge>
            )}
            {interpreted.amenities.map((code) => (
              <Badge key={code} variant="teal" className="text-[11px]">
                {code.replace(/_/g, ' ')}
              </Badge>
            ))}
            {interpreted.durationMinutes && (
              <Badge variant="outline" className="text-[11px]">
                Duration: {Math.round((interpreted.durationMinutes / 60) * 10) / 10}h
              </Badge>
            )}
            {interpreted.maxHourlyRatePaise && (
              <Badge variant="outline" className="text-[11px]">
                Max ₹{Math.round(interpreted.maxHourlyRatePaise / 100)}/hr
              </Badge>
            )}
          </div>

          {interpreted.ambiguities.length > 0 && (
            <p className="flex items-center gap-1.5 text-[11px] text-amber-700">
              <Info className="h-3.5 w-3.5 shrink-0" />
              {interpreted.ambiguities[0]}
            </p>
          )}

          {/* Immediate Smart Search Result Feedback */}
          <div className="border-t border-slate-100 pt-2.5 space-y-2.5">
            {lastResult && lastResult.listings.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-emerald-700">
                    Found {lastResult.listings.length} verified parking space
                    {lastResult.listings.length === 1 ? '' : 's'} matching your AI search
                  </p>
                  <a
                    href="#search-results-section"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-brand-teal hover:underline"
                  >
                    View on Map &amp; Full List
                    <ArrowDown className="h-3.5 w-3.5" />
                  </a>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {lastResult.listings.slice(0, 3).map((item) => (
                    <Link
                      key={item.id}
                      to={`/parking/${item.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-brand-teal/25 bg-brand-teal-soft/40 px-3 py-2.5 hover:border-brand-teal hover:bg-brand-teal-soft transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-brand-navy truncate">{item.title}</p>
                        <p className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                          <MapPin className="h-3 w-3 shrink-0 text-brand-teal" />
                          {item.addressLine1}, {item.city}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-extrabold text-brand-navy tabular-nums">
                          {item.liveQuote
                            ? item.liveQuote.formattedTotal
                            : item.startingHourlyRate !== null
                              ? `₹${item.startingHourlyRate}/hr`
                              : 'View'}
                        </p>
                        <span className="text-[10px] font-semibold text-brand-teal">
                          View &amp; Book →
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
                <span>
                  No verified parking spaces matched all extracted filters
                  {interpreted.location.query ? ` near ${interpreted.location.query}` : ''}. Try
                  broadening your query or switch to Standard Search below.
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px] bg-white"
                  onClick={handleClear}
                >
                  Show All Listings
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
