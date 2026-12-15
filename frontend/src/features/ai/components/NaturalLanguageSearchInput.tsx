import { Loader2, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const EXAMPLE_QUERIES = [
  'Find covered car parking near Gachibowli',
  'Two-wheeler parking near Hitech City for 3 hours',
  'Secure parking with CCTV under ₹100/hr',
  'EV charging parking for tomorrow morning',
] as const

export function NaturalLanguageSearchInput({
  value,
  onChange,
  onSubmit,
  onClear,
  isLoading,
  disabled,
}: {
  value: string
  onChange: (next: string) => void
  onSubmit: (query: string) => void
  onClear: () => void
  isLoading: boolean
  disabled?: boolean
}) {
  return (
    <div className="space-y-2.5">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (value.trim().length >= 2) {
            onSubmit(value.trim())
          }
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <div className="relative flex-1">
          <Sparkles className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-teal" />
          <Input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder='Describe what you need, e.g. "Covered car parking with CCTV near Gachibowli for 3 hours"'
            aria-label="Natural language parking search"
            data-testid="nl-search-input"
            className="pl-10 pr-9 h-11 rounded-xl border-slate-200 bg-white text-sm"
            maxLength={600}
            disabled={disabled}
          />
          {value && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear smart search query"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <Button
          type="submit"
          disabled={disabled || isLoading || value.trim().length < 2}
          data-testid="nl-search-submit"
          className="h-11 rounded-xl px-5"
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Interpreting…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Smart Search
            </>
          )}
        </Button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mr-1">
          Try:
        </span>
        {EXAMPLE_QUERIES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              onChange(sample)
              onSubmit(sample)
            }}
            className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 transition-colors hover:border-brand-teal hover:bg-brand-teal-soft hover:text-brand-navy"
          >
            {sample}
          </button>
        ))}
      </div>
    </div>
  )
}
