import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion'
import {
  BarChart3,
  Building2,
  CalendarCheck,
  ChevronDown,
  CreditCard,
  Crown,
  Gift,
  Landmark,
  LifeBuoy,
  LogOut,
  Megaphone,
  Menu,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  User,
  UserCheck,
  X,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth, setActiveRole } from '@/features/auth/authSlice'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { cn } from '@/lib/utils'

interface NavLinkItem {
  label: string
  href: string
  isRoute: boolean
  exact?: boolean
  icon?: typeof Search
}

const GUEST_NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'Home', href: '/#home', isRoute: false },
  { label: 'Find Parking', href: '/search', isRoute: true },
  { label: 'Offers', href: '/offers', isRoute: true },
  { label: 'AI Assistant', href: '/parking-assistant', isRoute: true },
  { label: 'For Owners', href: '/#for-owners', isRoute: false },
]

const CUSTOMER_NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'Find Parking', href: '/search', isRoute: true, icon: Search },
  { label: 'AI Assistant', href: '/parking-assistant', isRoute: true, icon: Sparkles },
  { label: 'My Bookings', href: '/bookings', isRoute: true, icon: CalendarCheck },
  { label: 'Payments', href: '/payments', isRoute: true, icon: CreditCard },
  { label: 'Support', href: '/support', isRoute: true, icon: LifeBuoy },
]

const OWNER_NAV_LINKS: readonly NavLinkItem[] = [
  { label: 'My Listings', href: '/owner/listings', isRoute: true, icon: Building2 },
  { label: 'Gate & Bookings', href: '/owner/bookings', isRoute: true, icon: CalendarCheck },
  { label: 'Earnings', href: '/owner/earnings', isRoute: true, icon: CreditCard },
  { label: 'Insights', href: '/owner/insights', isRoute: true, icon: BarChart3 },
  { label: 'Reviews', href: '/owner/reviews', isRoute: true, icon: Star },
]

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const { user, activeRole } = useAppSelector((state) => state.auth)
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const { scrollYProgress } = useScroll()
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 })

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const hasCustomer = Boolean(user?.roles.includes('CUSTOMER'))
  const hasOwner = Boolean(user?.roles.includes('OWNER'))
  const hasAdmin = Boolean(user?.roles.includes('ADMIN'))
  const isMultiRole = hasCustomer && hasOwner

  // Determine the clean active workspace mode so the header never displays both Driver & Owner bars simultaneously
  const onOwnerRoute = location.pathname.startsWith('/owner')
  const effectiveMode: 'GUEST' | 'CUSTOMER' | 'OWNER' | 'ADMIN' = !user
    ? 'GUEST'
    : onOwnerRoute && hasOwner
      ? 'OWNER'
      : activeRole === 'OWNER' && hasOwner
        ? 'OWNER'
        : hasCustomer
          ? 'CUSTOMER'
          : hasOwner
            ? 'OWNER'
            : hasAdmin
              ? 'ADMIN'
              : 'GUEST'

  const centerLinks: readonly NavLinkItem[] =
    effectiveMode === 'OWNER'
      ? OWNER_NAV_LINKS
      : effectiveMode === 'CUSTOMER'
        ? CUSTOMER_NAV_LINKS
        : GUEST_NAV_LINKS

  const isLinkActive = (item: NavLinkItem) => {
    if (!item.isRoute) return false
    if (item.exact) return location.pathname === item.href
    return location.pathname === item.href || location.pathname.startsWith(`${item.href}/`)
  }

  const handleAnchorClick = (href: string) => {
    setMobileOpen(false)
    if (location.pathname === '/' && href.startsWith('/#')) {
      const targetId = href.slice(2)
      const element = document.getElementById(targetId)
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
  }

  const handleSwitchMode = (target: 'CUSTOMER' | 'OWNER') => {
    setMobileOpen(false)
    setAccountMenuOpen(false)
    dispatch(setActiveRole(target))
    if (target === 'OWNER') {
      navigate('/owner/listings')
    } else {
      navigate('/search')
    }
  }

  const handleLogout = async () => {
    setMobileOpen(false)
    setAccountMenuOpen(false)
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  const displayName =
    effectiveMode === 'OWNER'
      ? user?.ownerProfile?.businessName || user?.ownerProfile?.displayName || user?.email?.split('@')[0] || 'Owner'
      : user?.customerProfile?.displayName || user?.email?.split('@')[0] || 'Account'

  const avatarInitial = displayName.charAt(0).toUpperCase()

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full transition-shadow duration-300',
        scrolled
          ? 'border-b border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_4px_20px_rgba(15,23,42,0.07)]'
          : 'border-b border-slate-100 bg-white',
      )}
    >
      <div className="container flex h-[72px] items-center justify-between gap-4">
        {/* Left: Brand Logo + Active Workspace Indicator */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to={effectiveMode === 'OWNER' ? '/owner/listings' : '/'}
            onClick={() => effectiveMode !== 'OWNER' && handleAnchorClick('/#home')}
            className="group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-xl"
            aria-label="Parqorbit Home"
          >
            <BrandLogo className="transition-transform duration-200 group-hover:scale-[1.02]" />
          </Link>
          {effectiveMode === 'OWNER' && (
            <Badge variant="teal" className="hidden xl:inline-flex text-[10px] font-bold uppercase tracking-wider">
              Owner
            </Badge>
          )}
        </div>

        {/* Center: Clean, Single-Line Context-Aware Navigation (max 5 links, never wraps) */}
        <nav
          className="hidden lg:flex items-center gap-1 min-w-0"
          aria-label="Main navigation"
        >
          {centerLinks.map((item) => {
            const active = isLinkActive(item)
            return item.isRoute ? (
              <Link
                key={item.label}
                to={item.href}
                className={cn(
                  'whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-brand-teal-soft text-brand-teal font-semibold'
                    : 'text-slate-600 hover:bg-slate-100/90 hover:text-brand-navy',
                )}
              >
                {item.label}
              </Link>
            ) : (
              <a
                key={item.label}
                href={item.href}
                onClick={(e) => {
                  if (location.pathname === '/') {
                    e.preventDefault()
                    handleAnchorClick(item.href)
                  }
                }}
                className="whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100/90 hover:text-brand-navy"
              >
                {item.label}
              </a>
            )
          })}
        </nav>

        {/* Right: Role Switcher (if multi-role) + Clean Account Menu OR Guest Login CTAs */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          {user && (hasCustomer || hasOwner || hasAdmin) ? (
            <>
              {isMultiRole && (
                <div
                  className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/90 p-0.5"
                  role="group"
                  aria-label="Switch workspace mode"
                  data-testid="navbar-role-switcher"
                >
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('CUSTOMER')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all',
                      effectiveMode === 'CUSTOMER'
                        ? 'bg-white text-brand-navy shadow-sm'
                        : 'text-slate-500 hover:text-brand-navy',
                    )}
                  >
                    <User className="h-3.5 w-3.5 text-brand-teal" />
                    Driver
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('OWNER')}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all',
                      effectiveMode === 'OWNER'
                        ? 'bg-brand-navy text-white shadow-sm'
                        : 'text-slate-500 hover:text-brand-navy',
                    )}
                  >
                    <Building2 className="h-3.5 w-3.5 text-brand-teal" />
                    Owner
                  </button>
                </div>
              )}

              {effectiveMode === 'ADMIN' && !hasCustomer && !hasOwner && (
                <Button asChild size="sm" variant="navy" className="h-9 rounded-xl px-3.5 text-xs">
                  <Link to="/admin/portal">
                    <ShieldCheck className="h-3.5 w-3.5 text-brand-teal" />
                    Admin Portal
                  </Link>
                </Button>
              )}

              <Popover open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    data-testid="navbar-account-menu-trigger"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white pl-2 pr-3 py-1.5 text-xs font-semibold text-brand-navy shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-navy text-xs font-bold text-white shrink-0">
                      {avatarInitial}
                    </span>
                    <span className="max-w-[110px] truncate">{displayName}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  sideOffset={8}
                  className="w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl"
                >
                  <div className="px-3 py-2.5 border-b border-slate-100">
                    <p className="text-xs font-bold text-brand-navy truncate">{displayName}</p>
                    <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {user.roles.map((r) => (
                        <Badge
                          key={r}
                          variant={r === effectiveMode ? 'teal' : 'neutral'}
                          className="text-[10px] px-1.5 py-0"
                        >
                          {r}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="py-1.5 space-y-0.5">
                    {effectiveMode === 'OWNER' ? (
                      <>
                        <Link
                          to="/owner/subscription"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <Crown className="h-4 w-4 text-brand-teal" />
                          Subscription &amp; Billing
                        </Link>
                        <Link
                          to="/owner/promotions"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <Megaphone className="h-4 w-4 text-brand-teal" />
                          Promotions &amp; Featured
                        </Link>
                        <Link
                          to="/owner/onboarding"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <UserCheck className="h-4 w-4 text-brand-teal" />
                          Onboarding &amp; Verification
                        </Link>
                        <Link
                          to="/owner/settlements"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <Landmark className="h-4 w-4 text-brand-teal" />
                          Settlements &amp; Payouts
                        </Link>
                        <Link
                          to="/owner/support"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <LifeBuoy className="h-4 w-4 text-brand-teal" />
                          Owner Support &amp; Disputes
                        </Link>
                        <div className="my-1 border-t border-slate-100" />
                        <Link
                          to="/search"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <Search className="h-4 w-4 text-slate-400" />
                          Browse Marketplace
                        </Link>
                        <Link
                          to="/parking-assistant"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                        >
                          <Sparkles className="h-4 w-4 text-slate-400" />
                          AI Parking Assistant
                        </Link>
                      </>
                    ) : (
                      <>
                        {hasCustomer && (
                          <>
                            <Link
                              to="/offers"
                              onClick={() => setAccountMenuOpen(false)}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                            >
                              <Gift className="h-4 w-4 text-brand-teal" />
                              Offers, Referrals &amp; Loyalty
                            </Link>
                            <Link
                              to="/account"
                              onClick={() => setAccountMenuOpen(false)}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                            >
                              <User className="h-4 w-4 text-brand-teal" />
                              Driver Account &amp; Profile
                            </Link>
                            <Link
                              to="/support/disputes"
                              onClick={() => setAccountMenuOpen(false)}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                            >
                              <Scale className="h-4 w-4 text-brand-teal" />
                              Booking Disputes
                            </Link>
                          </>
                        )}
                      </>
                    )}

                    {hasAdmin && (
                      <Link
                        to="/admin/portal"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-brand-navy"
                      >
                        <ShieldCheck className="h-4 w-4 text-brand-teal" />
                        Admin Portal
                      </Link>
                    )}
                  </div>

                  <div className="pt-1.5 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isLoggingOut}
                      onClick={() => void handleLogout()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                    >
                      <LogOut className="h-4 w-4" />
                      {isLoggingOut ? 'Signing Out…' : 'Sign Out'}
                    </button>
                  </div>
                </PopoverContent>
              </Popover>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="h-10 px-4 text-sm font-semibold whitespace-nowrap"
              >
                <Link to="/user/login">
                  <User className="h-4 w-4 text-slate-500" />
                  User Login
                </Link>
              </Button>
              <Button
                variant="navy"
                size="sm"
                asChild
                className="h-10 px-4 text-sm font-semibold whitespace-nowrap transition-transform hover:-translate-y-0.5"
              >
                <Link to="/owner/login">
                  <Building2 className="h-4 w-4 text-brand-teal" />
                  Owner Login
                </Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile Hamburger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex lg:hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-brand-navy transition-colors hover:bg-slate-50"
          aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Subtle Scroll Progress Indicator */}
      <motion.div
        style={{ scaleX }}
        className="h-[2px] w-full origin-left bg-brand-teal/85"
        aria-hidden="true"
      />

      {/* Animated Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
            className="lg:hidden overflow-hidden border-t border-slate-200 bg-white shadow-card-hover"
          >
            <div className="container py-5 space-y-4">
              {user && isMultiRole && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('CUSTOMER')}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold',
                      effectiveMode === 'CUSTOMER'
                        ? 'bg-white text-brand-navy shadow-sm'
                        : 'text-slate-600',
                    )}
                  >
                    <User className="h-3.5 w-3.5 text-brand-teal" />
                    Driver Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('OWNER')}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold',
                      effectiveMode === 'OWNER'
                        ? 'bg-brand-navy text-white shadow-sm'
                        : 'text-slate-600',
                    )}
                  >
                    <Building2 className="h-3.5 w-3.5 text-brand-teal" />
                    Owner Mode
                  </button>
                </div>
              )}

              <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
                {centerLinks.map((item) => {
                  const active = isLinkActive(item)
                  return item.isRoute ? (
                    <Link
                      key={item.label}
                      to={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors',
                        active
                          ? 'bg-brand-teal-soft text-brand-teal'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-brand-navy',
                      )}
                    >
                      {item.label}
                    </Link>
                  ) : (
                    <a
                      key={item.label}
                      href={item.href}
                      onClick={(e) => {
                        if (location.pathname === '/') {
                          e.preventDefault()
                          handleAnchorClick(item.href)
                        }
                      }}
                      className="rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-brand-navy"
                    >
                      {item.label}
                    </a>
                  )
                })}
              </nav>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                {user && (hasCustomer || hasOwner || hasAdmin) ? (
                  <>
                    {effectiveMode === 'OWNER' ? (
                      <>
                        <Button variant="outline" asChild className="w-full justify-center">
                          <Link to="/owner/onboarding" onClick={() => setMobileOpen(false)}>
                            Onboarding &amp; KYC
                          </Link>
                        </Button>
                        <Button variant="outline" asChild className="w-full justify-center">
                          <Link to="/owner/settlements" onClick={() => setMobileOpen(false)}>
                            Settlements
                          </Link>
                        </Button>
                        <Button variant="outline" asChild className="w-full justify-center sm:col-span-2">
                          <Link to="/owner/support" onClick={() => setMobileOpen(false)}>
                            Owner Support &amp; Disputes
                          </Link>
                        </Button>
                      </>
                    ) : (
                      <>
                        {hasCustomer && (
                          <Button variant="outline" asChild className="w-full justify-center">
                            <Link to="/account" onClick={() => setMobileOpen(false)}>
                              <User className="h-4 w-4 text-brand-teal" />
                              Driver Account
                            </Link>
                          </Button>
                        )}
                        <Button variant="outline" asChild className="w-full justify-center">
                          <Link to="/support/disputes" onClick={() => setMobileOpen(false)}>
                            Disputes
                          </Link>
                        </Button>
                      </>
                    )}

                    {hasAdmin && (
                      <Button variant="navy" asChild className="w-full justify-center sm:col-span-2">
                        <Link to="/admin/portal" onClick={() => setMobileOpen(false)}>
                          <ShieldCheck className="h-4 w-4 text-brand-teal" />
                          Admin Portal
                        </Link>
                      </Button>
                    )}

                    <Button
                      variant="ghost"
                      className="w-full justify-center sm:col-span-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                      onClick={() => void handleLogout()}
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" asChild className="w-full justify-center">
                      <Link to="/user/login" onClick={() => setMobileOpen(false)}>
                        <User className="h-4 w-4 text-slate-500" />
                        User Login
                      </Link>
                    </Button>
                    <Button variant="navy" asChild className="w-full justify-center">
                      <Link to="/owner/login" onClick={() => setMobileOpen(false)}>
                        <Building2 className="h-4 w-4 text-brand-teal" />
                        Owner Login
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}
