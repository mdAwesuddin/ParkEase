import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useListAdminAuditLogsQuery } from '@/features/trustOps/trustOpsApi'

export function AdminAuditLogsPage() {
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useListAdminAuditLogsQuery({
    action: action.trim() || undefined,
    entityType: entityType || undefined,
    page,
    limit: 25,
  })

  return (
    <AdminLayout
      title="Administrative Audit Logs"
      subtitle="Immutable operational audit trail covering owner verification, document review, listing moderation, account suspensions, reviews, reports, tickets, and disputes."
    >
      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          <Input
            value={action}
            onChange={(e) => {
              setAction(e.target.value)
              setPage(1)
            }}
            placeholder="Filter by action (e.g. OWNER_APPROVED, LISTING_SUSPENDED)…"
          />
          <select
            value={entityType}
            onChange={(e) => {
              setEntityType(e.target.value)
              setPage(1)
            }}
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">All Entity Types</option>
            <option value="OWNER_PROFILE">Owner Profile</option>
            <option value="OWNER_VERIFICATION_DOCUMENT">Owner Document</option>
            <option value="USER">User Account</option>
            <option value="PARKING_LISTING">Parking Listing</option>
            <option value="CUSTOMER_REVIEW">Customer Review</option>
            <option value="MARKETPLACE_REPORT">Marketplace Report</option>
            <option value="SUPPORT_TICKET">Support Ticket</option>
            <option value="BOOKING_DISPUTE">Booking Dispute</option>
            <option value="OPERATIONAL_RISK_FLAG">Risk Flag</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading audit logs…
        </div>
      ) : !data || data.logs.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No administrative audit events match this filter.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Administrator</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Reason / Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-brand-navy">
                      {log.actorEmail ?? 'System'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">{log.action}</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                      {log.entityType} · {log.entityId.slice(0, 8)}…
                    </td>
                    <td className="px-4 py-3 text-slate-700 max-w-md">{log.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total}{' '}
                events)
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </AdminLayout>
  )
}
