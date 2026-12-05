import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, MapPin, ShieldCheck } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const CURRENT_YEAR = new Date().getFullYear()

export function Footer() {
  const [email, setEmail] = useState('')
  const [subscribed, setSubscribed] = useState(false)

  const handleUpdatesSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim()) return
    setSubscribed(true)
    setEmail('')
  }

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
              Parqorbit is a parking marketplace built to connect urban drivers with
              well-maintained garages, EV hubs, and private property spaces.
            </p>
            <div className="inline-flex items-start gap-2.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs text-slate-400 max-w-sm">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
              <span>
                Phase 1 Interactive Preview: Listings, rates, and estimators shown on this
                site use local demonstration data.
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
                <a href="/#find-parking" className="hover:text-white transition-colors">
                  Find Parking
                </a>
              </li>
              <li>
                <a href="/#featured-locations" className="hover:text-white transition-colors">
                  Featured Districts
                </a>
              </li>
              <li>
                <a href="/#how-it-works" className="hover:text-white transition-colors">
                  How It Works
                </a>
              </li>
              <li>
                <a href="/#platform-features" className="hover:text-white transition-colors">
                  Platform Features
                </a>
              </li>
            </ul>
          </div>

          {/* Account Access (Strictly User & Owner only) */}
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

          {/* Release Updates */}
          <div className="lg:col-span-4 space-y-4">
            <h3 className="font-heading text-sm font-bold uppercase tracking-wider text-white">
              Product Launch Updates
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Follow upcoming releases including live booking checkout, OpenStreetMap
              integration, and owner onboarding tools.
            </p>
            {subscribed ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-brand-teal/30 bg-brand-teal/10 px-4 py-3 text-sm text-teal-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-teal" />
                <span>Preview saved locally. No external email list is connected in Phase 1.</span>
              </div>
            ) : (
              <form onSubmit={handleUpdatesSubmit} className="flex flex-col sm:flex-row gap-2.5">
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your email"
                  aria-label="Email address for product updates"
                  className="bg-slate-900 border-slate-700 text-white placeholder:text-slate-500 focus-visible:ring-brand-teal"
                />
                <Button type="submit" className="shrink-0">
                  Notify Me
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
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
              Demo Data Notice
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
