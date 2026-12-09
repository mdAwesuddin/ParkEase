import { useState } from 'react'
import { CheckCircle2, Loader2, Star } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  useAdminModerateReviewMutation,
  useListAdminReviewsQuery,
} from '@/features/trustOps/trustOpsApi'
import type { ReviewStatus } from '@/features/trustOps/trustOpsTypes'

export function AdminReviewsPage() {
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | ''>('')
  const [reportedOnly, setReportedOnly] = useState(false)
  const [reasonByReview, setReasonByReview] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data, isLoading } = useListAdminReviewsQuery({
    status: statusFilter || undefined,
    reportedOnly: reportedOnly || undefined,
  })
  const [moderateReview, { isLoading: isModerating }] = useAdminModerateReviewMutation()

  const handleModerate = async (
    reviewId: string,
    status: ReviewStatus,
    targetPart: 'REVIEW' | 'OWNER_RESPONSE' = 'REVIEW',
  ) => {
    setFeedback(null)
    setErrorMsg(null)
    const reason = (reasonByReview[reviewId] || '').trim()
    if (reason.length < 5) {
      setErrorMsg('Please enter a moderation reason (min 5 characters) before taking action.')
      return
    }
    try {
      await moderateReview({ reviewId, targetPart, status, reason }).unwrap()
      setFeedback(`Updated ${targetPart.toLowerCase().replace('_', ' ')} status to ${status}.`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Review & Content Moderation"
      subtitle="Audit verified booking reviews and owner responses. Hide abusive content or reinstate approved reviews transparently."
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

      <div className="flex flex-wrap items-center gap-2">
        {(['', 'PENDING_MODERATION', 'PUBLISHED', 'HIDDEN', 'REJECTED'] as const).map((s) => (
          <Button
            key={s || 'ALL'}
            size="sm"
            variant={statusFilter === s && !reportedOnly ? 'default' : 'outline'}
            onClick={() => {
              setReportedOnly(false)
              setStatusFilter(s)
            }}
          >
            {s ? s.replace(/_/g, ' ') : 'All Reviews'}
          </Button>
        ))}
        <Button
          size="sm"
          variant={reportedOnly ? 'default' : 'outline'}
          onClick={() => {
            setStatusFilter('')
            setReportedOnly((v) => !v)
          }}
        >
          Reported Only ({data?.summary.reported ?? 0})
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading reviews…
        </div>
      ) : !data || data.reviews.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No customer reviews match this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {data.reviews.map((rev) => (
            <Card key={rev.id}>
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {rev.rating}/5
                      </span>
                      <Badge variant="outline">{rev.status}</Badge>
                      {(rev.reportsCount ?? 0) > 0 && (
                        <Badge variant="amber">{rev.reportsCount} report(s)</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm font-bold text-brand-navy">
                      {rev.title || 'Customer Review'} — {rev.listingTitle}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Booking {rev.bookingReference} · Customer {rev.customerEmail}
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(rev.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{rev.comment}</p>
                {rev.ownerResponse && (
                  <div className="rounded-xl border border-slate-200 bg-surface-soft p-3 text-xs space-y-1">
                    <p className="font-bold text-brand-navy">
                      Owner Response ({rev.ownerResponse.status})
                    </p>
                    <p className="text-slate-600">{rev.ownerResponse.body}</p>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                  <input
                    value={reasonByReview[rev.id] ?? ''}
                    onChange={(e) =>
                      setReasonByReview((prev) => ({ ...prev, [rev.id]: e.target.value }))
                    }
                    placeholder="Mandatory moderation reason…"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isModerating}
                      onClick={() => void handleModerate(rev.id, 'PUBLISHED')}
                    >
                      Publish / Reinstate
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-700 border-rose-200"
                      disabled={isModerating}
                      onClick={() => void handleModerate(rev.id, 'HIDDEN')}
                    >
                      Hide Review
                    </Button>
                    {rev.ownerResponse && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-rose-700 border-rose-200"
                        disabled={isModerating}
                        onClick={() => void handleModerate(rev.id, 'HIDDEN', 'OWNER_RESPONSE')}
                      >
                        Hide Owner Reply
                      </Button>
                    )}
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
