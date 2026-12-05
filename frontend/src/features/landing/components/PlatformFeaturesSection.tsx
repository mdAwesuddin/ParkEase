import {
  Building,
  Clock,
  Layers,
  MapPinned,
  ShieldCheck,
  Zap,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PLATFORM_FEATURES } from '@/data/mockContent'

const FEATURE_ICONS = [MapPinned, Clock, Zap, Building, Layers, ShieldCheck] as const

export function PlatformFeaturesSection() {
  return (
    <section id="about-us" className="py-20 lg:py-24 bg-white border-b border-slate-200/70 scroll-mt-20">
      <div id="platform-features" className="container space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-7 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              About ParkEase &amp; Platform Features
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy leading-tight">
              A modular parking marketplace engineered for clarity
            </h2>
          </div>
          <div className="lg:col-span-5">
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              ParkEase is being developed module by module—starting with this interactive
              public discovery experience and expanding into geospatial search, owner space
              management, and booking workflows.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {PLATFORM_FEATURES.map((feature, idx) => {
            const Icon = FEATURE_ICONS[idx]
            return (
              <div
                key={feature.title}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/85 bg-surface-soft p-6 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-card-hover space-y-4"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white border border-slate-200/90 text-brand-navy shadow-sm">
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
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
