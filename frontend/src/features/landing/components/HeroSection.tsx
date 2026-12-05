import { useRef } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { ArrowDownRight, Compass, ShieldCheck, Zap } from 'lucide-react'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { ParkingSearchBar } from './ParkingSearchBar'

export function HeroSection() {
  const heroRef = useRef<HTMLDivElement | null>(null)
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  })
  const imageY = useTransform(scrollYProgress, [0, 1], ['0%', '14%'])

  return (
    <section id="home" className="relative">
      {/* Architectural Hero Canvas with Subtle Scroll Parallax */}
      <div ref={heroRef} className="relative overflow-hidden bg-brand-navy">
        <motion.div style={{ y: imageY }} className="absolute inset-0">
          <img
            src="/images/hero-pavilion.jpg"
            alt="Contemporary urban parking pavilion at dusk"
            className="h-full w-full object-cover object-center opacity-50 animate-hero-drift"
          />
        </motion.div>
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(15, 23, 42, 0.92) 0%, rgba(15, 23, 42, 0.78) 52%, rgba(15, 23, 42, 0.45) 100%)',
          }}
        />

        <div className="container relative z-10 pt-14 pb-28 sm:pt-20 sm:pb-36 lg:pt-24 lg:pb-40">
          <div className="max-w-3xl space-y-6">
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
              className="text-xs font-semibold uppercase tracking-[0.2em] text-teal-300"
            >
              Parqorbit Urban Parking Marketplace
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: EASE_OUT_EXPO }}
              className="font-heading text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-white leading-[1.08]"
            >
              Effortless urban parking, planned before you arrive.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.16, ease: EASE_OUT_EXPO }}
              className="max-w-2xl text-base sm:text-lg text-slate-200/95 leading-relaxed"
            >
              Compare well-maintained garages, indoor EV charging lounges, and private property
              bays across key city districts—with transparent sample pricing, clearance specs,
              and synchronized map discovery.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.24, ease: EASE_OUT_EXPO }}
              className="flex flex-wrap items-center gap-x-6 gap-y-2.5 pt-2 text-xs sm:text-sm font-medium text-slate-200"
            >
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
            </motion.div>
          </div>
        </div>
      </div>

      {/* Elevated Search Bar Entrance */}
      <motion.div
        initial={{ opacity: 0, y: 26 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.28, ease: EASE_OUT_EXPO }}
        className="container relative z-20 -mt-16 sm:-mt-20"
      >
        <ParkingSearchBar />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-slate-500">
          <span>
            Explore sample listings across Downtown Core, Airport Express, Midtown EV Corridor,
            Waterfront, and Civic Arena.
          </span>
          <a
            href="#find-parking"
            className="group inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-teal transition-colors"
          >
            Jump to interactive map &amp; listings
            <ArrowDownRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:translate-y-0.5" />
          </a>
        </div>
      </motion.div>
    </section>
  )
}
