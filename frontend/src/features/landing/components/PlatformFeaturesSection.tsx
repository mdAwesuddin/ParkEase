import { motion } from 'framer-motion'
import {
  Building,
  Clock,
  Layers,
  MapPinned,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import {
  Reveal,
  StaggerContainer,
  StaggerItem,
} from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { PLATFORM_FEATURES } from '@/data/mockContent'

const FEATURE_ICONS = [MapPinned, Clock, Zap, Building, Layers, ShieldCheck] as const

export function PlatformFeaturesSection() {
  return (
    <section
      id="about-us"
      className="py-20 lg:py-24 bg-white border-b border-slate-200/70 scroll-mt-20"
    >
      <div id="platform-features" className="container space-y-12">
        <Reveal className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              About Parqorbit &amp; Platform Features
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy leading-tight">
              A modular parking marketplace engineered for clarity
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Parqorbit is being developed module by module—starting with this interactive
              public discovery experience and expanding into geospatial search, owner space
              management, and booking workflows.
            </p>
          </div>
        </Reveal>

        <StaggerContainer
          staggerDelay={0.07}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {PLATFORM_FEATURES.map((feature, idx) => {
            const Icon = FEATURE_ICONS[idx]
            return (
              <StaggerItem key={feature.title} className="h-full">
                <motion.div
                  whileHover={{ y: -6 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="group relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/85 bg-surface-soft p-6 transition-colors duration-300 hover:border-brand-teal/35 hover:bg-white hover:shadow-card-hover space-y-4"
                >
                  {/* Subtle top accent reveal on hover */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-[3px] origin-left scale-x-0 bg-brand-teal transition-transform duration-300 ease-out group-hover:scale-x-100"
                  />
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200/90 text-brand-navy shadow-sm transition-transform duration-300 group-hover:scale-110 group-hover:border-brand-teal/40">
                        <Icon className="h-5 w-5 text-brand-teal" />
                      </div>
                      <Badge variant="outline">{feature.category}</Badge>
                    </div>
                    <div className="space-y-2">
                      <h3 className="font-heading text-lg font-bold text-brand-navy">
                        {feature.title}
                      </h3>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </motion.div>
              </StaggerItem>
            )
          })}
        </StaggerContainer>
      </div>
    </section>
  )
}
