import { Link } from 'react-router-dom'
import { ArrowRight, HelpCircle, Mail, MapPin, ShieldCheck } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Button } from '@/components/ui/button'

const CURRENT_YEAR = new Date().getFullYear()
const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() || ''

export function Footer() {
  return (
    <footer className="bg-surface-darker text-slate-300 border-t border-slate-800/80">
      <div className="container py-16 lg:py-20">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-5">
            <Link to="/" aria-label="Parqorbit Home">
              <BrandLogo variant="light" />
            </Link>
            <p className="text-sm leading-relaxed text-slate-400 max-w-sm">
              Parqorbit connects urban drivers with verified parking facilities, EV hubs, and
              private property spaces through transparent availability and booking tools.
            </p>
            <div className="inline-flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs text-slate-400 max-w-sm">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
              <span>
                All published parking listings are reviewed before going live, and bookings
                include digital QR access and dedicated support workflows.
              </span>
            </div>
          </div>

          {/* Explore */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-white">
              Marketplace
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/search" className="hover:text-white transition-colors">
                  Find Parking
                </Link>
              </li>
              <li>
                <Link to="/offers" className="hover:text-white transition-colors">
                  Offers &amp; Coupons
                </Link>
              </li>
              <li>
                <Link to="/parking-assistant" className="hover:text-white transition-colors">
                  AI Parking Assistant
                </Link>
              </li>
              <li>
                <a href="/#how-it-works" className="hover:text-white transition-colors">
                  How It Works
                </a>
              </li>
            </ul>
          </div>

          {/* Account Access (Strictly User & Owner only — never public Admin Login) */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-white">
              Portals
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/user/login" className="hover:text-white transition-colors">
                  User Login
                </Link>
              </li>
              <li>
                <Link to="/owner/login" className="hover:text-white transition-colors">
                  Owner Login
                </Link>
              </li>
              <li>
                <a href="/#for-owners" className="hover:text-white transition-colors">
                  List Your Space
                </a>
              </li>
              <li>
                <a href="/#faq" className="hover:text-white transition-colors">
                  Help &amp; FAQ
                </a>
              </li>
            </ul>
          </div>

          {/* Help & Support */}
          <div className="lg:col-span-4 space-y-4">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-white">
              Need Assistance?
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Ask our AI Parking Assistant about pricing, cancellations, or QR entry, or open a
              support ticket from your account dashboard for human assistance.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild>
                <Link to="/parking-assistant">
                  Ask Parking Assistant
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="outline"
                asChild
                className="border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800 hover:text-white"
              >
                <Link to="/support">
                  <HelpCircle className="h-4 w-4" />
                  Support Center
                </Link>
              </Button>
            </div>
            {SUPPORT_EMAIL && (
              <p className="flex items-center gap-2 text-xs text-slate-400 pt-1">
                <Mail className="h-3.5 w-3.5 text-brand-teal" />
                <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-white transition-colors">
                  {SUPPORT_EMAIL}
                </a>
              </p>
            )}
          </div>
        </div>

        <div className="mt-14 pt-8 border-t border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-brand-teal" />
            <span>&copy; {CURRENT_YEAR} Parqorbit Marketplace. All rights reserved.</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="/#about-us" className="hover:text-slate-300 transition-colors">
              About Parqorbit
            </a>
            <a href="/#faq" className="hover:text-slate-300 transition-colors">
              FAQ
            </a>
            <Link to="/user/login" className="hover:text-slate-300 transition-colors">
              Driver Access
            </Link>
            <Link to="/owner/login" className="hover:text-slate-300 transition-colors">
              Owner Access
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
