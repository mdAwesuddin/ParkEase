import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Building2, MapPin } from 'lucide-react'
import { Reveal, StaggerContainer, StaggerItem } from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSearchPublicParkingQuery } from '@/features/parking/parkingApi'
import { formatCurrency } from '@/lib/utils'

interface CitySummary {
  city: string
  state: string
  count: number
  minHourlyRupees: number | null
}

export function FeaturedLocations() {
  const { data, isLoading } = useSearchPublicParkingQuery({ limit: 50, page: 1 })

  const activeCities = useMemo<CitySummary[]>(() => {
    const listings = data?.listings ?? []
    const byCity = new Map<string, CitySummary>()

    for (const listing of listings) {
      const city = listing.city?.trim()
      if (!city) continue
      const key = city.toLowerCase()
      const existing = byCity.get(key)
      const rate = listing.startingHourlyRate
      const numericRate = rate !== null && rate !== undefined ? Number(rate) : null

      if (!existing) {
        byCity.set(key, {
          city,
          state: listing.state?.trim() || '',
          count: 1,
          minHourlyRupees: numericRate !== null && !Number.isNaN(numericRate) ? numericRate : null,
        })
      } else {
        existing.count += 1
        if (
          numericRate !== null &&
          !Number.isNaN(numericRate) &&
          (existing.minHourlyRupees === null || numericRate < existing.minHourlyRupees)
        ) {
          existing.minHourlyRupees = numericRate
        }
      }
    }

    return Array.from(byCity.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
  }, [data])

  return (
    <section id="featured-locations" className="py-16 lg:py-20">
      <div className="container space-y-8">
        <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              Active Cities on Parqorbit
            </p>
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Explore cities with verified parking listings
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Browse locations with active administrator-approved parking spaces and real-time
              availability.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/search">
              Browse All Spaces
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </Reveal>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ))}
          </div>
        ) : activeCities.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 sm:p-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-teal">
                <Building2 className="h-4 w-4" />
                Growing Marketplace Coverage
              </div>
              <h3 className="font-heading text-lg font-bold text-brand-navy">
                New parking locations are onboarded as verified spaces are approved
              </h3>
              <p className="text-sm text-slate-600">
                Search by destination to check nearby coverage, or register as a parking owner to
                publish your space on Parqorbit.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Button asChild>
                <Link to="/search">Search Parking</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/owner/login">List Your Space</Link>
              </Button>
            </div>
          </div>
        ) : (
          <StaggerContainer
            staggerDelay={0.07}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {activeCities.map((loc) => (
              <StaggerItem key={loc.city} className="h-full">
                <motion.div
                  whileHover={{ y: -4 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="h-full"
                >
                  <Link
                    to={`/search?destination=${encodeURIComponent(loc.city)}`}
                    className="group flex h-full flex-col justify-between gap-4 rounded-2xl border border-slate-200/85 bg-white p-5 shadow-card transition-all duration-300 hover:border-brand-teal/40 hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 text-brand-teal">
                          <MapPin className="h-4 w-4 shrink-0" />
                          <span className="font-heading text-lg font-bold text-brand-navy">
                            {loc.city}
                          </span>
                        </div>
                        {loc.state && (
                          <p className="mt-0.5 text-xs text-slate-500">{loc.state}</p>
                        )}
                      </div>
                      <Badge variant="teal">
                        {loc.count} {loc.count === 1 ? 'space' : 'spaces'}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                      <span className="font-semibold text-slate-700">
                        {loc.minHourlyRupees !== null
                          ? `From ${formatCurrency(loc.minHourlyRupees)}/hr`
                          : 'View live rates'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-brand-teal group-hover:translate-x-0.5 transition-transform">
                        Explore
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </Link>
                </motion.div>
              </StaggerItem>
            ))}
          </StaggerContainer>
        )}
      </div>
    </section>
  )
}
