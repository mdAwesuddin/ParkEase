import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import type { OwnerEarningsResponseDto, OwnerSettlementItemDto } from '../paymentTypes'
import { SettlementStatusBadge } from './PaymentStatusBadges'

export function EarningsSummaryGrid({ summary }: { summary: OwnerEarningsResponseDto['summary'] }) {
  const tiles = [
    { label: 'Gross Captured Payments', value: summary.grossCapturedFormatted, tone: 'text-brand-navy' },
    { label: 'Platform Commission', value: summary.totalCommissionFormatted, tone: 'text-slate-700' },
    { label: 'Gateway Fees & Tax', value: summary.totalGatewayFeesFormatted, tone: 'text-slate-700' },
    { label: 'Refund Deductions', value: summary.totalRefundDeductionsFormatted, tone: 'text-rose-700' },
    { label: 'Net Owner Earnings', value: summary.netEarningsFormatted, tone: 'text-brand-teal' },
    { label: 'Pending Earnings', value: summary.pendingEarningsFormatted, tone: 'text-amber-700' },
    { label: 'Transferred (Route)', value: summary.transferredAmountFormatted, tone: 'text-sky-700' },
    { label: 'Settled to Bank', value: summary.settledAmountFormatted, tone: 'text-emerald-700' },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" data-testid="owner-earnings-summary">
      {tiles.map((t) => (
        <Card key={t.label}>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {t.label}
            </p>
            <p className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${t.tone}`}>
              {t.value}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function SettlementHistoryTable({
  settlements,
  showOwnerColumn = false,
}: {
  settlements: OwnerSettlementItemDto[]
  showOwnerColumn?: boolean
}) {
  if (settlements.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        No Razorpay Route transfer or settlement records yet.
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3">Settlement Ref</th>
            <th className="px-4 py-3">Booking</th>
            {showOwnerColumn && <th className="px-4 py-3">Owner</th>}
            <th className="px-4 py-3">Amount</th>
            <th className="px-4 py-3">Transfer ID</th>
            <th className="px-4 py-3">Transfer Status</th>
            <th className="px-4 py-3">Settlement Status</th>
            <th className="px-4 py-3">Settled At</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {settlements.map((s) => (
            <tr key={s.id} className="hover:bg-slate-50/70">
              <td className="px-4 py-3 font-mono font-bold text-brand-navy">
                {s.internalSettlementRef}
              </td>
              <td className="px-4 py-3">
                <Link
                  to={showOwnerColumn ? `/admin/bookings/${s.bookingId}` : `/owner/bookings/${s.bookingId}`}
                  className="font-mono font-semibold text-brand-teal hover:underline"
                >
                  {s.bookingReference}
                </Link>
                <p className="text-[11px] text-slate-500">{s.listingTitle}</p>
              </td>
              {showOwnerColumn && (
                <td className="px-4 py-3 text-slate-600">{s.ownerEmail ?? '—'}</td>
              )}
              <td className="px-4 py-3 font-bold text-brand-navy">{s.amountFormatted}</td>
              <td className="px-4 py-3 font-mono text-slate-600">
                {s.razorpayTransferId ?? '—'}
              </td>
              <td className="px-4 py-3">
                <SettlementStatusBadge status={s.transferStatus} />
              </td>
              <td className="px-4 py-3">
                <SettlementStatusBadge status={s.settlementStatus} />
                {s.failureReason && (
                  <p className="mt-1 text-[11px] text-red-600">{s.failureReason}</p>
                )}
              </td>
              <td className="px-4 py-3 text-slate-500">
                {s.settledAt ? formatBookingDateTime(s.settledAt) : 'Pending'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
