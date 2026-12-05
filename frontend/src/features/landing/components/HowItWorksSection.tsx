import { CalendarCheck2, Compass, Search } from 'lucide-react'
import { HOW_IT_WORKS_STEPS } from '@/data/mockContent'

const STEP_ICONS = [Search, Compass, CalendarCheck2] as const

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="py-20 lg:py-24 bg-white border-y border-slate-200/70 scroll-mt-20"
    >
      <div className="container space-y-12">
        <div className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
            How ParkEase Works
          </p>
          <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy">
            Three straightforward steps from search to arrival
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Built around the clarity of a modern travel booking experience—giving you clear
            rates, structure details, and spatial context before you drive.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {HOW_IT_WORKS_STEPS.map((item, idx) => {
            const Icon = STEP_ICONS[idx]
            return (
              <div
                key={item.step}
                className="relative flex flex-col justify-between rounded-3xl border border-slate-200/85 bg-surface-soft p-7 transition-all duration-200 hover:-translate-y-1 hover:bg-white hover:shadow-card-hover"
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-navy text-white shadow-sm">
                      <Icon className="h-5 w-5 text-teal-300" />
                    </div>
                    <span className="font-heading text-3xl font-extrabold text-slate-200 tabular-nums">
                      {item.step}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="font-heading text-xl font-bold text-brand-navy">
                      {item.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                  </div>
                </div>

                <p className="mt-6 pt-4 border-t border-slate-200/70 text-xs font-medium text-slate-500">
                  {item.detail}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
