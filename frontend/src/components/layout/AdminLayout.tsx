import { useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  CreditCard,
  Crown,
  FileSearch,
  Flag,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'

interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  exact?: boolean
}

const ADMIN_NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: 'Dashboard',
    items: [
      { to: '/admin/portal', label: 'Overview & Analytics', icon: LayoutDashboard, exact: true },
      { to: '/admin/ai-insights', label: 'AI Insights & Usage', icon: Sparkles },
    ],
  },
  {
    title: 'User Management',
    items: [
      { to: '/admin/owners/verification', label: 'Owner Verification', icon: UserCheck, exact: true },
      { to: '/admin/owners', label: 'Owners', icon: Building2, exact: true },
      { to: '/admin/customers', label: 'Customers', icon: Users },
    ],
  },
  {
    title: 'Marketplace',
    items: [
      { to: '/admin/listings', label: 'Listing Moderation', icon: ShieldCheck },
      { to: '/admin/reviews', label: 'Reviews & Ratings', icon: Star },
      { to: '/admin/reports', label: 'Reports & Abuse', icon: Flag },
    ],
  },
  {
    title: 'Operations',
    items: [
      { to: '/admin/bookings', label: 'Bookings & Sessions', icon: CalendarCheck },
      { to: '/admin/support', label: 'Support Tickets', icon: LifeBuoy },
      { to: '/admin/disputes', label: 'Booking Disputes', icon: Scale },
      { to: '/admin/risk-flags', label: 'Risk Monitoring', icon: AlertTriangle },
    ],
  },
  {
    title: 'Growth & Monetization',
    items: [
      { to: '/admin/growth', label: 'Growth Analytics', icon: TrendingUp },
      { to: '/admin/monetization', label: 'Monetization & Plans', icon: Crown },
      { to: '/admin/campaigns', label: 'Campaigns & Coupons', icon: Megaphone },
      { to: '/admin/promotions', label: 'Featured & Promos', icon: Sparkles },
    ],
  },
  {
    title: 'Financial',
    items: [
      { to: '/admin/payments', label: 'Payments', icon: CreditCard },
      { to: '/admin/refunds', label: 'Refunds', icon: RotateCcw },
      { to: '/admin/settlements', label: 'Settlements', icon: Landmark },
      { to: '/admin/reconciliation', label: 'Reconciliation', icon: RefreshCw },
    ],
  },
  {
    title: 'Administration',
    items: [{ to: '/admin/audit-logs', label: 'Audit Logs', icon: FileSearch }],
  },
]

export function AdminLayout({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
  children: ReactNode
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  const isActive = (item: NavItem) => {
    if (item.exact) return location.pathname === item.to
    return location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)
  }

  const navList = (
    <nav aria-label="Admin Portal Navigation" className="space-y-5">
      {ADMIN_NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {group.title}
          </p>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon
              const active = isActive(item)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand-teal text-white shadow-sm'
                      : 'text-slate-600 hover:bg-brand-teal-soft/60 hover:text-brand-navy'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-brand-teal'}`} />
                  <span className="truncate">{item.label}</span>
                </Link>
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen bg-surface-soft flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 min-h-[68px] py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Toggle admin navigation"
              data-testid="admin-nav-drawer-toggle"
              className="lg:hidden h-9 w-9 rounded-xl"
              onClick={() => setDrawerOpen((v) => !v)}
            >
              {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </Button>
            <Link to="/admin/portal" aria-label="Parqorbit Admin Portal">
              <BrandLogo />
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden sm:inline text-xs font-medium text-slate-500">
              {user?.email}
            </span>
            <Badge variant="default">Administrator</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1440px] flex-1 flex">
        {/* Desktop sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 bg-white/80 p-4">
          {navList}
        </aside>

        {/* Mobile/Tablet overlay drawer */}
        {drawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div className="w-72 max-w-[85vw] bg-white border-r border-slate-200 p-4 overflow-y-auto shadow-xl">
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                <span className="font-heading text-sm font-extrabold text-brand-navy">
                  Admin Navigation
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              {navList}
            </div>
            <button
              type="button"
              aria-label="Close navigation backdrop"
              className="flex-1 bg-slate-900/30"
              onClick={() => setDrawerOpen(false)}
            />
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
                {title}
              </h1>
              {subtitle && <p className="text-sm text-slate-600">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
          {children}
        </main>
      </div>
    </div>
  )
}
