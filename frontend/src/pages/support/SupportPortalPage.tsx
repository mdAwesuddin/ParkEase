import { useState, type FormEvent } from 'react'
import { Bot, CheckCircle2, LifeBuoy, Loader2, Paperclip, Scale, Send } from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ParkingAssistant } from '@/features/ai/components/ParkingAssistant'
import { extractApiError } from '@/features/auth/authApi'
import {
  DisputeStatusBadge,
  PrivateFileActions,
  TicketStatusBadge,
} from '@/features/trustOps/components/TrustOpsComponents'
import {
  useCreateSupportTicketMutation,
  useGetSupportTicketDetailQuery,
  useListUserDisputesQuery,
  useListUserSupportTicketsQuery,
  useReplyToSupportTicketMutation,
  useUploadSupportAttachmentMutation,
} from '@/features/trustOps/trustOpsApi'
import type {
  SupportTicketCategory,
  SupportTicketPriority,
} from '@/features/trustOps/trustOpsTypes'

export function SupportPortalPage({
  defaultTab = 'tickets',
  portalLabel = 'Customer Support & Disputes',
}: {
  defaultTab?: 'tickets' | 'disputes' | 'assistant'
  portalLabel?: string
}) {
  const [tab, setTab] = useState<'tickets' | 'disputes' | 'assistant'>(defaultTab)
  const [category, setCategory] = useState<SupportTicketCategory>('BOOKING_ISSUE')
  const [priority, setPriority] = useState<SupportTicketPriority>('MEDIUM')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null)
  const [replyBody, setReplyBody] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data: ticketsData, isLoading: loadingTickets } = useListUserSupportTicketsQuery()
  const { data: ticketDetail } = useGetSupportTicketDetailQuery(selectedTicketId ?? '', {
    skip: !selectedTicketId,
  })
  const { data: disputesData, isLoading: loadingDisputes } = useListUserDisputesQuery()

  const [createTicket, { isLoading: isCreating }] = useCreateSupportTicketMutation()
  const [replyTicket, { isLoading: isReplying }] = useReplyToSupportTicketMutation()
  const [uploadAttachment, { isLoading: isUploading }] = useUploadSupportAttachmentMutation()

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    setErrorMsg(null)
    try {
      const created = await createTicket({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
      }).unwrap()
      setSubject('')
      setDescription('')
      setSelectedTicketId(created.id)
      setFeedback(`Support ticket ${created.ticketReference} created.`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleReply = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedTicketId || !replyBody.trim()) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      await replyTicket({ ticketId: selectedTicketId, body: replyBody.trim() }).unwrap()
      setReplyBody('')
      setFeedback('Reply sent to Parqorbit Support.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleFileAttach = async (file: File | undefined) => {
    if (!file || !selectedTicketId) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await uploadAttachment({ ticketId: selectedTicketId, formData: fd }).unwrap()
      setFeedback(`Uploaded ${file.name} securely.`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-10 max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">{portalLabel}</h1>
            <p className="text-sm text-slate-600 mt-1">
              Open support requests, upload private supporting documents, and track booking
              disputes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={tab === 'assistant' ? 'default' : 'outline'}
              onClick={() => setTab('assistant')}
              data-testid="support-ai-assistant-tab"
            >
              <Bot className="h-4 w-4" />
              AI Support Assistant
            </Button>
            <Button
              size="sm"
              variant={tab === 'tickets' ? 'default' : 'outline'}
              onClick={() => setTab('tickets')}
            >
              <LifeBuoy className="h-4 w-4" />
              Support Tickets ({ticketsData?.tickets.length ?? 0})
            </Button>
            <Button
              size="sm"
              variant={tab === 'disputes' ? 'default' : 'outline'}
              onClick={() => setTab('disputes')}
            >
              <Scale className="h-4 w-4" />
              Booking Disputes ({disputesData?.disputes.length ?? 0})
            </Button>
          </div>
        </div>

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

        {tab === 'assistant' ? (
          <ParkingAssistant contextType="SUPPORT_ASSISTANT" compact />
        ) : tab === 'tickets' ? (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Open a New Support Ticket</CardTitle>
                <CardDescription>
                  Parqorbit support responds inside your authenticated portal.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SupportTicketCategory)}
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="BOOKING_ISSUE">Booking Issue</option>
                      <option value="PAYMENT_ISSUE">Payment Issue</option>
                      <option value="REFUND_ISSUE">Refund Issue</option>
                      <option value="PARKING_LOCATION_ISSUE">Parking Location Issue</option>
                      <option value="VERIFICATION_ISSUE">Verification Issue</option>
                      <option value="TECHNICAL_ISSUE">Technical Issue</option>
                      <option value="OTHER">Other</option>
                    </select>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                      className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="LOW">Priority: Low</option>
                      <option value="MEDIUM">Priority: Medium</option>
                      <option value="HIGH">Priority: High</option>
                      <option value="URGENT">Priority: Urgent</option>
                    </select>
                    <Input
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Short subject…"
                      required
                      minLength={4}
                    />
                  </div>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={3}
                    required
                    minLength={10}
                    placeholder="Describe your question or issue in detail…"
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                  />
                  <Button type="submit" size="sm" disabled={isCreating}>
                    {isCreating ? 'Submitting…' : 'Create Support Ticket'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-5 space-y-2.5">
                {loadingTickets ? (
                  <div className="flex items-center gap-2 py-8 justify-center text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                    Loading your tickets…
                  </div>
                ) : !ticketsData || ticketsData.tickets.length === 0 ? (
                  <Card>
                    <CardContent className="p-6 text-center text-xs text-slate-500">
                      You haven&apos;t submitted any support tickets yet.
                    </CardContent>
                  </Card>
                ) : (
                  ticketsData.tickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`w-full text-left rounded-2xl border p-3.5 transition-colors ${
                        selectedTicketId === t.id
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
                      <p className="mt-1 text-xs font-semibold text-brand-navy">{t.subject}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {t.category.replace(/_/g, ' ')} · {t.messagesCount} message(s)
                      </p>
                    </button>
                  ))
                )}
              </div>

              <div className="lg:col-span-7">
                {!ticketDetail ? (
                  <Card>
                    <CardContent className="p-10 text-center text-xs text-slate-500">
                      Select one of your tickets to view replies and upload supporting files.
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardHeader className="border-b border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base">{ticketDetail.subject}</CardTitle>
                        <TicketStatusBadge status={ticketDetail.status} />
                      </div>
                      <CardDescription>{ticketDetail.ticketReference}</CardDescription>
                    </CardHeader>
                    <CardContent className="p-5 space-y-4 text-xs">
                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {ticketDetail.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-xl border p-3 ${
                              m.senderRole === 'ADMIN'
                                ? 'border-brand-teal/25 bg-brand-teal-soft/50'
                                : 'border-slate-200 bg-surface-soft'
                            }`}
                          >
                            <p className="font-bold text-brand-navy">
                              {m.senderRole === 'ADMIN' ? 'Parqorbit Support' : 'You'} ·{' '}
                              <span className="font-normal text-slate-400">
                                {new Date(m.createdAt).toLocaleString()}
                              </span>
                            </p>
                            <p className="mt-1 text-slate-700 whitespace-pre-wrap">{m.body}</p>
                          </div>
                        ))}
                      </div>

                      {ticketDetail.attachments.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-100">
                          <p className="font-bold text-brand-navy">Attachments</p>
                          {ticketDetail.attachments.map((att) => (
                            <div
                              key={att.id}
                              className="rounded-xl border border-slate-200 p-2.5 space-y-1.5"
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

                      {ticketDetail.status !== 'CLOSED' && (
                        <form onSubmit={(e) => void handleReply(e)} className="space-y-2.5 pt-2 border-t border-slate-100">
                          <textarea
                            value={replyBody}
                            onChange={(e) => setReplyBody(e.target.value)}
                            rows={2}
                            placeholder="Write a follow-up message…"
                            className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal cursor-pointer">
                              <Paperclip className="h-3.5 w-3.5" />
                              {isUploading ? 'Uploading…' : 'Attach PDF/Image'}
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.webp"
                                className="hidden"
                                onChange={(e) => void handleFileAttach(e.target.files?.[0])}
                              />
                            </label>
                            <Button type="submit" size="sm" disabled={isReplying || !replyBody.trim()}>
                              <Send className="h-3.5 w-3.5" />
                              Send Reply
                            </Button>
                          </div>
                        </form>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {loadingDisputes ? (
              <div className="flex items-center justify-center py-12 gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                Loading booking disputes…
              </div>
            ) : !disputesData || disputesData.disputes.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-slate-500">
                  No booking disputes filed. To raise a dispute for an issue with a reservation,
                  open the booking details page and click <strong>Raise Dispute</strong>.
                </CardContent>
              </Card>
            ) : (
              disputesData.disputes.map((d) => (
                <Card key={d.id}>
                  <CardContent className="p-5 flex flex-wrap items-start justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-brand-navy">
                          {d.disputeReference}
                        </span>
                        <DisputeStatusBadge status={d.status} />
                      </div>
                      <p className="font-semibold text-brand-navy">
                        Booking {d.bookingReference} · {d.listingTitle}
                      </p>
                      <p className="text-slate-600">Reason: {d.reason.replace(/_/g, ' ')}</p>
                      {d.resolutionSummary && (
                        <p className="rounded-xl bg-surface-soft px-3 py-2 text-slate-700">
                          <strong>Resolution:</strong> {d.resolutionSummary}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(d.createdAt).toLocaleDateString()}
                    </span>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  )
}
