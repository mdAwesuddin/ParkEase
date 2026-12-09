import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, Lock } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { extractApiError } from '@/features/auth/authApi'
import {
  DisputeStatusBadge,
  PrivateFileActions,
} from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAddDisputeMessageMutation,
  useAdminResolveDisputeMutation,
  useGetDisputeDetailQuery,
} from '@/features/trustOps/trustOpsApi'

export function AdminDisputeDetailPage() {
  const { disputeId = '' } = useParams()
  const { data: dispute, isLoading, isError } = useGetDisputeDetailQuery(disputeId, {
    skip: !disputeId,
  })
  const [addMessage, { isLoading: isMessaging }] = useAddDisputeMessageMutation()
  const [resolveDispute, { isLoading: isResolving }] = useAdminResolveDisputeMutation()

  const [msgBody, setMsgBody] = useState('')
  const [isInternalNote, setIsInternalNote] = useState(false)
  const [resolutionSummary, setResolutionSummary] = useState('')
  const [resolutionOutcome, setResolutionOutcome] = useState<
    | 'NO_FINANCIAL_ADJUSTMENT'
    | 'REFUND_INITIATED'
    | 'PARTIAL_REFUND_INITIATED'
    | 'OBLIGATION_UPHELD'
    | 'DISMISSED'
  >('NO_FINANCIAL_ADJUSTMENT')
  const [selectedPaymentId, setSelectedPaymentId] = useState('')
  const [refundRupees, setRefundRupees] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleResolve = async (status: 'RESOLVED' | 'DISMISSED') => {
    if (!dispute) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      const wantsRefund =
        status === 'RESOLVED' &&
        (resolutionOutcome === 'REFUND_INITIATED' ||
          resolutionOutcome === 'PARTIAL_REFUND_INITIATED') &&
        selectedPaymentId
      await resolveDispute({
        disputeId: dispute.id,
        status,
        resolutionOutcome: status === 'DISMISSED' ? 'DISMISSED' : resolutionOutcome,
        resolutionSummary: resolutionSummary.trim(),
        ...(wantsRefund
          ? {
              triggerRefundPaymentId: selectedPaymentId,
              refundAmountPaise: refundRupees
                ? Math.round(Number(refundRupees) * 100)
                : undefined,
            }
          : {}),
      }).unwrap()
      setFeedback(
        wantsRefund
          ? 'Dispute resolved and authorized refund initiated via Phase 5 RefundService.'
          : `Dispute marked as ${status}.`,
      )
      setResolutionSummary('')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title={dispute ? `Dispute ${dispute.disputeReference}` : 'Booking Dispute Case'}
      subtitle="Review booking session, payment history, private evidence, and resolve safely via Phase 5 payment services."
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/admin/disputes">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Disputes
          </Link>
        </Button>
      }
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

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading dispute case…
        </div>
      ) : isError || !dispute ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Dispute case could not be loaded.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    Booking {dispute.booking.bookingReference}
                  </CardTitle>
                  <DisputeStatusBadge status={dispute.status} />
                </div>
                <CardDescription>
                  {dispute.booking.listingTitle} · Reason: {dispute.reason.replace(/_/g, ' ')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-slate-700">{dispute.description}</p>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-surface-soft p-3">
                  <div>
                    <p className="text-slate-400">Customer</p>
                    <p className="font-semibold text-brand-navy">{dispute.booking.customerEmail}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Owner</p>
                    <p className="font-semibold text-brand-navy">{dispute.booking.ownerEmail}</p>
                  </div>
                  <div>
                    <p className="text-slate-400">Booking / Payment</p>
                    <p className="font-semibold text-brand-navy">
                      {dispute.booking.status} / {dispute.booking.paymentStatus}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Amount</p>
                    <p className="font-bold text-brand-teal">
                      {dispute.booking.finalAmountFormatted ?? dispute.booking.totalFormatted}
                    </p>
                  </div>
                </div>
                {dispute.booking.parkingSession && (
                  <p className="text-[11px] text-slate-600">
                    Session: {dispute.booking.parkingSession.status} · Duration:{' '}
                    {dispute.booking.parkingSession.actualDurationMinutes ?? '—'} mins · Overtime:{' '}
                    {dispute.booking.parkingSession.overtimeMinutes} mins
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Linked Phase 5 Payments &amp; Obligations</CardTitle>
                <CardDescription>
                  Dispute refunds strictly execute through Phase 5 RefundService with provider
                  verification and idempotency.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {dispute.booking.paymentObligation && (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <p className="font-bold text-brand-navy">
                      Payment Obligation: {dispute.booking.paymentObligation.status}
                    </p>
                    <p className="text-slate-600">
                      Due: {dispute.booking.paymentObligation.dueAmountFormatted} · Paid:{' '}
                      {dispute.booking.paymentObligation.paidAmountFormatted}
                    </p>
                  </div>
                )}
                {dispute.booking.payments.length === 0 ? (
                  <p className="text-slate-500">No payment attempts recorded for this booking.</p>
                ) : (
                  dispute.booking.payments.map((p) => (
                    <div key={p.id} className="rounded-xl border border-slate-200 p-3 space-y-1">
                      <div className="flex justify-between">
                        <span className="font-bold text-brand-navy">{p.attemptStatus}</span>
                        <span className="font-bold text-brand-teal">{p.amountFormatted}</span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-500">
                        Pay ID: {p.razorpayPaymentId ?? '—'} · Refunded: {p.refundedAmountFormatted}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Evidence & Messages */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Private Dispute Evidence ({dispute.evidence.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {dispute.evidence.length === 0 ? (
                  <p className="text-slate-500">No evidence files uploaded.</p>
                ) : (
                  dispute.evidence.map((ev) => (
                    <div key={ev.id} className="rounded-xl border border-slate-200 p-3 space-y-2">
                      <p className="font-semibold text-brand-navy">{ev.originalFileName}</p>
                      {ev.caption && <p className="text-slate-600">{ev.caption}</p>}
                      <PrivateFileActions
                        endpointPath={`/disputes/evidence/${ev.id}`}
                        fileName={ev.originalFileName}
                        mimeType={ev.mimeType}
                      />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Case Notes &amp; Messages</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {dispute.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl border p-2.5 ${
                        m.isInternalNote ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-surface-soft'
                      }`}
                    >
                      <p className="font-bold text-brand-navy inline-flex items-center gap-1">
                        {m.isInternalNote && <Lock className="h-3 w-3 text-amber-700" />}
                        {m.senderEmail} ({m.isInternalNote ? 'INTERNAL' : m.senderRole})
                      </p>
                      <p className="mt-0.5 text-slate-700">{m.body}</p>
                    </div>
                  ))}
                </div>
                <textarea
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  rows={2}
                  placeholder="Request info from parties or record internal note…"
                  className="w-full rounded-xl border border-slate-200 p-2.5 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-amber-800 font-semibold">
                    <input
                      type="checkbox"
                      checked={isInternalNote}
                      onChange={(e) => setIsInternalNote(e.target.checked)}
                    />
                    Internal note
                  </label>
                  <Button
                    size="sm"
                    disabled={isMessaging || !msgBody.trim()}
                    onClick={() =>
                      void addMessage({
                        disputeId: dispute.id,
                        body: msgBody.trim(),
                        isInternalNote,
                      })
                        .unwrap()
                        .then(() => {
                          setMsgBody('')
                          setFeedback('Case message added.')
                        })
                        .catch((err) => setErrorMsg(extractApiError(err).message))
                    }
                  >
                    Post Message
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Admin Resolution */}
          {dispute.status !== 'RESOLVED' && dispute.status !== 'DISMISSED' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resolve or Dismiss Dispute</CardTitle>
                <CardDescription>
                  Optional refund triggers call the existing Phase 5 Razorpay RefundService cleanly.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <select
                    value={resolutionOutcome}
                    onChange={(e) =>
                      setResolutionOutcome(
                        e.target.value as typeof resolutionOutcome,
                      )
                    }
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                  >
                    <option value="NO_FINANCIAL_ADJUSTMENT">No Financial Adjustment</option>
                    <option value="OBLIGATION_UPHELD">Payment Obligation Upheld</option>
                    <option value="PARTIAL_REFUND_INITIATED">Initiate Partial Refund (Phase 5)</option>
                    <option value="REFUND_INITIATED">Initiate Full Refund (Phase 5)</option>
                  </select>
                  {(resolutionOutcome === 'REFUND_INITIATED' ||
                    resolutionOutcome === 'PARTIAL_REFUND_INITIATED') && (
                    <>
                      <select
                        value={selectedPaymentId}
                        onChange={(e) => setSelectedPaymentId(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                      >
                        <option value="">Select Captured Payment…</option>
                        {dispute.booking.payments
                          .filter((p) => p.refundablePaise > 0)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.razorpayPaymentId || p.id.slice(0, 8)} (Avail ₹
                              {(p.refundablePaise / 100).toFixed(2)})
                            </option>
                          ))}
                      </select>
                      {resolutionOutcome === 'PARTIAL_REFUND_INITIATED' && (
                        <Input
                          type="number"
                          step="0.01"
                          min="1"
                          value={refundRupees}
                          onChange={(e) => setRefundRupees(e.target.value)}
                          placeholder="Partial refund amount (₹)"
                        />
                      )}
                    </>
                  )}
                </div>
                <textarea
                  value={resolutionSummary}
                  onChange={(e) => setResolutionSummary(e.target.value)}
                  rows={3}
                  placeholder="Mandatory resolution summary & rationale (min 5 characters)…"
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={isResolving || resolutionSummary.trim().length < 5}
                    onClick={() => void handleResolve('RESOLVED')}
                  >
                    Resolve Dispute
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isResolving || resolutionSummary.trim().length < 5}
                    onClick={() => void handleResolve('DISMISSED')}
                  >
                    Dismiss Dispute
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </AdminLayout>
  )
}
