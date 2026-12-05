import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CUSTOMER_BENEFITS } from '@/data/mockContent'

export function CustomerBenefitsSection() {
  return (
    <section className="py-20 lg:py-24">
      <div className="container">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* Editorial Architectural Image */}
          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-card-hover">
              <img
                src="/images/ev-hub.jpg"
                alt="Modern indoor electric vehicle parking and charging lounge"
                className="h-[360px] sm:h-[440px] w-full object-cover"
              />
              <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/25 bg-brand-navy/88 p-4 text-white backdrop-blur-md">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                  Designed for Everyday &amp; Travel Parking
                </p>
                <p className="mt-1 text-sm text-slate-100 leading-snug">
                  Clear vehicle height clearances, EV charger tags, and upfront sample rate
                  comparisons in one calm interface.
                </p>
              </div>
            </div>
          </div>

          {/* Benefits Content */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
                Benefits for Parking Customers
              </p>
              <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy leading-tight">
                Less guesswork when parking in busy urban districts
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
                Whether commuting downtown, catching a flight, or charging an electric vehicle
                between appointments, ParkEase structures the details that actually matter.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {CUSTOMER_BENEFITS.map((benefit) => (
                <div
                  key={benefit.title}
                  className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="teal">{benefit.tag}</Badge>
                    <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                  </div>
                  <h3 className="font-heading text-base font-bold text-brand-navy">
                    {benefit.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{benefit.description}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg">
                <a href="#find-parking">
                  Explore Sample Spaces
                  <ArrowRight className="h-4 w-4" />
                </a>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link to="/user/login">User Login</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
