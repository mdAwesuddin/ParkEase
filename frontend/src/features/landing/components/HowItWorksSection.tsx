import { motion } from 'framer-motion'
import { CalendarCheck2, Compass, Search } from 'lucide-react'
import { Reveal, StaggerContainer, StaggerItem } from '@/components/shared/MotionPrimitives'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { HOW_IT_WORKS_STEPS } from '@/data/mockContent'

const STEP_ICONS = [Search, Compass, CalendarCheck2] as const

export function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="py-20 lg:py-24 bg-white border-y border-slate-200/70 scroll-mt-20"
    >
      <div className="container space-y-12">
        <Reveal className="max-w-2xl space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
            How Parqorbit Works
          </p>
          <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy">
            Three straightforward steps from search to arrival
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Built around the clarity of a modern travel booking experience—giving you clear
            rates, structure details, and spatial context before you drive.
          </p>
        </Reveal>

        <div className="relative">
          {/* Animated Desktop Connector Line */}
          <motion.div
            initial={{ scaleX: 0 }}
            whileInView={{ scaleX: 1 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.9, delay: 0.2, ease: EASE_OUT_EXPO }}
            aria-hidden="true"
            className="hidden md:block absolute left-14 right-14 top-12 h-[2px] origin-left bg-gradient-to-r from-brand-teal/20 via-brand-teal/60 to-brand-teal/20"
          />

          <StaggerContainer
            staggerDelay={0.12}
            className="relative grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8"
          >
            {HOW_IT_WORKS_STEPS.map((item, idx) => {
              const Icon = STEP_ICONS[idx]
              return (
                <StaggerItem key={item.step} className="h-full">
                  <motion.div
                    whileHover={{ y: -6 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                    className="group relative flex h-full flex-col justify-between rounded-3xl border border-slate-200/85 bg-surface-soft p-7 transition-colors duration-300 hover:border-brand-teal/35 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="space-y-5">
                      <div className="flex items-center justify-between">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-navy text-white shadow-sm transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3">
                          <Icon className="h-5 w-5 text-teal-300" />
                        </div>
                        <span className="font-heading text-3xl font-extrabold text-slate-200 transition-colors duration-300 group-hover:text-brand-teal/35 tabular-nums">
                          {item.step}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        <h3 className="font-heading text-xl font-bold text-brand-navy">
                          {item.title}
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <p className="mt-6 pt-4 border-t border-slate-200/70 text-xs font-medium text-slate-500">
                      {item.detail}
                    </p>
                  </motion.div>
                </StaggerItem>
              )
            })}
          </StaggerContainer>
        </div>
      </div>
    </section>
  )
}
