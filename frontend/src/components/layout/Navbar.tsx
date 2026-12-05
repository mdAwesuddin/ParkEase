import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Building2, Menu, User, X } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const NAV_LINKS = [
  { label: 'Home', href: '/#home' },
  { label: 'Find Parking', href: '/#find-parking' },
  { label: 'How It Works', href: '/#how-it-works' },
  { label: 'For Owners', href: '/#for-owners' },
  { label: 'About Us', href: '/#about-us' },
] as const

export function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()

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

  return (
    <header
      className={cn(
        'sticky top-0 z-40 w-full transition-all duration-300',
        scrolled
          ? 'border-b border-slate-200 bg-white shadow-[0_2px_16px_rgba(15,23,42,0.06)]'
          : 'border-b border-slate-100 bg-white',
      )}
    >
      <div className="container flex h-[74px] items-center justify-between gap-4">
        <Link
          to="/"
          onClick={() => handleAnchorClick('/#home')}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-xl"
          aria-label="ParkEase Home"
        >
          <BrandLogo />
        </Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map((item) => (
            <a
              key={item.label}
              href={item.href}
              onClick={(e) => {
                if (location.pathname === '/') {
                  e.preventDefault()
                  handleAnchorClick(item.href)
                }
              }}
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100/80 hover:text-brand-navy"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-2.5">
          <Button variant="ghost" size="sm" asChild className="h-10 px-4 text-sm font-semibold">
            <Link to="/user/login">
              <User className="h-4 w-4 text-slate-500" />
              User Login
            </Link>
          </Button>
          <Button variant="navy" size="sm" asChild className="h-10 px-4 text-sm font-semibold">
            <Link to="/owner/login">
              <Building2 className="h-4 w-4 text-brand-teal" />
              Owner Login
            </Link>
          </Button>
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

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white shadow-card-hover">
          <div className="container py-5 space-y-4">
            <nav className="flex flex-col space-y-1" aria-label="Mobile navigation">
              {NAV_LINKS.map((item) => (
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
              ))}
            </nav>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
              <Button variant="outline" asChild className="w-full justify-center">
                <Link to="/user/login">
                  <User className="h-4 w-4 text-slate-500" />
                  User Login
                </Link>
              </Button>
              <Button variant="navy" asChild className="w-full justify-center">
                <Link to="/owner/login">
                  <Building2 className="h-4 w-4 text-brand-teal" />
                  Owner Login
                </Link>
              </Button>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
