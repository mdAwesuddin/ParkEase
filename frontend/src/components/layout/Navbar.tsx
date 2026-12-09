import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useScroll, useSpring } from 'framer-motion'
import { Building2, LogOut, Menu, User, X } from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Button } from '@/components/ui/button'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth, setActiveRole } from '@/features/auth/authSlice'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { cn } from '@/lib/utils'

const NAV_LINKS = [
  { label: 'Home', href: '/#home', isRoute: false },
  { label: 'Find Parking', href: '/search', isRoute: true },
  { label: 'How It Works', href: '/#how-it-works', isRoute: false },
  { label: 'For Owners', href: '/#for-owners', isRoute: false },
  { label: 'About Us', href: '/#about-us', isRoute: false },
] as const

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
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

  const handleLogout = async () => {
    setMobileOpen(false)
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  const hasCustomer = Boolean(user?.roles.includes('CUSTOMER'))
  const hasOwner = Boolean(user?.roles.includes('OWNER'))

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full transition-shadow duration-300',
        scrolled
          ? 'border-b border-slate-200 bg-white shadow-[0_4px_20px_rgba(15,23,42,0.07)]'
          : 'border-b border-slate-100 bg-white',
      )}
    >
      <div className="container flex h-[74px] items-center justify-between gap-4">
        <Link
          to="/"
          onClick={() => handleAnchorClick('/#home')}
          className="group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-xl"
          aria-label="Parqorbit Home"
        >
          <BrandLogo className="transition-transform duration-200 group-hover:scale-[1.02]" />
        </Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map((item) =>
            item.isRoute ? (
              <Link
                key={item.label}
                to={item.href}
                className="relative rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100/90 hover:text-brand-navy"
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
                className="relative rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100/90 hover:text-brand-navy"
              >
                {item.label}
              </a>
            ),
          )}
        </nav>

        {/* Right Actions: Public User/Owner Login OR Authenticated Account & Role Switcher */}
        <div className="hidden lg:flex items-center gap-2">
          {user && (hasCustomer || hasOwner) ? (
            <>
              {hasCustomer && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 px-3 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('CUSTOMER'))
                      navigate('/bookings')
                    }}
                  >
                    My Bookings
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 px-3 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('CUSTOMER'))
                      navigate('/payments')
                    }}
                  >
                    Payments
                  </Button>
                  <Button
                    variant={activeRole === 'CUSTOMER' ? 'outline' : 'ghost'}
                    size="sm"
                    className="h-9 px-3.5 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('CUSTOMER'))
                      navigate('/account')
                    }}
                  >
                    <User className="h-3.5 w-3.5 text-brand-teal" />
                    Driver Account
                  </Button>
                </>
              )}
              {hasOwner && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('OWNER'))
                      navigate('/owner/bookings')
                    }}
                  >
                    Gate &amp; Bookings
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 px-3 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('OWNER'))
                      navigate('/owner/earnings')
                    }}
                  >
                    Earnings
                  </Button>
                  <Button
                    variant={activeRole === 'OWNER' ? 'navy' : 'outline'}
                    size="sm"
                    className="h-9 px-3.5 text-xs font-semibold"
                    onClick={() => {
                      dispatch(setActiveRole('OWNER'))
                      navigate('/owner/listings')
                    }}
                  >
                    <Building2 className="h-3.5 w-3.5 text-brand-teal" />
                    My Listings
                  </Button>
                </>
              )}
              <Button
                variant="ghost"
                size="sm"
                className="h-9 px-3 text-xs font-semibold"
                onClick={() => {
                  if (hasOwner && activeRole === 'OWNER') {
                    navigate('/owner/support')
                  } else {
                    navigate('/support')
                  }
                }}
              >
                Support
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-9 px-3 text-xs font-semibold text-slate-600"
                disabled={isLoggingOut}
                onClick={() => void handleLogout()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="h-10 px-4 text-sm font-semibold"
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
                className="h-10 px-4 text-sm font-semibold transition-transform hover:-translate-y-0.5"
              >
                <Link to="/owner/login">
                  <Building2 className="h-4 w-4 text-brand-teal" />
                  Owner Login
                </Link>
              </Button>
            </>
          )}
        </div>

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
              <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
                {NAV_LINKS.map((item) =>
                  item.isRoute ? (
                    <Link
                      key={item.label}
                      to={item.href}
                      onClick={() => setMobileOpen(false)}
                      className="rounded-xl px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-brand-navy"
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
                  ),
                )}
              </nav>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
                {user && (hasCustomer || hasOwner) ? (
                  <>
                    {hasCustomer && (
                      <Button
                        variant="outline"
                        className="w-full justify-center"
                        onClick={() => {
                          setMobileOpen(false)
                          dispatch(setActiveRole('CUSTOMER'))
                          navigate('/account')
                        }}
                      >
                        <User className="h-4 w-4 text-brand-teal" />
                        Driver Account
                      </Button>
                    )}
                    {hasOwner && (
                      <Button
                        variant="navy"
                        className="w-full justify-center"
                        onClick={() => {
                          setMobileOpen(false)
                          dispatch(setActiveRole('OWNER'))
                          navigate('/owner/listings')
                        }}
                      >
                        <Building2 className="h-4 w-4 text-brand-teal" />
                        My Listings
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className="w-full justify-center sm:col-span-2"
                      onClick={() => {
                        setMobileOpen(false)
                        if (hasOwner && activeRole === 'OWNER') {
                          navigate('/owner/support')
                        } else {
                          navigate('/support')
                        }
                      }}
                    >
                      Support &amp; Disputes
                    </Button>
                    <Button
                      variant="ghost"
                      className="w-full justify-center sm:col-span-2"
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
