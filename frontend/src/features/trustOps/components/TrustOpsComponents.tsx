import { useState } from 'react'
import { Download, Eye, FileText, Flag, Loader2, MessageSquare, Star } from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { extractApiError } from '@/features/auth/authApi'
import type { AccountStatus, OwnerVerificationStatus } from '@/features/auth/authTypes'
import { useSubmitMarketplaceReportMutation } from '@/features/trustOps/trustOpsApi'
import type {
  CustomerReviewDto,
  DisputeStatus,
  DocumentReviewStatus,
  OwnerDocumentDto,
  OwnerVerificationHistoryDto,
  RatingSummaryDto,
  ReportCategory,
  ReportStatus,
  ReportTargetType,
  RiskFlagStatus,
  RiskSeverity,
  SupportTicketStatus,
} from '@/features/trustOps/trustOpsTypes'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1'

export function OwnerVerificationStatusBadge({ status }: { status: OwnerVerificationStatus }) {
  const styles: Record<OwnerVerificationStatus, string> = {
    INCOMPLETE: 'bg-slate-100 text-slate-700 border-slate-200',
    PENDING_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
    INFORMATION_REQUESTED: 'bg-sky-50 text-sky-800 border-sky-200',
    APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${styles[status]}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const styles: Record<AccountStatus, string> = {
    ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    SUSPENDED: 'bg-rose-50 text-rose-800 border-rose-200',
    DISABLED: 'bg-slate-200 text-slate-700 border-slate-300',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${styles[status]}`}
    >
      {status}
    </span>
  )
}

export function OwnerDocumentStatusBadge({ status }: { status: DocumentReviewStatus }) {
  const styles: Record<DocumentReviewStatus, string> = {
    PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
    APPROVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    REJECTED: 'bg-rose-50 text-rose-800 border-rose-200',
    REPLACEMENT_REQUESTED: 'bg-sky-50 text-sky-800 border-sky-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${styles[status]}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export function TicketStatusBadge({ status }: { status: SupportTicketStatus }) {
  const styles: Record<SupportTicketStatus, string> = {
    OPEN: 'bg-amber-50 text-amber-800 border-amber-200',
    IN_PROGRESS: 'bg-sky-50 text-sky-800 border-sky-200',
    WAITING_FOR_USER: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    WAITING_FOR_SUPPORT: 'bg-orange-50 text-orange-800 border-orange-200',
    RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    CLOSED: 'bg-slate-100 text-slate-600 border-slate-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[status]}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export function DisputeStatusBadge({ status }: { status: DisputeStatus }) {
  const styles: Record<DisputeStatus, string> = {
    OPEN: 'bg-rose-50 text-rose-800 border-rose-200',
    UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
    WAITING_FOR_INFO: 'bg-sky-50 text-sky-800 border-sky-200',
    RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    DISMISSED: 'bg-slate-100 text-slate-600 border-slate-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[status]}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const styles: Record<ReportStatus, string> = {
    NEW: 'bg-rose-50 text-rose-800 border-rose-200',
    UNDER_REVIEW: 'bg-amber-50 text-amber-800 border-amber-200',
    ESCALATED: 'bg-purple-50 text-purple-800 border-purple-200',
    RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    DISMISSED: 'bg-slate-100 text-slate-600 border-slate-200',
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[status]}`}
    >
      {status.replace(/_/g, ' ')}
    </span>
  )
}

export function OperationalRiskBadge({
  severity,
  status,
}: {
  severity: RiskSeverity
  status?: RiskFlagStatus
}) {
  const styles: Record<RiskSeverity, string> = {
    LOW: 'bg-slate-100 text-slate-700 border-slate-200',
    MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
    HIGH: 'bg-rose-50 text-rose-800 border-rose-200',
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[severity]}`}
    >
      {severity}
      {status ? ` · ${status}` : ''}
    </span>
  )
}

export function VerificationHistoryTimeline({
  items,
}: {
  items: OwnerVerificationHistoryDto[]
}) {
  if (items.length === 0) {
    return (
      <p className="text-xs text-slate-500">No verification review history recorded yet.</p>
    )
  }
  return (
    <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
      {items.map((item) => (
        <li key={item.id} className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-brand-navy">{item.action.replace(/_/g, ' ')}</span>
            <span className="text-slate-400">
              {item.previousStatus} → {item.newStatus}
            </span>
            <span className="text-[11px] text-slate-400">
              {new Date(item.createdAt).toLocaleString()}
            </span>
          </div>
          {item.reason && <p className="text-xs text-slate-600">{item.reason}</p>}
          {item.actorEmail && (
            <p className="text-[11px] text-slate-400">By {item.actorEmail}</p>
          )}
        </li>
      ))}
    </ol>
  )
}

/**
 * Authenticated private document preview/download control.
 * Streams files via Authorization Bearer header + credentials: include (never exposes public URLs).
 */
export function PrivateFileActions({
  endpointPath,
  fileName,
  mimeType,
}: {
  endpointPath: string
  fileName: string
  mimeType: string
}) {
  const accessToken = useAppSelector((s) => s.auth.accessToken)
  const [busy, setBusy] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const fetchBlob = async (preview: boolean) => {
    setBusy(true)
    setErr(null)
    try {
      const res = await fetch(
        `${API_BASE_URL}${endpointPath}${preview ? '?preview=true' : ''}`,
        {
          credentials: 'include',
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        },
      )
      if (!res.ok) throw new Error('Unable to access private file.')
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      if (preview) {
        setPreviewUrl(objectUrl)
      } else {
        const a = document.createElement('a')
        a.href = objectUrl
        a.download = fileName
        a.click()
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Download failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void fetchBlob(true)}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
          Preview
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => void fetchBlob(false)}
        >
          <Download className="h-3.5 w-3.5" />
          Download
        </Button>
      </div>
      {err && <p className="text-[11px] text-red-600">{err}</p>}
      {previewUrl && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-600">
            <span className="truncate font-semibold">{fileName}</span>
            <button
              type="button"
              className="text-brand-teal font-semibold hover:underline"
              onClick={() => {
                URL.revokeObjectURL(previewUrl)
                setPreviewUrl(null)
              }}
            >
              Close Preview
            </button>
          </div>
          {mimeType.startsWith('image/') ? (
            <img
              src={previewUrl}
              alt={fileName}
              className="max-h-72 rounded-lg object-contain border border-slate-200 bg-white"
            />
          ) : (
            <iframe
              src={previewUrl}
              title={fileName}
              className="w-full h-72 rounded-lg border border-slate-200 bg-white"
            />
          )}
        </div>
      )}
    </div>
  )
}

export function OwnerDocumentRow({
  doc,
  endpointPath,
  adminActions,
}: {
  doc: OwnerDocumentDto
  endpointPath: string
  adminActions?: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-teal-soft text-brand-teal">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-brand-navy">
                {doc.label || doc.category.replace(/_/g, ' ')}
              </p>
              <OwnerDocumentStatusBadge status={doc.reviewStatus} />
              {!doc.isActive && <Badge variant="neutral">Replaced</Badge>}
            </div>
            <p className="text-xs text-slate-500">
              {doc.originalFileName} · {(doc.fileSizeBytes / 1024).toFixed(1)} KB ·{' '}
              {new Date(doc.createdAt).toLocaleDateString()}
            </p>
            {doc.reviewReason && (
              <p className="mt-1 text-xs text-rose-700">Review note: {doc.reviewReason}</p>
            )}
          </div>
        </div>
        {adminActions}
      </div>
      <PrivateFileActions
        endpointPath={endpointPath}
        fileName={doc.originalFileName}
        mimeType={doc.mimeType}
      />
    </div>
  )
}

export function RatingSummary({ summary }: { summary: RatingSummaryDto | null }) {
  if (!summary || summary.reviewCount === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 text-xs text-slate-500">
        No verified customer reviews yet. Reviews can only be submitted after a completed booking.
      </div>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
      <div className="text-center sm:text-left">
        <div className="flex items-center justify-center sm:justify-start gap-1.5">
          <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
          <span className="font-heading text-3xl font-extrabold text-brand-navy">
            {summary.averageRating?.toFixed(1) ?? '—'}
          </span>
          <span className="text-xs text-slate-500">/ 5</span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">
          Based on {summary.reviewCount} verified booking review{summary.reviewCount === 1 ? '' : 's'}
        </p>
      </div>
      <div className="sm:col-span-2 space-y-1.5">
        {([5, 4, 3, 2, 1] as const).map((star) => {
          const count = summary.distribution[star] ?? 0
          const pct = summary.reviewCount > 0 ? Math.round((count / summary.reviewCount) * 100) : 0
          return (
            <div key={star} className="flex items-center gap-2 text-xs">
              <span className="w-8 font-semibold text-slate-600">{star}★</span>
              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full bg-amber-400 rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-8 text-right text-slate-500 tabular-nums">{count}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function ReviewCard({
  review,
  showReportButton = false,
}: {
  review: CustomerReviewDto
  showReportButton?: boolean
}) {
  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`h-3.5 w-3.5 ${
                    n <= review.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
                  }`}
                />
              ))}
              <span className="ml-1.5 text-xs font-bold text-brand-navy">{review.authorName}</span>
            </div>
            {review.title && (
              <p className="mt-1 text-sm font-bold text-brand-navy">{review.title}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">
              {new Date(review.createdAt).toLocaleDateString()}
            </span>
            {showReportButton && (
              <ReportModalButton
                targetType="REVIEW"
                targetId={review.id}
                label="Report"
                compact
              />
            )}
          </div>
        </div>
        <p className="text-sm text-slate-700 leading-relaxed">{review.comment}</p>
        {review.ownerResponse && (
          <div className="rounded-xl border border-brand-teal/20 bg-brand-teal-soft/50 p-3 space-y-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-teal">
              <MessageSquare className="h-3.5 w-3.5" />
              Owner Response
            </p>
            <p className="text-xs text-slate-700">{review.ownerResponse.body}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const REPORT_CATEGORIES: Array<{ value: ReportCategory; label: string }> = [
  { value: 'INCORRECT_LISTING_INFO', label: 'Incorrect listing information' },
  { value: 'MISLEADING_PRICING', label: 'Misleading pricing' },
  { value: 'UNSAFE_LOCATION', label: 'Unsafe parking location' },
  { value: 'FRAUD_OR_SUSPICIOUS', label: 'Fraud or suspicious activity' },
  { value: 'ABUSIVE_BEHAVIOR', label: 'Abusive behavior' },
  { value: 'FAKE_REVIEW', label: 'Fake or misleading review' },
  { value: 'SPAM', label: 'Spam' },
  { value: 'OTHER', label: 'Other concern' },
]

export function ReportModalButton({
  targetType,
  targetId,
  label = 'Report Issue',
  compact = false,
}: {
  targetType: ReportTargetType
  targetId: string
  label?: string
  compact?: boolean
}) {
  const user = useAppSelector((s) => s.auth.user)
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<ReportCategory>('INCORRECT_LISTING_INFO')
  const [description, setDescription] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitReport, { isLoading }] = useSubmitMarketplaceReportMutation()

  if (!user) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    setError(null)
    try {
      await submitReport({
        targetType,
        targetId,
        category,
        description: description.trim() || undefined,
      }).unwrap()
      setFeedback('Report submitted privately to Parqorbit Trust & Safety.')
      setDescription('')
    } catch (err) {
      setError(extractApiError(err).message)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant={compact ? 'ghost' : 'outline'}>
          <Flag className="h-3.5 w-3.5 text-slate-500" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Submit Trust &amp; Safety Report</DialogTitle>
          <DialogDescription>
            Your identity is kept private from the reported party. Parqorbit operations will review
            this report.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-brand-navy">Report Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ReportCategory)}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              {REPORT_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-brand-navy">Details (optional)</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Explain what happened or what information appears inaccurate…"
              className="w-full rounded-xl border border-slate-200 p-3 text-xs"
            />
          </div>
          {feedback && (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
              {feedback}
            </p>
          )}
          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? 'Submitting…' : 'Submit Report'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
