import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Flag,
  LifeBuoy,
  Loader2,
  Scale,
  ShieldCheck,
  Star,
  UserCheck,
  Users,
} from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useGetAdminOverviewQuery } from '@/features/auth/authApi'

function MetricTile({
  label,
  value,
  sub,
  tone = 'navy',
  to,
}: {
  label: string
  value: string | number
  sub?: string
  tone?: 'navy' | 'teal' | 'amber' | 'rose' | 'emerald'
  to?: string
}) {
  const colorMap = {
    navy: 'text-brand-navy',
    teal: 'text-brand-teal',
    amber: 'text-amber-700',
    rose: 'text-rose-700',
    emerald: 'text-emerald-700',
  }
  const inner = (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-brand-teal/40">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 font-heading text-2xl font-extrabold tabular-nums ${colorMap[tone]}`}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>}
    </div>
  )
  return to ? <Link to={to}>{inner}</Link> : inner
}

export function AdminPortalPage() {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const { data, isLoading, isError, refetch } = useGetAdminOverviewQuery(
    dateFrom || dateTo
      ? { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined }
      : undefined,
  )

  const summary = data?.summary

  return (
    <AdminLayout
      title="Parqorbit Administration Portal"
      subtitle="Live database ADMIN role verified. Monitor marketplace trust, owner verification, bookings, finances, and operations."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            aria-label="Analytics date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-36 h-9 text-xs bg-white"
          />
          <Input
            type="date"
            aria-label="Analytics date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-36 h-9 text-xs bg-white"
          />
          {(dateFrom || dateTo) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDateFrom('')
                setDateTo('')
              }}
            >
              Clear
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Refresh
          </Button>
        </div>
      }
    >
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading marketplace operations overview…
        </div>
      ) : isError || !data || !summary ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Backend ADMIN authorization check failed or overview could not be loaded.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-teal/25 bg-brand-teal-soft px-4 py-3 text-xs font-semibold text-brand-navy">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-brand-teal" />
              Live DB role verification active ({data.roles.join(', ')})
            </span>
            <span className="text-slate-600">
              Total registered accounts: <strong>{summary.totalUsers}</strong>
            </span>
          </div>

          {/* Trust & Operations Action Queue */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-teal" />
                Trust &amp; Operations Queue
              </CardTitle>
              <CardDescription>Items needing active administrator review or decision.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <MetricTile
                label="Pending Owners"
                value={summary.owners?.pendingVerification ?? summary.pendingOwnerReviews}
                sub={`${summary.owners?.informationRequested ?? 0} info requested`}
                tone="amber"
                to="/admin/owners/verification"
              />
              <MetricTile
                label="Pending Listings"
                value={summary.marketplace?.pendingListings ?? summary.pendingListingReviews ?? 0}
                sub={`${summary.marketplace?.suspendedListings ?? 0} suspended`}
                tone="amber"
                to="/admin/listings"
              />
              <MetricTile
                label="Open Tickets"
                value={summary.trustAndOperations?.openSupportTickets ?? 0}
                tone="teal"
                to="/admin/support"
              />
              <MetricTile
                label="Open Disputes"
                value={summary.trustAndOperations?.openDisputes ?? 0}
                tone="rose"
                to="/admin/disputes"
              />
              <MetricTile
                label="Active Reports"
                value={summary.trustAndOperations?.unreviewedReports ?? 0}
                tone="rose"
                to="/admin/reports"
              />
              <MetricTile
                label="Risk Flags"
                value={summary.trustAndOperations?.unresolvedRiskFlags ?? 0}
                tone="amber"
                to="/admin/risk-flags"
              />
            </CardContent>
          </Card>

          {/* Users & Marketplace */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="h-4 w-4 text-brand-teal" />
                  Customers &amp; Owners
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <MetricTile
                  label="Customers"
                  value={summary.customers?.total ?? 0}
                  sub={`${summary.customers?.active ?? 0} active · ${summary.customers?.suspended ?? 0} suspended`}
                  to="/admin/customers"
                />
                <MetricTile
                  label="Owners"
                  value={summary.owners?.total ?? 0}
                  sub={`${summary.owners?.approved ?? 0} verified · ${summary.owners?.suspended ?? 0} suspended`}
                  to="/admin/owners"
                />
                <MetricTile
                  label="Approved Listings"
                  value={summary.marketplace?.approvedListings ?? summary.approvedListings ?? 0}
                  sub={`of ${summary.marketplace?.totalListings ?? 0} total`}
                  tone="teal"
                  to="/admin/listings"
                />
                <MetricTile
                  label="Reviews Pending"
                  value={summary.trustAndOperations?.pendingReviewModeration ?? 0}
                  sub="Review moderation queue"
                  to="/admin/reviews"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <CalendarCheck className="h-4 w-4 text-brand-teal" />
                  Bookings &amp; Financial Health
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <MetricTile
                  label="Total Bookings"
                  value={summary.bookings?.total ?? summary.totalBookings ?? 0}
                  sub={`${summary.bookings?.completed ?? 0} completed · ${summary.bookings?.activeSessions ?? summary.activeSessions ?? 0} active`}
                  to="/admin/bookings"
                />
                <MetricTile
                  label="Captured Payments"
                  value={summary.payments?.capturedTotalFormatted ?? '₹0.00'}
                  sub={`${summary.payments?.capturedCount ?? summary.capturedPayments ?? 0} captured · ${summary.payments?.failedCount ?? 0} failed`}
                  tone="emerald"
                  to="/admin/payments"
                />
                <MetricTile
                  label="Refunds"
                  value={summary.payments?.processedRefundsFormatted ?? '₹0.00'}
                  sub={`${summary.payments?.pendingRefunds ?? summary.pendingRefunds ?? 0} pending`}
                  to="/admin/refunds"
                />
                <MetricTile
                  label="Recon Exceptions"
                  value={summary.reconciliationExceptions ?? 0}
                  sub={`Obligations due: ${summary.payments?.outstandingObligationsFormatted ?? '₹0.00'}`}
                  tone={(summary.reconciliationExceptions ?? 0) > 0 ? 'rose' : 'navy'}
                  to="/admin/reconciliation"
                />
              </CardContent>
            </Card>
          </div>

          {/* Quick Jump Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {[
              { to: '/admin/owners/verification', label: 'Owner Queue', icon: UserCheck },
              { to: '/admin/owners', label: 'Owners', icon: Building2 },
              { to: '/admin/customers', label: 'Customers', icon: Users },
              { to: '/admin/reviews', label: 'Reviews', icon: Star },
              { to: '/admin/reports', label: 'Reports', icon: Flag },
              { to: '/admin/support', label: 'Support', icon: LifeBuoy },
              { to: '/admin/disputes', label: 'Disputes', icon: Scale },
              { to: '/admin/risk-flags', label: 'Risk Flags', icon: AlertTriangle },
            ].map((item) => {
              const Icon = item.icon
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-brand-navy hover:border-brand-teal/40 hover:bg-brand-teal-soft/40 transition-colors"
                >
                  <Icon className="h-3.5 w-3.5 text-brand-teal shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
            <span>Financial controls remain governed by Phase 5 payment services.</span>
            <Link
              to="/admin/audit-logs"
              className="font-semibold text-brand-teal hover:underline inline-flex items-center gap-1"
            >
              <CreditCard className="h-3.5 w-3.5" />
              View Administrative Audit Logs →
            </Link>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
