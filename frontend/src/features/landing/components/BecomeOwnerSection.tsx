import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, CalendarDays, Info, Sliders } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { formatCurrency } from '@/lib/utils'

export function BecomeOwnerSection() {
  const [spaceCount, setSpaceCount] = useState(4)
  const [dailyRate, setDailyRate] = useState(18)
  const [activeDays, setActiveDays] = useState(16)

  const illustrativeMonthlyTotal = spaceCount * dailyRate * activeDays

  return (
    <section
      id="for-owners"
      className="py-20 lg:py-24 bg-brand-navy text-white scroll-mt-20"
    >
      <div className="container">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Narrative */}
          <div className="lg:col-span-6 space-y-6">
            <Badge variant="dark" className="text-teal-300 border-teal-400/25 bg-teal-400/10">
              For Parking Space Owners
            </Badge>

            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-white leading-tight">
              Turn underutilized parking inventory into structured neighborhood capacity
            </h2>

            <p className="text-base text-slate-300 leading-relaxed">
              Commercial garages, mixed-use residential courtyards, and weekday office decks
              often sit empty during off-peak hours. ParkEase is designed to give property
              owners clear scheduling, vehicle-size rules, and a dedicated owner workspace.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-1.5">
                <Building2 className="h-5 w-5 text-brand-teal" />
                <h3 className="font-heading text-sm font-bold text-white">
                  Flexible Facility Profiles
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Specify height clearance, covered status, EV chargers, and entry methods up
                  front.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-1.5">
                <CalendarDays className="h-5 w-5 text-brand-amber" />
                <h3 className="font-heading text-sm font-bold text-white">
                  Schedule Control
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Plan availability for weekday evenings, weekends, or full-day commuter
                  windows.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button size="lg" asChild>
                <Link to="/owner/login">
                  Owner Login
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                asChild
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <a href="#faq">Owner FAQ</a>
              </Button>
            </div>
          </div>

          {/* Right Interactive Illustrative Calculator */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-white/12 bg-slate-900/90 p-6 sm:p-8 shadow-search space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-teal/20 text-teal-300">
                    <Sliders className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="font-heading text-base font-bold text-white">
                      Illustrative Revenue Estimator
                    </h3>
                    <p className="text-xs text-slate-400">
                      Simple scenario calculator for planning
                    </p>
                  </div>
                </div>
                <Badge variant="amber" className="bg-amber-500/15 text-amber-300 border-amber-400/25">
                  Not Guaranteed
                </Badge>
              </div>

              <div className="space-y-5">
                {/* Spaces Slider */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300 font-medium">Available Spaces Listed</span>
                    <span className="font-heading font-bold text-white tabular-nums">
                      {spaceCount} {spaceCount === 1 ? 'space' : 'spaces'}
                    </span>
                  </div>
                  <Slider
                    value={[spaceCount]}
                    min={1}
                    max={25}
                    step={1}
                    onValueChange={([v]) => setSpaceCount(v)}
                    aria-label="Number of parking spaces"
                  />
                </div>

                {/* Daily Rate Slider */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300 font-medium">Sample Daily Rate per Space</span>
                    <span className="font-heading font-bold text-white tabular-nums">
                      {formatCurrency(dailyRate)} / day
                    </span>
                  </div>
                  <Slider
                    value={[dailyRate]}
                    min={6}
                    max={45}
                    step={1}
                    onValueChange={([v]) => setDailyRate(v)}
                    aria-label="Sample daily rate per space"
                  />
                </div>

                {/* Active Days Slider */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300 font-medium">Hypothetical Active Days / Month</span>
                    <span className="font-heading font-bold text-white tabular-nums">
                      {activeDays} days
                    </span>
                  </div>
                  <Slider
                    value={[activeDays]}
                    min={4}
                    max={30}
                    step={1}
                    onValueChange={([v]) => setActiveDays(v)}
                    aria-label="Hypothetical active days per month"
                  />
                </div>
              </div>

              {/* Transparent Arithmetic Output */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Illustrative Gross Monthly Scenario
                </p>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-heading text-3xl sm:text-4xl font-extrabold text-teal-300 tabular-nums">
                    {formatCurrency(illustrativeMonthlyTotal)}
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums">
                    {spaceCount} &times; {formatCurrency(dailyRate)} &times; {activeDays} days
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 text-xs text-slate-400 leading-relaxed">
                <Info className="h-4 w-4 shrink-0 text-brand-amber mt-0.5" />
                <span>
                  This calculator performs basic arithmetic on your selected inputs for
                  illustrative planning only. It does not account for occupancy variability,
                  taxes, platform fees, or local permits and does not represent guaranteed
                  owner earnings.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
