import { Link } from 'react-router-dom'
import { ArrowRight, Car, MapPin, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { Reveal } from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSearchPublicParkingQuery } from '@/features/parking/parkingApi'
import { formatCurrency } from '@/lib/utils'

function formatCategoryLabel(category: string): string {
  return category
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

export function ListingsExplorer() {
  const { data, isLoading, isError, refetch } = useSearchPublicParkingQuery({
    limit: 6,
    page: 1,
  })

  const listings = data?.listings ?? []

  return (
    <section id="find-parking" className="py-12 lg:py-16 scroll-mt-20">
      <div className="container space-y-6">
        <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              Verified Marketplace Inventory
            </p>
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Live approved parking spaces
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Every listing shown below comes directly from administrator-approved Parqorbit
              operators with real pricing and live booking availability.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" size="sm" asChild>
              <Link to="/parking-assistant">
                <Sparkles className="h-4 w-4 text-brand-teal" />
                AI Parking Assistant
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/search">
                Full Map &amp; Filters
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </Reveal>

        {isLoading ? (
          <div
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            aria-busy="true"
            aria-label="Loading approved parking spaces"
          >
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <Skeleton className="h-44 w-full rounded-xl" />
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <div className="flex justify-between pt-2">
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-9 w-28" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-4">
            <h3 className="font-heading text-lg font-bold text-brand-navy">
              Unable to load parking spaces right now
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Please check your connection and try again, or open the search page directly.
            </p>
            <div className="flex justify-center gap-3">
              <Button variant="outline" onClick={() => void refetch()}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
              <Button asChild>
                <Link to="/search">Open Search</Link>
              </Button>
            </div>
          </div>
        ) : listings.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-brand-teal">
              <Car className="h-7 w-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="font-heading text-lg font-bold text-brand-navy">
                No approved parking spaces are published yet
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Parqorbit displays only verified, administrator-approved listings. Check back
                soon or sign in as a parking owner to list your first facility.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild>
                <Link to="/search">Open Parking Search</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/owner/login">List Your Parking Space</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {listings.map((listing) => {
              const primaryImage = listing.primaryImageUrl
              const hourlyRate =
                listing.startingHourlyRate !== null && listing.startingHourlyRate !== undefined
                  ? Number(listing.startingHourlyRate)
                  : null

              return (
                <article
                  key={listing.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-brand-teal/40 hover:shadow-card-hover"
                >
                  <div className="relative h-48 w-full overflow-hidden bg-slate-100">
                    {primaryImage ? (
                      <img
                        src={primaryImage}
                        alt={listing.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-100 text-slate-400">
                        <Car className="h-8 w-8" />
                        <span className="text-xs font-medium">Approved Parking Space</span>
                      </div>
                    )}
                    <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                      <Badge variant="default" className="bg-brand-navy/85 text-white backdrop-blur-sm">
                        {formatCategoryLabel(listing.category)}
                      </Badge>
                      {listing.sponsorship?.isSponsored && (
                        <Badge variant="amber" className="shadow-sm">
                          {listing.sponsorship.badgeLabel || 'Sponsored'}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div className="space-y-2">
                      <h3 className="font-heading text-lg font-bold text-brand-navy line-clamp-1">
                        {listing.title}
                      </h3>
                      <p className="flex items-center gap-1.5 text-xs text-slate-600 line-clamp-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-teal" />
                        <span>
                          {[listing.addressLine1, listing.city, listing.state]
                            .filter(Boolean)
                            .join(', ')}
                        </span>
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {listing.amenities.slice(0, 3).map((amenity) => (
                          <span
                            key={amenity.id ?? amenity.code}
                            className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {amenity.name}
                          </span>
                        ))}
                        {listing.operator?.verifiedOwner && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-teal">
                            <ShieldCheck className="h-3 w-3" />
                            Verified Owner
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t border-slate-100 pt-3.5">
                      <div>
                        <p className="text-lg font-extrabold text-brand-navy tabular-nums">
                          {hourlyRate !== null && !Number.isNaN(hourlyRate)
                            ? `${formatCurrency(hourlyRate)}/hr`
                            : 'View rates'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {listing.totalCapacity} total {listing.totalCapacity === 1 ? 'bay' : 'bays'}
                        </p>
                      </div>
                      <Button size="sm" asChild>
                        <Link to={`/parking/${listing.id}`}>
                          View &amp; Book
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
