import { ArrowDownRight, Compass, ShieldCheck, Zap } from 'lucide-react'
import { ParkingSearchBar } from './ParkingSearchBar'

export function HeroSection() {
  return (
    <section id="home" className="relative">
      {/* Architectural Hero Canvas */}
      <div className="relative overflow-hidden bg-brand-navy">
        <img
          src="/images/hero-pavilion.jpg"
          alt="Contemporary urban parking pavilion at dusk"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(15, 23, 42, 0.92) 0%, rgba(15, 23, 42, 0.78) 52%, rgba(15, 23, 42, 0.45) 100%)',
          }}
        />

        <div className="container relative z-10 pt-14 pb-28 sm:pt-20 sm:pb-36 lg:pt-24 lg:pb-40">
          <div className="max-w-3xl space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-300">
              ParkEase Urban Parking Marketplace
            </p>

            <h1 className="font-heading text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-white leading-[1.08]">
              Effortless urban parking, planned before you arrive.
            </h1>

            <p className="max-w-2xl text-base sm:text-lg text-slate-200/95 leading-relaxed">
              Compare well-maintained garages, indoor EV charging lounges, and private property
              bays across key city districts—with transparent sample pricing, clearance specs,
              and synchronized map discovery.
            </p>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-2 text-xs sm:text-sm font-medium text-slate-200">
              <span className="inline-flex items-center gap-2">
                <Compass className="h-4 w-4 text-brand-teal" />
                Interactive District Map
              </span>
              <span className="inline-flex items-center gap-2">
                <Zap className="h-4 w-4 text-brand-amber" />
                EV &amp; Clearance Filtering
              </span>
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand-teal" />
                Interactive Phase 1 Preview (Sample Data)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Overlapping Search Bar Container */}
      <div className="container relative z-20 -mt-16 sm:-mt-20">
        <ParkingSearchBar />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-slate-500">
          <span>
            Explore sample listings across Downtown Core, Airport Express, Midtown EV Corridor,
            Waterfront, and Civic Arena.
          </span>
          <a
            href="#find-parking"
            className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-teal transition-colors"
          >
            Jump to interactive map &amp; listings
            <ArrowDownRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </section>
  )
}
