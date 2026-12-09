import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Search } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { DisputeStatusBadge } from '@/features/trustOps/components/TrustOpsComponents'
import { useListAdminDisputesQuery } from '@/features/trustOps/trustOpsApi'
import type { DisputeStatus } from '@/features/trustOps/trustOpsTypes'

export function AdminDisputesPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<DisputeStatus | ''>('')
  const { data, isLoading } = useListAdminDisputesQuery({
    search: search.trim() || undefined,
    status: status || undefined,
  })

  return (
    <AdminLayout
      title="Booking Dispute Management"
      subtitle="Investigate booking access, duration, overtime, and billing disputes with linked Phase 4 sessions and Phase 5 payment records."
    >
      {data?.summary && (
        <div className="grid grid-cols-3 gap-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Open Disputes</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-rose-700">
                {data.summary.open}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Under Review</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-amber-700">
                {data.summary.underReview}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Resolved / Dismissed</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-emerald-700">
                {data.summary.resolvedOrDismissed}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Dispute ref, booking ref, user email…"
              className="pl-9"
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as DisputeStatus | '')}
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="WAITING_FOR_INFO">Waiting for Info</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading disputes…
        </div>
      ) : !data || data.disputes.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No booking disputes found.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Dispute / Booking</th>
                <th className="px-4 py-3">Parties</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Amount / Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.disputes.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-mono font-bold text-brand-navy">{d.disputeReference}</p>
                    <p className="text-[11px] text-slate-500">
                      Booking {d.bookingReference} · {d.listingTitle}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-brand-navy">Cust: {d.customerEmail}</p>
                    <p className="text-[11px] text-slate-500">Owner: {d.ownerEmail}</p>
                  </td>
                  <td className="px-4 py-3 font-semibold text-brand-navy">
                    {d.reason.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 space-y-1">
                    <p className="font-bold text-brand-navy">{d.bookingAmountFormatted}</p>
                    <DisputeStatusBadge status={d.status} />
                  </td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/admin/disputes/${d.id}`}>Review Case</Link>
                    </Button>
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
