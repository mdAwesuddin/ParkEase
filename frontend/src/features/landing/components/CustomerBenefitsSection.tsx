import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import {
  Reveal,
  StaggerContainer,
  StaggerItem,
} from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CUSTOMER_BENEFITS } from '@/data/mockContent'

export function CustomerBenefitsSection() {
  return (
    <section className="py-20 lg:py-24">
      <div className="container">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Editorial Architectural Image */}
          <Reveal x={-24} y={0} className="lg:col-span-5">
            <div className="group relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card-hover">
              <img
                src="/images/ev-hub.jpg"
                alt="Modern indoor electric vehicle parking and charging lounge"
                className="h-[360px] sm:h-[440px] w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
              />
              <motion.div
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.4 }}
                transition={{ duration: 0.55, delay: 0.2 }}
                className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/25 bg-brand-navy/90 p-4 text-white backdrop-blur-md"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                  Designed for Everyday &amp; Travel Parking
                </p>
                <p className="mt-1 text-sm text-slate-100 leading-snug">
                  Clear vehicle height clearances, EV charger tags, and upfront sample rate
                  comparisons in one calm interface.
                </p>
              </motion.div>
            </div>
          </Reveal>

          {/* Benefits Content */}
          <div className="lg:col-span-7 space-y-8">
            <Reveal className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
                Benefits for Parking Customers
              </p>
              <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy leading-tight">
                Less guesswork when parking in busy urban districts
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                Whether commuting downtown, catching a flight, or charging an electric vehicle
                between appointments, Parqorbit structures the details that actually matter.
              </p>
            </Reveal>

            <StaggerContainer staggerDelay={0.08} className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {CUSTOMER_BENEFITS.map((benefit) => (
                <StaggerItem key={benefit.title} className="h-full">
                  <motion.div
                    whileHover={{ y: -5 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                    className="group h-full rounded-2xl border border-slate-200/85 bg-white p-5 shadow-card transition-shadow duration-300 hover:border-brand-teal/35 hover:shadow-card-hover space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="teal">{benefit.tag}</Badge>
                      <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0 transition-transform duration-300 group-hover:scale-110" />
                    </div>
                    <h3 className="font-heading text-base font-bold text-brand-navy">
                      {benefit.title}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      {benefit.description}
                    </p>
                  </motion.div>
                </StaggerItem>
              ))}
            </StaggerContainer>

            <Reveal delay={0.12} className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg" className="group">
                <a href="#find-parking">
                  Explore Sample Spaces
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </a>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link to="/user/login">User Login</Link>
              </Button>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  )
}
