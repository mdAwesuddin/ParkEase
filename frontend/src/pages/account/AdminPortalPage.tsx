import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Building2,
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useGetAdminOverviewQuery, useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'

const ADMIN_MENU_GROUPS = [
  {
    label: 'Operations',
    items: [
      {
        to: '/admin/listings',
        label: 'Moderate Parking Listings',
        description: 'Approve, reject & audit spaces',
        icon: Building2,
      },
      {
        to: '/admin/bookings',
        label: 'Manage Bookings',
        description: 'View reservations & sessions',
        icon: CalendarCheck,
      },
    ],
  },
  {
    label: 'Payments & Finance',
    items: [
      {
        to: '/admin/payments',
        label: 'Payments',
        description: 'Orders, captures & receipts',
        icon: CreditCard,
      },
      {
        to: '/admin/refunds',
        label: 'Refunds',
        description: 'Monitor & initiate refunds',
        icon: RotateCcw,
      },
      {
        to: '/admin/settlements',
        label: 'Settlements',
        description: 'Commissions & Route transfers',
        icon: Landmark,
      },
      {
        to: '/admin/reconciliation',
        label: 'Reconciliation',
        description: 'Exceptions & webhook retries',
        icon: RefreshCw,
      },
    ],
  },
] as const

export function AdminPortalPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const { data, isLoading, isError } = useGetAdminOverviewQuery()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()
  const [menuOpen, setMenuOpen] = useState(false)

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
        <div className="flex items-start justify-between gap-4">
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

          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Open admin menu"
                data-testid="admin-menu-trigger"
                className="h-11 w-11 shrink-0 rounded-xl border-slate-200 bg-white text-brand-navy shadow-sm hover:border-brand-teal/40 hover:bg-brand-teal-soft/50"
              >
                <Menu className="h-5 w-5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={8}
              className="w-72 p-2"
              data-testid="admin-menu-dropdown"
            >
              <nav aria-label="Admin sections" className="space-y-2">
                {ADMIN_MENU_GROUPS.map((group, groupIdx) => (
                  <div
                    key={group.label}
                    className={groupIdx > 0 ? 'border-t border-slate-100 pt-2' : undefined}
                  >
                    <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            onClick={() => setMenuOpen(false)}
                            className="flex items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-brand-teal-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal"
                          >
                            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-soft text-brand-teal">
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-brand-navy">
                                {item.label}
                              </span>
                              <span className="block text-xs text-slate-500">
                                {item.description}
                              </span>
                            </span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </nav>
            </PopoverContent>
          </Popover>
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
