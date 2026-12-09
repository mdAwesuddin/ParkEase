import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import { AccountStatusBadge } from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAdminReactivateCustomerMutation,
  useAdminSuspendCustomerMutation,
  useGetAdminCustomerDetailQuery,
} from '@/features/trustOps/trustOpsApi'

export function AdminCustomerDetailPage() {
  const { customerId = '' } = useParams()
  const { data: customer, isLoading, isError } = useGetAdminCustomerDetailQuery(customerId, {
    skip: !customerId,
  })
  const [suspendCustomer, { isLoading: isSuspending }] = useAdminSuspendCustomerMutation()
  const [reactivateCustomer, { isLoading: isReactivating }] = useAdminReactivateCustomerMutation()
  const [reason, setReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleToggleAccount = async () => {
    if (!customer) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      if (customer.accountStatus === 'ACTIVE') {
        await suspendCustomer({ customerId: customer.customerId, reason: reason.trim() }).unwrap()
        setFeedback('Customer account suspended and active sessions revoked.')
      } else {
        await reactivateCustomer({ customerId: customer.customerId, reason: reason.trim() }).unwrap()
        setFeedback('Customer account reactivated.')
      }
      setReason('')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title={customer?.displayName || customer?.email || 'Customer Profile'}
      subtitle="Review customer bookings, payment & refund summaries, support tickets, disputes, reports, and account actions."
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/admin/customers">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Customers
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
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading customer profile…
        </div>
      ) : isError || !customer ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Customer account could not be loaded.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="p-4 space-y-1 text-xs">
                <p className="text-slate-400">Account Standing</p>
                <AccountStatusBadge status={customer.accountStatus} />
                <p className="text-slate-600 pt-1">{customer.email}</p>
                {customer.suspensionReason && (
                  <p className="text-rose-700 font-semibold">{customer.suspensionReason}</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 space-y-1 text-xs">
                <p className="text-slate-400">Captured Payments (Phase 5)</p>
                <p className="font-heading text-xl font-extrabold text-emerald-700">
                  {customer.paymentSummary.capturedTotalFormatted}
                </p>
                <p className="text-slate-500">
                  {customer.paymentSummary.capturedCount} captured · Refunds:{' '}
                  {customer.paymentSummary.refundedTotalFormatted}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4 space-y-1 text-xs">
                <p className="text-slate-400">Trust &amp; Support Summary</p>
                <p className="font-semibold text-brand-navy">
                  {customer.bookings.length} recent bookings · {customer.supportTickets.length}{' '}
                  tickets · {customer.disputes.length} disputes · {customer.reportsAgainst.length}{' '}
                  reports
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Standing Control</CardTitle>
              <CardDescription>
                Every suspension or reactivation requires a documented audit reason. Historical
                bookings and financial records are strictly preserved.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={2}
                placeholder="Mandatory audit reason…"
                className="w-full rounded-xl border border-slate-200 p-3 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant={customer.accountStatus === 'ACTIVE' ? 'outline' : 'default'}
                disabled={reason.trim().length < 5 || isSuspending || isReactivating}
                onClick={() => void handleToggleAccount()}
              >
                {customer.accountStatus === 'ACTIVE' ? 'Suspend Customer' : 'Reactivate Customer'}
              </Button>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recent Bookings ({customer.bookings.length})</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {customer.bookings.length === 0 ? (
                  <p className="text-slate-500">No bookings recorded.</p>
                ) : (
                  customer.bookings.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
                    >
                      <div>
                        <p className="font-mono font-bold text-brand-navy">{b.bookingReference}</p>
                        <p className="text-[11px] text-slate-500">
                          {b.listingTitle} · {b.status} · {b.totalFormatted}
                        </p>
                      </div>
                      <Button size="sm" variant="ghost" asChild>
                        <Link to={`/admin/bookings/${b.id}`}>View</Link>
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Account Action History</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {customer.accountActions.length === 0 ? (
                  <p className="text-slate-500">No administrative account actions recorded.</p>
                ) : (
                  customer.accountActions.map((a) => (
                    <div key={a.id} className="rounded-xl border border-slate-100 p-3">
                      <p className="font-bold text-brand-navy">
                        {a.actionType} ({a.previousStatus} → {a.newStatus})
                      </p>
                      <p className="text-slate-600">{a.reason}</p>
                      <p className="text-[11px] text-slate-400">
                        {a.actorEmail ?? 'Admin'} · {new Date(a.createdAt).toLocaleString()}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
