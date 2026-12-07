import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, RefreshCw, RotateCcw } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { PaymentReceiptCard } from '@/features/payments/components/PaymentReceiptCard'
import {
  useAdminInitiateRefundMutation,
  useAdminReconcilePaymentMutation,
  useGetAdminPaymentByIdQuery,
} from '@/features/payments/paymentApi'

export function AdminPaymentDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading, isError, refetch } = useGetAdminPaymentByIdQuery(id ?? '', { skip: !id })
  const [initiateRefund, { isLoading: isRefunding }] = useAdminInitiateRefundMutation()
  const [reconcilePayment, { isLoading: isReconciling }] = useAdminReconcilePaymentMutation()

  const [refundAmountInr, setRefundAmountInr] = useState('')
  const [refundReason, setRefundReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const payment = data?.payment

  const handleRefund = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !refundReason.trim()) return
    setFeedback(null)
    setErrorMessage(null)

    const amountPaise = refundAmountInr.trim()
      ? Math.round(Number(refundAmountInr.trim()) * 100)
      : undefined

    try {
      const res = await initiateRefund({
        paymentId: id,
        amountPaise: amountPaise && Number.isFinite(amountPaise) ? amountPaise : undefined,
        reason: refundReason.trim(),
        reasonCategory: 'ADMIN_REFUND',
      }).unwrap()
      setFeedback(
        `Refund ${res.refund.internalRefundReference} initiated (${res.refund.status}). Final confirmation updates via Razorpay webhook or reconciliation.`,
      )
      setRefundAmountInr('')
      setRefundReason('')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleReconcile = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await reconcilePayment(id).unwrap()
      setFeedback('Authoritative status refreshed from Razorpay and logged in reconciliation history.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container h-[70px] flex items-center justify-between">
          <Link to="/admin/portal">
            <BrandLogo />
          </Link>
          <Badge variant="default">ADMIN PAYMENT DETAIL</Badge>
        </div>
      </header>

      <main className="container py-8 max-w-5xl space-y-6">
        <Link
          to="/admin/payments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Admin Payments
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading payment details…
          </div>
        ) : isError || !payment ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Payment record not found.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {feedback && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {feedback}
              </div>
            )}
            {errorMessage && (
              <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {errorMessage}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Customer: <strong className="text-brand-navy">{payment.customer?.email}</strong> ·
                Owner: <strong className="text-brand-navy">{payment.owner?.email}</strong>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isReconciling}
                  onClick={() => void handleReconcile()}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isReconciling ? 'animate-spin' : ''}`} />
                  Refresh Status from Razorpay
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link to={`/admin/bookings/${payment.bookingId}`}>View Booking</Link>
                </Button>
              </div>
            </div>

            <PaymentReceiptCard payment={payment} />

            {/* Authorized Admin Refund Control */}
            {payment.refundableRemainingPaise > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <RotateCcw className="h-4 w-4 text-brand-teal" />
                    Initiate Authorized Refund
                  </CardTitle>
                  <CardDescription>
                    Remaining refundable balance: ₹{(payment.refundableRemainingPaise / 100).toFixed(2)}.
                    Leave amount blank for full remaining refund. Refunds remain PENDING until
                    Razorpay confirms processing.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleRefund(e)} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div className="space-y-1">
                      <Label htmlFor="admin-refund-amount">Amount in INR (optional)</Label>
                      <Input
                        id="admin-refund-amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder={`Full (₹${(payment.refundableRemainingPaise / 100).toFixed(2)})`}
                        value={refundAmountInr}
                        onChange={(e) => setRefundAmountInr(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="admin-refund-reason">Audit Reason *</Label>
                      <Input
                        id="admin-refund-reason"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="e.g. Approved dispute refund"
                        required
                      />
                    </div>
                    <Button type="submit" variant="navy" disabled={isRefunding || refundReason.trim().length < 4}>
                      {isRefunding ? 'Submitting to Razorpay…' : 'Initiate Refund'}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}

            {/* Webhook History */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Webhook Event History ({data.webhooks.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {data.webhooks.length === 0 ? (
                  <p className="text-slate-500">No Razorpay webhook deliveries recorded for this payment.</p>
                ) : (
                  data.webhooks.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-xl border border-slate-200 bg-surface-soft p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-mono font-bold text-brand-navy">
                          {w.eventType} <span className="text-slate-500">({w.eventId})</span>
                        </p>
                        {w.lastError && <p className="text-red-600">{w.lastError}</p>}
                      </div>
                      <div className="text-right text-[11px] text-slate-500">
                        <Badge variant="outline">{w.status}</Badge>
                        <p className="mt-0.5">{formatBookingDateTime(w.receivedAt)}</p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Audit Trail */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Immutable Payment Audit Trail ({data.auditLogs.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {data.auditLogs.map((a) => (
                  <div key={a.id} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-brand-navy">{a.action}</span>
                      <span className="text-[11px] text-slate-400">
                        {formatBookingDateTime(a.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-600 mt-0.5">{a.summary}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  )
}
