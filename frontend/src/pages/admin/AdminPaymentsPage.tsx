import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2, Search } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { PaymentAttemptStatusBadge } from '@/features/payments/components/PaymentStatusBadges'
import { useListAdminPaymentsQuery } from '@/features/payments/paymentApi'
import type { PaymentAttemptStatus } from '@/features/payments/paymentTypes'

export function AdminPaymentsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<PaymentAttemptStatus | ''>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const { data, isLoading, isError } = useListAdminPaymentsQuery({
    search: search.trim() || undefined,
    status: status || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  })

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container min-h-[70px] py-3 flex flex-wrap items-center justify-between gap-3">
          <Link to="/admin/portal" aria-label="Parqorbit Admin">
            <BrandLogo />
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">ADMIN PAYMENTS</Badge>
            <Button size="sm" variant="outline" asChild>
              <Link to="/admin/refunds">Refunds</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/admin/settlements">Settlements</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/admin/reconciliation">Reconciliation</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="container py-8 max-w-6xl space-y-6">
        <Link
          to="/admin/portal"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Admin Portal
        </Link>

        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
            Admin Payment Management
          </h1>
          <p className="text-sm text-slate-600">
            Search Razorpay orders, payments, and bookings, inspect webhook audit trails, initiate
            authorized refunds, and refresh provider state.
          </p>
        </div>

        {data?.summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5" data-testid="admin-payments-summary">
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Captured Payments</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-emerald-700">
                  {data.summary.capturedTotalFormatted}
                </p>
                <p className="text-[11px] text-slate-500">{data.summary.capturedCount} transactions</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Pending / Failed</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-amber-700">
                  {data.summary.pendingCount} / {data.summary.failedCount}
                </p>
                <p className="text-[11px] text-slate-500">
                  Mode: {data.summary.mode.toUpperCase()} ({data.summary.paymentsEnabled ? 'Enabled' : 'Disabled'})
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Processed Refunds</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-brand-navy">
                  {data.summary.processedRefundTotalFormatted}
                </p>
                <p className="text-[11px] text-slate-500">
                  {data.summary.pendingRefundCount} pending · {data.summary.processedRefundCount} processed
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Outstanding / Owner Pending</p>
                <p className="mt-1 font-heading text-xl font-extrabold text-brand-teal">
                  {data.summary.outstandingObligationsFormatted}
                </p>
                <p className="text-[11px] text-slate-500">
                  Owner ledger pending: {data.summary.pendingOwnerEarningsFormatted}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Filters */}
        <Card>
          <CardContent className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Booking ref, order ID, payment ID, email…"
                className="pl-9"
              />
            </div>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as PaymentAttemptStatus | '')}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="">All Payment Statuses</option>
              <option value="CREATED">Created</option>
              <option value="PENDING">Pending</option>
              <option value="AUTHORIZED">Authorized</option>
              <option value="CAPTURED">Captured</option>
              <option value="FAILED">Failed</option>
              <option value="REFUND_PENDING">Refund Pending</option>
              <option value="PARTIALLY_REFUNDED">Partially Refunded</option>
              <option value="REFUNDED">Refunded</option>
              <option value="REQUIRES_REVIEW">Requires Review</option>
            </select>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Date from"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Date to"
            />
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading payment records…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load admin payments.
            </CardContent>
          </Card>
        ) : data.payments.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-slate-500">
              No payment records match your search criteria.
            </CardContent>
          </Card>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking / Customer</th>
                  <th className="px-4 py-3">Razorpay IDs</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-brand-navy">{p.bookingReference}</p>
                      <p className="text-[11px] text-slate-500">{p.customer?.email ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      <p>Order: {p.razorpayOrderId ?? '—'}</p>
                      <p>Pay: {p.razorpayPaymentId ?? '—'}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-brand-navy">{p.amountFormatted}</p>
                      {p.refundedAmountPaise > 0 && (
                        <p className="text-[11px] text-indigo-700">
                          Refunded {p.refundedAmountFormatted}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <PaymentAttemptStatusBadge status={p.attemptStatus} />
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatBookingDateTime(p.createdAt)}</td>
                    <td className="px-4 py-3">
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/admin/payments/${p.id}`}>Inspect</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  )
}
