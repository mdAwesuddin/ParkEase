import { useState } from 'react'
import { CheckCircle2, Loader2, Lock, Send } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { extractApiError } from '@/features/auth/authApi'
import {
  PrivateFileActions,
  TicketStatusBadge,
} from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAdminAssignSupportTicketMutation,
  useAdminReplySupportTicketMutation,
  useAdminResolveSupportTicketMutation,
  useGetSupportTicketDetailQuery,
  useListAdminSupportTicketsQuery,
} from '@/features/trustOps/trustOpsApi'
import type { SupportTicketStatus } from '@/features/trustOps/trustOpsTypes'

export function AdminSupportPage() {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<SupportTicketStatus | ''>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [replyBody, setReplyBody] = useState('')
  const [isInternalNote, setIsInternalNote] = useState(false)
  const [resolutionSummary, setResolutionSummary] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data, isLoading } = useListAdminSupportTicketsQuery({
    search: search.trim() || undefined,
    status: statusFilter || undefined,
  })
  const { data: detail } = useGetSupportTicketDetailQuery(selectedId ?? '', { skip: !selectedId })

  const [assignTicket] = useAdminAssignSupportTicketMutation()
  const [replyTicket, { isLoading: isReplying }] = useAdminReplySupportTicketMutation()
  const [resolveTicket, { isLoading: isResolving }] = useAdminResolveSupportTicketMutation()

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedId || !replyBody.trim()) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      await replyTicket({ ticketId: selectedId, body: replyBody.trim(), isInternalNote }).unwrap()
      setReplyBody('')
      setFeedback(isInternalNote ? 'Internal admin note saved (hidden from user).' : 'Reply sent.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Support Ticket Operations"
      subtitle="Manage Customer and Owner support requests, add private internal notes, inspect attachments, and resolve issues."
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          <div className="flex gap-2">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ticket ref, subject, email…"
              className="bg-white text-xs"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SupportTicketStatus | '')}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
            >
              <option value="">All</option>
              <option value="OPEN">Open</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="WAITING_FOR_SUPPORT">Waiting Support</option>
              <option value="WAITING_FOR_USER">Waiting User</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          {isLoading ? (
            <div className="flex items-center gap-2 py-8 justify-center text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
              Loading tickets…
            </div>
          ) : !data || data.tickets.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-center text-xs text-slate-500">
                No support tickets found.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {data.tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-colors ${
                    selectedId === t.id
                      ? 'border-brand-teal bg-brand-teal-soft/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-brand-navy">
                      {t.ticketReference}
                    </span>
                    <TicketStatusBadge status={t.status} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-brand-navy line-clamp-1">
                    {t.subject}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {t.creatorEmail} ({t.creatorRole}) · {t.priority}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7">
          {!detail ? (
            <Card>
              <CardContent className="p-10 text-center text-sm text-slate-500">
                Select a support ticket on the left to inspect conversation, attachments, and
                reply.
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="border-b border-slate-100">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-teal">
                        {detail.ticketReference}
                      </span>
                      <TicketStatusBadge status={detail.status} />
                      <Badge variant="neutral">{detail.priority}</Badge>
                    </div>
                    <CardTitle className="mt-1 text-base">{detail.subject}</CardTitle>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {detail.creatorEmail} ({detail.creatorRole}) ·{' '}
                      {detail.category.replace(/_/g, ' ')}
                      {detail.bookingReference ? ` · Booking ${detail.bookingReference}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void assignTicket({ ticketId: detail.id })}
                  >
                    Assign to Me
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-5 space-y-5">
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {detail.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-3 text-xs border ${
                        m.isInternalNote
                          ? 'border-amber-200 bg-amber-50'
                          : m.senderRole === 'ADMIN'
                            ? 'border-brand-teal/25 bg-brand-teal-soft/50'
                            : 'border-slate-200 bg-surface-soft'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-brand-navy inline-flex items-center gap-1">
                          {m.isInternalNote && <Lock className="h-3 w-3 text-amber-700" />}
                          {m.senderEmail} ({m.isInternalNote ? 'INTERNAL NOTE' : m.senderRole})
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(m.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-700 whitespace-pre-wrap">{m.body}</p>
                    </div>
                  ))}
                </div>

                {detail.attachments.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-brand-navy">
                      Private Attachments ({detail.attachments.length})
                    </p>
                    {detail.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="rounded-xl border border-slate-200 p-3 text-xs space-y-2"
                      >
                        <p className="font-semibold text-brand-navy">{att.originalFileName}</p>
                        <PrivateFileActions
                          endpointPath={`/support/attachments/${att.id}`}
                          fileName={att.originalFileName}
                          mimeType={att.mimeType}
                        />
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleReply(e)}
                  className="space-y-2.5 pt-3 border-t border-slate-100"
                >
                  <textarea
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    rows={3}
                    placeholder={
                      isInternalNote
                        ? 'Write an internal admin note (never visible to customer/owner)…'
                        : 'Write a reply to the user…'
                    }
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800">
                      <input
                        type="checkbox"
                        checked={isInternalNote}
                        onChange={(e) => setIsInternalNote(e.target.checked)}
                      />
                      Internal Admin Note (hidden from user)
                    </label>
                    <Button type="submit" size="sm" disabled={isReplying || !replyBody.trim()}>
                      <Send className="h-3.5 w-3.5" />
                      {isInternalNote ? 'Save Note' : 'Send Reply'}
                    </Button>
                  </div>
                </form>

                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                  <input
                    value={resolutionSummary}
                    onChange={(e) => setResolutionSummary(e.target.value)}
                    placeholder="Resolution / reopen summary (min 5 chars)…"
                    className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isResolving || resolutionSummary.trim().length < 5}
                    onClick={() =>
                      void resolveTicket({
                        ticketId: detail.id,
                        status: detail.status === 'RESOLVED' ? 'OPEN' : 'RESOLVED',
                        resolutionSummary: resolutionSummary.trim(),
                      })
                        .unwrap()
                        .then(() => {
                          setResolutionSummary('')
                          setFeedback('Support ticket status updated.')
                        })
                        .catch((err) => setErrorMsg(extractApiError(err).message))
                    }
                  >
                    {detail.status === 'RESOLVED' ? 'Reopen Ticket' : 'Mark Resolved'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </AdminLayout>
  )
}
