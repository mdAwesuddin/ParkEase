import { Link, useParams } from 'react-router-dom'
import { ArrowRight, MapPin, ShieldCheck, Sparkles } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SeoHead } from '@/features/growth/components/SeoHead'
import {
  useGetSeoCityPageQuery,
  useRecordFeaturedListingClickMutation,
} from '@/features/growth/growthApi'
import { formatInrPaise } from '@/features/growth/growthTypes'
import { formatPrice } from '@/features/parking/parkingTypes'

export function CityParkingPage() {
  const { citySlug = '' } = useParams<{ citySlug: string }>()
  const { data, isLoading, isError } = useGetSeoCityPageQuery(citySlug, {
    skip: !citySlug,
  })
  const [recordClick] = useRecordFeaturedListingClickMutation()

  const jsonLd = data
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `Parking in ${data.city}, ${data.state}`,
        numberOfItems: data.approvedListingsCount,
        itemListElement: data.listings.slice(0, 12).map((l, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'ParkingFacility',
            name: l.title,
            address: {
              '@type': 'PostalAddress',
              streetAddress: l.addressLine1,
              addressLocality: l.city,
              addressRegion: l.state,
              postalCode: l.postalCode,
              addressCountry: l.country,
            },
          },
        })),
      }
    : undefined

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      {data && (
        <SeoHead
          title={`Parking in ${data.city}, ${data.state} — Verified Spaces`}
          description={`Browse ${data.approvedListingsCount} approved parking facilities in ${data.city}, ${data.state} with live availability and transparent rates on Parqorbit.`}
          canonicalPath={data.canonicalPath}
          jsonLd={jsonLd}
        />
      )}
      <Navbar />

      <main className="flex-1 container py-8 space-y-6">
        {isLoading ? (
          <p className="text-sm text-slate-500 py-16 text-center">
            Loading verified parking facilities…
          </p>
        ) : isError || !data ? (
          <Card className="border-slate-200 max-w-xl mx-auto">
            <CardContent className="p-8 text-center space-y-3">
              <h1 className="font-heading text-2xl font-extrabold text-brand-navy">
                No Approved Listings for This Location Yet
              </h1>
              <p className="text-sm text-slate-600">
                Parqorbit only publishes city landing pages where verified, approved parking
                facilities are currently active.
              </p>
              <Button asChild variant="navy">
                <Link to="/search">Search All Available Parking</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="rounded-3xl bg-brand-navy text-white p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="space-y-2">
                <Badge variant="teal" className="text-xs">
                  <MapPin className="h-3.5 w-3.5 mr-1" />
                  {data.city}, {data.state}
                </Badge>
                <h1 className="font-heading text-3xl sm:text-4xl font-extrabold">
                  Parking in {data.city}
                </h1>
                <p className="text-sm text-slate-300 max-w-2xl">
                  {data.approvedListingsCount} approved parking space
                  {data.approvedListingsCount === 1 ? '' : 's'} with live availability
                  {data.minHourlyRatePaise !== null
                    ? ` starting from ${formatInrPaise(data.minHourlyRatePaise)}/hr`
                    : ''}
                  .
                </p>
              </div>
              <Button asChild variant="default" size="lg">
                <Link to={`/search?destination=${encodeURIComponent(data.city)}`}>
                  Open Interactive Map
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {data.listings.map((listing) => (
                <Card key={listing.id} className="border-slate-200 overflow-hidden bg-white">
                  {listing.primaryImageUrl && (
                    <img
                      src={listing.primaryImageUrl}
                      alt={`${listing.title} parking in ${listing.city}`}
                      loading="lazy"
                      className="h-44 w-full object-cover"
                    />
                  )}
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap gap-1.5 mb-1">
                          {listing.sponsorship?.isSponsored && (
                            <Badge variant="teal" className="text-[10px]">
                              <Sparkles className="h-3 w-3 mr-1" />
                              {listing.sponsorship.badgeLabel || 'Sponsored'}
                            </Badge>
                          )}
                          {listing.operator.verifiedOwner && (
                            <Badge variant="neutral" className="text-[10px]">
                              <ShieldCheck className="h-3 w-3 mr-1 text-brand-teal" />
                              Verified Operator
                            </Badge>
                          )}
                        </div>
                        <h2 className="font-heading text-base font-bold text-brand-navy">
                          {listing.title}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {listing.addressLine1}, {listing.city}
                        </p>
                      </div>
                      <p className="font-heading text-base font-extrabold text-brand-navy shrink-0 tabular-nums">
                        {formatPrice(listing.startingHourlyRate, listing.currency)}
                        <span className="text-[11px] font-normal text-slate-500">/hr</span>
                      </p>
                    </div>

                    <Button
                      asChild
                      variant="navy"
                      size="sm"
                      className="w-full"
                      onClick={() => {
                        if (listing.sponsorship?.featuredListingId) {
                          void recordClick(listing.sponsorship.featuredListingId)
                        }
                      }}
                    >
                      <Link to={`/parking/${listing.id}`}>View Availability &amp; Book</Link>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </main>

      <Footer />
    </div>
  )
}
