import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Search } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { AccountStatus } from '@/features/auth/authTypes'
import { AccountStatusBadge } from '@/features/trustOps/components/TrustOpsComponents'
import { useListAdminCustomersQuery } from '@/features/trustOps/trustOpsApi'

export function AdminCustomersPage() {
  const [search, setSearch] = useState('')
  const [accountStatus, setAccountStatus] = useState<AccountStatus | ''>('')
  const [page, setPage] = useState(1)

  const { data, isLoading, isError } = useListAdminCustomersQuery({
    search: search.trim() || undefined,
    accountStatus: accountStatus || undefined,
    page,
    limit: 20,
  })

  return (
    <AdminLayout
      title="Customer Management"
      subtitle="Search registered customers, inspect booking and payment summaries, and manage account standing."
    >
      {data?.summary && (
        <div className="grid grid-cols-3 gap-3">
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Customers</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-brand-navy">
                {data.summary.total}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Active</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-emerald-700">
                {data.summary.active}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Suspended</p>
              <p className="mt-1 font-heading text-xl font-extrabold text-rose-700">
                {data.summary.suspended}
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
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search customer name, email, or phone…"
              className="pl-9"
            />
          </div>
          <select
            value={accountStatus}
            onChange={(e) => {
              setAccountStatus(e.target.value as AccountStatus | '')
              setPage(1)
            }}
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading customers…
        </div>
      ) : isError || !data ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Unable to load customers.
          </CardContent>
        </Card>
      ) : data.customers.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No customers match the current filters.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Bookings</th>
                <th className="px-4 py-3">Reports</th>
                <th className="px-4 py-3">Registered</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.customers.map((c) => (
                <tr key={c.customerId} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-bold text-brand-navy">{c.displayName || 'Driver'}</p>
                    <p className="text-[11px] text-slate-500">{c.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <AccountStatusBadge status={c.accountStatus} />
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span className="font-bold text-brand-navy">{c.bookingsCount}</span> total ·{' '}
                    {c.completedBookingsCount} done · {c.cancelledBookingsCount} cancelled
                  </td>
                  <td className="px-4 py-3 font-semibold text-rose-700 tabular-nums">
                    {c.reportsCount}
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <Button size="sm" variant="outline" asChild>
                      <Link to={`/admin/customers/${c.customerId}`}>Inspect</Link>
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
