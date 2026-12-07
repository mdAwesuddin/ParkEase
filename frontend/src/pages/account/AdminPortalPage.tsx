import { Link, useNavigate } from 'react-router-dom'
import { Building2, CheckCircle2, Loader2, LogOut, ShieldCheck } from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useGetAdminOverviewQuery, useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'

export function AdminPortalPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const { data, isLoading, isError } = useGetAdminOverviewQuery()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container h-[70px] flex items-center justify-between">
          <Link to="/" aria-label="Parqorbit Home">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-3">
            <Badge variant="default">ADMIN RBAC</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="container py-12 max-w-4xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <Badge variant="teal">Protected Admin Console</Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Parqorbit Administration Portal
            </h1>
            <p className="text-sm text-slate-600">
              Live database <code>ADMIN</code> role verified. Review submitted parking listings and
              manage marketplace trust.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" asChild>
              <Link to="/admin/bookings">Manage Bookings</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin/payments">Payments</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin/refunds">Refunds</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin/settlements">Settlements</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin/reconciliation">Reconciliation</Link>
            </Button>
            <Button asChild>
              <Link to="/admin/listings">
                <Building2 className="h-4 w-4" />
                Moderate Parking Listings
              </Link>
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-teal" />
              Platform Moderation &amp; Operations Overview
            </CardTitle>
            <CardDescription>Authenticated administrator: {user?.email}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading ? (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Verifying backend ADMIN authorization…
              </div>
            ) : isError || !data ? (
              <p className="text-sm font-medium text-red-600">
                Backend ADMIN authorization check failed.
              </p>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-4 py-3 text-sm font-semibold text-brand-navy">
                  <CheckCircle2 className="h-4 w-4 text-brand-teal" />
                  Backend live DB role check passed ({data.roles.join(', ')})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Registered Users
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-navy tabular-nums">
                      {data.summary.totalUsers}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Pending Owner Reviews
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-amber tabular-nums">
                      {data.summary.pendingOwnerReviews}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Pending Listings
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-amber tabular-nums">
                      {data.summary.pendingListingReviews ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Approved Listings
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-teal tabular-nums">
                      {data.summary.approvedListings ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Total Bookings
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-navy tabular-nums">
                      {data.summary.totalBookings ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Active Sessions
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-teal tabular-nums">
                      {data.summary.activeSessions ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Captured Payments
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-emerald-700 tabular-nums">
                      {data.summary.capturedPayments ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Pending Refunds
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-brand-amber tabular-nums">
                      {data.summary.pendingRefunds ?? 0}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Recon Exceptions
                    </p>
                    <p className="mt-1 font-heading text-2xl font-extrabold text-rose-700 tabular-nums">
                      {data.summary.reconciliationExceptions ?? 0}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
