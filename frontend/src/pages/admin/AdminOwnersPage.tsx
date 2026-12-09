import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Search, UserCheck } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import type { AccountStatus, OwnerVerificationStatus } from '@/features/auth/authTypes'
import {
  AccountStatusBadge,
  OwnerVerificationStatusBadge,
} from '@/features/trustOps/components/TrustOpsComponents'
import { useListAdminOwnersQuery } from '@/features/trustOps/trustOpsApi'

export function AdminOwnersPage() {
  const [search, setSearch] = useState('')
  const [verificationStatus, setVerificationStatus] = useState<OwnerVerificationStatus | ''>('')
  const [accountStatus, setAccountStatus] = useState<AccountStatus | ''>('')
  const [sortBy, setSortBy] = useState<'createdAt' | 'businessName' | 'submittedAt' | 'lastActiveAt'>('createdAt')
  const [page, setPage] = useState(1)

  const { data, isLoading, isError } = useListAdminOwnersQuery({
    search: search.trim() || undefined,
    verificationStatus: verificationStatus || undefined,
    accountStatus: accountStatus || undefined,
    sortBy,
    sortOrder: 'desc',
    page,
    limit: 20,
  })

  return (
    <AdminLayout
      title="Owner Management"
      subtitle="Search, review, verify, and manage all registered Parqorbit parking-space owners."
      actions={
        <Button asChild size="sm">
          <Link to="/admin/owners/verification">
            <UserCheck className="h-4 w-4" />
            Verification Queue ({data?.summary.pendingReview ?? 0})
          </Link>
        </Button>
      }
    >
      {data?.summary && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Pending Review', val: data.summary.pendingReview, cls: 'text-amber-700' },
            { label: 'Info Requested', val: data.summary.informationRequested, cls: 'text-sky-700' },
            { label: 'Approved', val: data.summary.approved, cls: 'text-emerald-700' },
            { label: 'Rejected', val: data.summary.rejected, cls: 'text-rose-700' },
            { label: 'Suspended', val: data.summary.suspended, cls: 'text-rose-700' },
          ].map((k) => (
            <Card key={k.label}>
              <CardContent className="p-3.5">
                <p className="text-[11px] font-semibold uppercase text-slate-500">{k.label}</p>
                <p className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${k.cls}`}>
                  {k.val}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Name, email, phone, business…"
              className="pl-9"
            />
          </div>
          <select
            value={verificationStatus}
            onChange={(e) => {
              setVerificationStatus(e.target.value as OwnerVerificationStatus | '')
              setPage(1)
            }}
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">All Verification Statuses</option>
            <option value="INCOMPLETE">Incomplete</option>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="INFORMATION_REQUESTED">Information Requested</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <select
            value={accountStatus}
            onChange={(e) => {
              setAccountStatus(e.target.value as AccountStatus | '')
              setPage(1)
            }}
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="">All Account Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'createdAt' | 'businessName' | 'submittedAt' | 'lastActiveAt')
            }
            className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          >
            <option value="createdAt">Sort: Registration Date</option>
            <option value="submittedAt">Sort: Submitted Date</option>
            <option value="businessName">Sort: Business Name</option>
            <option value="lastActiveAt">Sort: Last Activity</option>
          </select>
        </CardContent>
      </Card>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading registered owners…
        </div>
      ) : isError || !data ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Unable to load owners.
          </CardContent>
        </Card>
      ) : data.owners.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No owners match the current filters.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Owner / Contact</th>
                  <th className="px-4 py-3">Business</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Account</th>
                  <th className="px-4 py-3">Listings / Bookings</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.owners.map((owner) => (
                  <tr key={owner.ownerId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-brand-navy">
                        {owner.displayName || 'Unnamed Owner'}
                      </p>
                      <p className="text-[11px] text-slate-500">{owner.email}</p>
                      {owner.phone && <p className="text-[11px] text-slate-400">{owner.phone}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-brand-navy">
                        {owner.businessName || 'Not provided'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {owner.city || '—'} · {owner.activeDocumentsCount} doc(s)
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <OwnerVerificationStatusBadge status={owner.verificationStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <AccountStatusBadge status={owner.accountStatus} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-brand-navy tabular-nums">
                      {owner.listingsCount} listings · {owner.bookingsCount} bookings
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(owner.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/admin/owners/${owner.ownerId}`}>Review Profile</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total}{' '}
                owners)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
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
