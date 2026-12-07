import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, RefreshCw } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { ReconciliationStatusBadge } from '@/features/payments/components/PaymentStatusBadges'
import {
  useAdminRetryReconciliationMutation,
  useAdminRetryWebhookMutation,
  useAdminRunReconciliationMutation,
  useListAdminReconciliationQuery,
} from '@/features/payments/paymentApi'
import type { ReconciliationStatus } from '@/features/payments/paymentTypes'

export function AdminReconciliationPage() {
  const [statusFilter, setStatusFilter] = useState<ReconciliationStatus | ''>('')
  const { data, isLoading, isError, refetch } = useListAdminReconciliationQuery(
    statusFilter ? { status: statusFilter } : undefined,
  )
  const [runSweep, { isLoading: isRunningSweep }] = useAdminRunReconciliationMutation()
  const [retryRecord, { isLoading: isRetryingRecord }] = useAdminRetryReconciliationMutation()
  const [retryWebhook, { isLoading: isRetryingWebhook }] = useAdminRetryWebhookMutation()

  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleRunSweep = async () => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await runSweep().unwrap()
      setFeedback('Scheduled payment, refund, webhook, and transfer reconciliation sweep completed.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleRetryRecord = async (id: string) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await retryRecord(id).unwrap()
      setFeedback('Reconciliation retry completed against Razorpay.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleRetryWebhook = async (id: string) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await retryWebhook(id).unwrap()
      setFeedback('Webhook event reprocessed.')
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
          <Badge variant="default">ADMIN RECONCILIATION</Badge>
        </div>
      </header>

      <main className="container py-8 max-w-6xl space-y-6">
        <Link
          to="/admin/payments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Admin Payments
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Payment Reconciliation &amp; Webhook Recovery
            </h1>
            <p className="text-sm text-slate-600">
              Compare internal payment records with Razorpay, resolve missed webhooks, and audit
              financial exceptions.
            </p>
          </div>
          <Button
            type="button"
            variant="default"
            disabled={isRunningSweep}
            onClick={() => void handleRunSweep()}
          >
            <RefreshCw className={`h-4 w-4 ${isRunningSweep ? 'animate-spin' : ''}`} />
            Run Reconciliation Sweep
          </Button>
        </div>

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

        {data?.summary && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">Exceptions</p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-rose-700">
                  {data.summary.exceptionCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">Retry Pending</p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-amber-700">
                  {data.summary.retryPendingCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">
                  Failed / Dead-Letter Webhooks
                </p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-brand-navy">
                  {data.summary.failedOrDeadLetterWebhooks}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {(['', 'EXCEPTION', 'RETRY_PENDING', 'RESOLVED', 'MATCHED'] as const).map((st) => (
            <Button
              key={st || 'ALL'}
              size="sm"
              variant={statusFilter === st ? 'navy' : 'outline'}
              onClick={() => setStatusFilter(st)}
            >
              {st || 'All Records'}
            </Button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading reconciliation report…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load reconciliation report.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Reconciliation Log ({data.records.length})
                </CardTitle>
                <CardDescription>
                  Every discrepancy and provider verification result is preserved immutably.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {data.records.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No reconciliation records yet.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-slate-200 bg-surface-soft text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Booking / Order</th>
                        <th className="px-4 py-3">Transition</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Details</th>
                        <th className="px-4 py-3">Time</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.records.map((rec) => (
                        <tr key={rec.id}>
                          <td className="px-4 py-3">
                            <p className="font-mono font-bold text-brand-navy">
                              {rec.bookingReference ?? '—'}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {rec.razorpayOrderId ?? rec.razorpayPaymentId ?? '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {rec.previousState} → <strong>{rec.resultingState}</strong>
                            <p className="text-[11px] text-slate-400">
                              Provider: {rec.providerState}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <ReconciliationStatusBadge status={rec.status} />
                          </td>
                          <td className="px-4 py-3 max-w-xs text-slate-600">
                            {rec.discrepancyCode && (
                              <p className="font-mono font-bold text-rose-700">
                                {rec.discrepancyCode}
                              </p>
                            )}
                            <p>{rec.resolutionAction ?? rec.discrepancyDetails ?? '—'}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {formatBookingDateTime(rec.createdAt)}
                          </td>
                          <td className="px-4 py-3">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isRetryingRecord}
                              onClick={() => void handleRetryRecord(rec.id)}
                            >
                              Retry
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            {data.failedWebhooks.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Failed / Dead-Letter Webhooks ({data.failedWebhooks.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {data.failedWebhooks.map((wh) => (
                    <div
                      key={wh.id}
                      className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-mono font-bold text-brand-navy">
                          {wh.eventType} ({wh.eventId}) — {wh.status}
                        </p>
                        <p className="text-rose-700">{wh.lastError}</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isRetryingWebhook}
                        onClick={() => void handleRetryWebhook(wh.id)}
                      >
                        Retry Webhook
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
