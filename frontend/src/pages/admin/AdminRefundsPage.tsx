import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { RefundStatusBadge } from '@/features/payments/components/PaymentStatusBadges'
import { useListAdminRefundsQuery } from '@/features/payments/paymentApi'
import type { RefundStatus } from '@/features/payments/paymentTypes'

export function AdminRefundsPage() {
  const [status, setStatus] = useState<RefundStatus | ''>('')
  const { data, isLoading, isError } = useListAdminRefundsQuery(status ? { status } : undefined)

  return (
    <AdminLayout
      title="Refund Management & Audit"
      subtitle="Monitor full and partial Razorpay refunds. Refunds are marked PROCESSED only after provider confirmation."
      actions={
        <div className="flex flex-wrap gap-2">
          {(['', 'PENDING', 'PROCESSED', 'FAILED'] as const).map((st) => (
            <Button
              key={st || 'ALL'}
              size="sm"
              variant={status === st ? 'default' : 'outline'}
              onClick={() => setStatus(st)}
            >
              {st || 'All'}
            </Button>
          ))}
        </div>
      }
    >

        {data?.summary && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">Pending Refunds</p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-amber-700">
                  {data.summary.pendingCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">Processed Refunds</p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-emerald-700">
                  {data.summary.processedCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] uppercase font-semibold text-slate-500">Total Refunded</p>
                <p className="mt-1 font-heading text-2xl font-extrabold text-brand-navy">
                  {data.summary.totalProcessedRefundFormatted}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading refunds…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load refunds.
            </CardContent>
          </Card>
        ) : data.refunds.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-slate-500">
              No refund records found.
            </CardContent>
          </Card>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Refund Ref</th>
                  <th className="px-4 py-3">Booking / Customer</th>
                  <th className="px-4 py-3">Razorpay Refund ID</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.refunds.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono font-bold text-brand-navy">
                      {r.internalRefundReference}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-brand-teal">{r.bookingReference}</p>
                      <p className="text-[11px] text-slate-500">{r.customerEmail}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{r.razorpayRefundId ?? '—'}</td>
                    <td className="px-4 py-3 font-bold text-brand-navy">{r.amountFormatted}</td>
                    <td className="px-4 py-3">
                      <RefundStatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">{r.reason}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatBookingDateTime(r.processedAt ?? r.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </AdminLayout>
  )
}
