import { motion } from 'framer-motion'
import { Info, Quote } from 'lucide-react'
import { Reveal } from '@/components/shared/MotionPrimitives'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ILLUSTRATIVE_SCENARIOS } from '@/data/mockContent'
import type { IllustrativeScenario } from '@/types/parking'

function ScenarioGrid({ items }: { items: IllustrativeScenario[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {items.map((item, idx) => (
        <motion.article
          key={item.id}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ duration: 0.4, delay: idx * 0.07, ease: EASE_OUT_EXPO }}
          className="group flex flex-col justify-between rounded-3xl border border-slate-200/85 bg-white p-6 shadow-card transition-shadow duration-300 hover:border-brand-teal/35 hover:shadow-card-hover space-y-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-teal-soft text-brand-teal transition-transform duration-300 group-hover:scale-110">
                <Quote className="h-4 w-4" />
              </div>
              <Badge variant="neutral">{item.contextLabel}</Badge>
            </div>
            <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed">
              {item.scenarioQuote}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-1">
            <h3 className="font-heading text-sm font-bold text-brand-navy">
              {item.personaTitle}
            </h3>
            <p className="text-xs font-medium text-brand-teal">Focus: {item.keyNeed}</p>
          </div>
        </motion.article>
      ))}
    </div>
  )
}

export function TestimonialsSection() {
  const driverScenarios = ILLUSTRATIVE_SCENARIOS.filter((s) => s.role === 'driver')
  const ownerScenarios = ILLUSTRATIVE_SCENARIOS.filter((s) => s.role === 'owner')

  return (
    <section className="py-20 lg:py-24">
      <div className="container space-y-10">
        <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
                Community Perspectives
              </p>
              <Badge variant="amber">Illustrative Scenarios</Badge>
            </div>
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy">
              Designed around real-world urban parking needs
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Explore sample perspectives illustrating how Parqorbit aims to serve everyday
              drivers and space owners once live booking launches.
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 max-w-md shadow-sm">
            <Info className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
            <span>
              <strong>Transparency Note:</strong> The cards below are illustrative design
              scenarios—not reviews or testimonials from verified customers.
            </span>
          </div>
        </Reveal>

        <Tabs defaultValue="drivers" className="w-full">
          <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
            <TabsTrigger value="drivers" className="px-3 text-xs sm:px-4 sm:text-sm">
              Driver Perspectives
            </TabsTrigger>
            <TabsTrigger value="owners" className="px-3 text-xs sm:px-4 sm:text-sm">
              Owner Perspectives
            </TabsTrigger>
          </TabsList>
          <TabsContent value="drivers">
            <ScenarioGrid items={driverScenarios} />
          </TabsContent>
          <TabsContent value="owners">
            <ScenarioGrid items={ownerScenarios} />
          </TabsContent>
        </Tabs>
      </div>
    </section>
  )
}
