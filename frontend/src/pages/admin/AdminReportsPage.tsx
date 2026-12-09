import { useState } from 'react'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import { ReportStatusBadge } from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAdminResolveReportMutation,
  useListAdminReportsQuery,
} from '@/features/trustOps/trustOpsApi'
import type { ReportStatus } from '@/features/trustOps/trustOpsTypes'

export function AdminReportsPage() {
  const [statusFilter, setStatusFilter] = useState<ReportStatus | ''>('')
  const [notesById, setNotesById] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data, isLoading } = useListAdminReportsQuery({ status: statusFilter || undefined })
  const [resolveReport, { isLoading: isSaving }] = useAdminResolveReportMutation()

  const handleAction = async (reportId: string, nextStatus: Exclude<ReportStatus, 'NEW'>) => {
    setFeedback(null)
    setErrorMsg(null)
    const note = (notesById[reportId] || '').trim()
    if (note.length < 5) {
      setErrorMsg('Please enter an administrative action note (min 5 characters).')
      return
    }
    try {
      await resolveReport({ reportId, status: nextStatus, resolutionNote: note }).unwrap()
      setFeedback(`Report updated to ${nextStatus}.`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Marketplace Reports & Abuse Management"
      subtitle="Review user-submitted reports across listings, reviews, owners, customers, and bookings."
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

      <div className="flex flex-wrap gap-2">
        {(['', 'NEW', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'DISMISSED'] as const).map((s) => (
          <Button
            key={s || 'ALL'}
            size="sm"
            variant={statusFilter === s ? 'default' : 'outline'}
            onClick={() => setStatusFilter(s)}
          >
            {s ? s.replace(/_/g, ' ') : 'All Reports'}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading reports…
        </div>
      ) : !data || data.reports.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No marketplace reports match this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.reports.map((r) => (
            <Card key={r.id}>
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <ReportStatusBadge status={r.status} />
                      <span className="font-bold text-brand-navy">
                        {r.targetType} · {r.category.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-500">
                      Reporter: <strong>{r.reporterEmail}</strong>
                      {r.reportedUserEmail ? ` · Against: ${r.reportedUserEmail}` : ''}
                      {r.listingTitle ? ` · Listing: ${r.listingTitle}` : ''}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(r.createdAt).toLocaleString()}
                  </span>
                </div>
                {r.description && <p className="text-slate-700">{r.description}</p>}
                {r.resolutionNote && (
                  <p className="rounded-xl bg-surface-soft px-3 py-2 text-slate-600">
                    <strong>Resolution note:</strong> {r.resolutionNote}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                  <input
                    value={notesById[r.id] ?? ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    placeholder="Record review / escalation / resolution note…"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => void handleAction(r.id, 'UNDER_REVIEW')}
                    >
                      Under Review
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => void handleAction(r.id, 'ESCALATED')}
                    >
                      Escalate
                    </Button>
                    <Button
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void handleAction(r.id, 'RESOLVED')}
                    >
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => void handleAction(r.id, 'DISMISSED')}
                    >
                      Dismiss
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </AdminLayout>
  )
}
