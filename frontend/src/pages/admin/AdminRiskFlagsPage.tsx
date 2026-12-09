import { useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import { OperationalRiskBadge } from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAdminReviewRiskFlagMutation,
  useListAdminRiskFlagsQuery,
} from '@/features/trustOps/trustOpsApi'
import type { RiskFlagStatus } from '@/features/trustOps/trustOpsTypes'

export function AdminRiskFlagsPage() {
  const [statusFilter, setStatusFilter] = useState<RiskFlagStatus | ''>('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data, isLoading } = useListAdminRiskFlagsQuery({ status: statusFilter || undefined })
  const [reviewFlag, { isLoading: isSaving }] = useAdminReviewRiskFlagMutation()

  const handleReview = async (flagId: string, status: 'REVIEWED' | 'ESCALATED' | 'DISMISSED') => {
    setFeedback(null)
    setErrorMsg(null)
    const note = (notes[flagId] || '').trim()
    if (note.length < 5) {
      setErrorMsg('Please provide a review note (min 5 characters).')
      return
    }
    try {
      await reviewFlag({ flagId, status, note }).unwrap()
      setFeedback(`Operational risk flag updated to ${status}.`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Operational Risk Monitoring"
      subtitle="Configurable rules-based operational flags for human review. Risk flags never automatically ban users."
    >
      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {data?.summary && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span>
            Active Rules (30d): Cancellations ≥ <strong>{data.summary.thresholds.cancellations30d}</strong> ·
            Failed Payments ≥ <strong>{data.summary.thresholds.failedPayments30d}</strong> · Reports ≥{' '}
            <strong>{data.summary.thresholds.reports30d}</strong> · No-Shows ≥{' '}
            <strong>{data.summary.thresholds.noShows30d}</strong>
          </span>
          <span className="font-bold text-rose-700">
            {data.summary.open} Open · {data.summary.escalated} Escalated
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(['', 'OPEN', 'ESCALATED', 'REVIEWED', 'DISMISSED'] as const).map((s) => (
          <Button
            key={s || 'ALL'}
            size="sm"
            variant={statusFilter === s ? 'default' : 'outline'}
            onClick={() => setStatusFilter(s)}
          >
            {s || 'All Flags'}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading operational risk flags…
        </div>
      ) : !data || data.flags.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No operational risk flags currently match this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.flags.map((flag) => (
            <Card key={flag.id}>
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <OperationalRiskBadge severity={flag.severity} status={flag.status} />
                      <span className="font-bold text-brand-navy">
                        {flag.signalType.replace(/_/g, ' ')} (Score {flag.score})
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600">{flag.summary}</p>
                    <p className="text-[11px] text-slate-400">
                      Entity: {flag.entityType}
                      {flag.userEmail ? ` · User: ${flag.userEmail}` : ''}
                      {flag.listingTitle ? ` · Listing: ${flag.listingTitle}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(flag.createdAt).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                  <input
                    value={notes[flag.id] ?? ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [flag.id]: e.target.value }))}
                    placeholder="Record operational review decision…"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <Button
                    size="sm"
                    disabled={isSaving}
                    onClick={() => void handleReview(flag.id, 'REVIEWED')}
                  >
                    Mark Reviewed
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => void handleReview(flag.id, 'ESCALATED')}
                  >
                    Escalate
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => void handleReview(flag.id, 'DISMISSED')}
                  >
                    Dismiss
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </AdminLayout>
  )
}
