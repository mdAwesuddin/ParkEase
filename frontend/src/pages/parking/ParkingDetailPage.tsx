import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  ImageIcon,
  Info,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { LeafletDiscoveryMap } from '@/features/parking/components/LeafletDiscoveryMap'
import { useGetPublicParkingDetailQuery } from '@/features/parking/parkingApi'
import {
  DAYS_OF_WEEK,
  formatCategoryLabel,
  formatDistanceMeters,
  formatPrice,
  formatVehicleTypeLabel,
} from '@/features/parking/parkingTypes'

export function ParkingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const latParam = searchParams.get('lat')
  const lngParam = searchParams.get('lng')
  const lat = latParam && Number.isFinite(Number(latParam)) ? Number(latParam) : undefined
  const lng = lngParam && Number.isFinite(Number(lngParam)) ? Number(lngParam) : undefined

  const { data, isLoading, isError } = useGetPublicParkingDetailQuery(
    { id: id ?? '', lat, lng },
    { skip: !id },
  )

  const [selectedImageIdx, setSelectedImageIdx] = useState(0)

  const listing = data?.listing
  const activeImage = listing?.images[selectedImageIdx] ?? listing?.images[0] ?? null
  const distanceLabel = formatDistanceMeters(listing?.distanceMeters)

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />

      <main className="flex-1 container py-8 lg:py-10 max-w-6xl space-y-6">
        <Link
          to="/search"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Parking Search
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-24 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading parking details…
          </div>
        ) : isError || !listing ? (
          <Card>
            <CardContent className="p-10 text-center space-y-3">
              <h1 className="font-heading text-xl font-bold text-brand-navy">
                Parking Space Not Available
              </h1>
              <p className="text-sm text-slate-600">
                This parking listing does not exist or is not currently published for public
                discovery.
              </p>
              <Button asChild>
                <Link to="/search">Explore Approved Parking</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Detail Content */}
            <div className="lg:col-span-8 space-y-6">
              {/* Header */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="default">{formatCategoryLabel(listing.category)}</Badge>
                  {distanceLabel && <Badge variant="teal">{distanceLabel}</Badge>}
                  {listing.operator.verifiedOwner && (
                    <Badge variant="neutral">
                      <ShieldCheck className="h-3 w-3 mr-1 text-brand-teal" />
                      Verified Operator
                    </Badge>
                  )}
                </div>
                <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
                  {listing.title}
                </h1>
                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-brand-teal shrink-0" />
                  {listing.addressLine1}
                  {listing.addressLine2 ? `, ${listing.addressLine2}` : ''}, {listing.city},{' '}
                  {listing.state} {listing.postalCode}, {listing.country}
                </p>
                {listing.landmark && (
                  <p className="text-xs text-slate-500">Landmark: {listing.landmark}</p>
                )}
              </div>

              {/* Image Gallery */}
              <Card className="overflow-hidden">
                <div className="h-[280px] sm:h-[380px] bg-slate-100 flex items-center justify-center">
                  {activeImage ? (
                    <img
                      src={activeImage.publicUrl}
                      alt={activeImage.altText ?? listing.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-slate-400">
                      <ImageIcon className="h-10 w-10" />
                      <span className="text-xs font-medium">No facility photos</span>
                    </div>
                  )}
                </div>
                {listing.images.length > 1 && (
                  <div className="p-3 bg-white border-t border-slate-100 flex gap-2 overflow-x-auto">
                    {listing.images.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setSelectedImageIdx(idx)}
                        className={`h-16 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition-all ${
                          idx === selectedImageIdx
                            ? 'border-brand-teal shadow-sm'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={img.publicUrl}
                          alt={img.altText ?? `Photo ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </Card>

              {/* Description & Rules */}
              <Card>
                <CardHeader>
                  <CardTitle>About This Parking Facility</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {listing.description}
                  </p>
                  {listing.rules && (
                    <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-1">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                        Parking Rules &amp; Driver Instructions
                      </p>
                      <p className="text-sm text-slate-600 whitespace-pre-line">{listing.rules}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Vehicle Types & Configured Capacities */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Car className="h-5 w-5 text-brand-teal" />
                    Supported Vehicle Types &amp; Capacity
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-surface-soft px-3.5 py-2.5 text-xs text-slate-600">
                    <Info className="h-4 w-4 text-brand-teal shrink-0 mt-0.5" />
                    <span>
                      Capacities below reflect <strong>owner-configured total bays</strong> and do
                      not represent live real-time occupancy or reserved slots.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {listing.capacities.map((cap) => (
                      <div
                        key={cap.vehicleType}
                        className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-bold text-brand-navy">
                            {formatVehicleTypeLabel(cap.vehicleType)}
                          </p>
                          {cap.maxHeightCm && (
                            <p className="text-xs text-slate-500">
                              Max clearance: {cap.maxHeightCm} cm
                            </p>
                          )}
                          {cap.notes && <p className="text-xs text-slate-500">{cap.notes}</p>}
                        </div>
                        <Badge variant="teal">{cap.totalCapacity} bays</Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Pricing Breakdown */}
              <Card>
                <CardHeader>
                  <CardTitle>Published Pricing Schedule</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {listing.pricing.map((tier, idx) => (
                    <div
                      key={`${tier.vehicleType ?? 'default'}-${idx}`}
                      className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-bold text-brand-navy">
                          {formatVehicleTypeLabel(tier.vehicleType)}
                        </p>
                        <span className="text-xs font-medium text-slate-500">
                          Min. duration: {tier.minDurationMinutes} mins
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 pt-1">
                        <div className="rounded-xl bg-white border border-slate-200 p-3">
                          <p className="text-[11px] font-semibold uppercase text-slate-500">
                            Hourly
                          </p>
                          <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                            {formatPrice(tier.hourlyRate, tier.currency)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200 p-3">
                          <p className="text-[11px] font-semibold uppercase text-slate-500">
                            Daily
                          </p>
                          <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                            {formatPrice(tier.dailyRate, tier.currency)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white border border-slate-200 p-3">
                          <p className="text-[11px] font-semibold uppercase text-slate-500">
                            Overnight
                          </p>
                          <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                            {formatPrice(tier.overnightRate, tier.currency)}
                          </p>
                        </div>
                      </div>
                      {tier.additionalCharges !== null && tier.additionalCharges !== undefined && (
                        <p className="text-xs text-slate-600">
                          Additional charges:{' '}
                          <strong>{formatPrice(tier.additionalCharges, tier.currency)}</strong>
                          {tier.additionalChargesNote ? ` — ${tier.additionalChargesNote}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>

              {/* Amenities */}
              {listing.amenities.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Amenities &amp; Security</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {listing.amenities.map((am) => (
                        <div
                          key={am.code}
                          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-brand-navy"
                        >
                          <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                          {am.name}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Operating Hours */}
              {listing.operatingHours.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="h-5 w-5 text-brand-teal" />
                      Operating Hours
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {listing.operatingHours.map((oh) => (
                      <div
                        key={oh.dayOfWeek}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-surface-soft px-4 py-2.5 text-sm"
                      >
                        <span className="font-semibold text-brand-navy">
                          {DAYS_OF_WEEK[oh.dayOfWeek]}
                        </span>
                        <div className="flex items-center gap-2">
                          {oh.isClosed ? (
                            <Badge variant="outline">Closed</Badge>
                          ) : oh.is24Hours ? (
                            <Badge variant="teal">Open 24 Hours</Badge>
                          ) : (
                            <span className="font-medium text-slate-700 tabular-nums">
                              {oh.openTime} – {oh.closeTime}
                            </span>
                          )}
                          {oh.isOvernight && <Badge variant="amber">Overnight</Badge>}
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Map & Entrance Directions */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Navigation className="h-5 w-5 text-brand-teal" />
                    Location &amp; Vehicle Entrance Map
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <LeafletDiscoveryMap
                    markers={[
                      {
                        id: listing.id,
                        title: listing.title,
                        latitude: listing.latitude,
                        longitude: listing.longitude,
                        entranceLatitude: listing.entranceLatitude,
                        entranceLongitude: listing.entranceLongitude,
                        startingHourlyRate: listing.startingHourlyRate,
                        currency: listing.currency,
                        address: listing.addressLine1,
                      },
                    ]}
                    selectedId={listing.id}
                    showEntrancePin
                    heightClassName="h-[340px]"
                  />
                  {listing.entranceInstructions && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                      <p className="font-bold">Vehicle Entrance Instructions:</p>
                      <p className="mt-0.5">{listing.entranceInstructions}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Sticky Sidebar Summary & Disabled Phase 4 Booking Placeholder */}
            <div className="lg:col-span-4 lg:sticky lg:top-[92px] space-y-4">
              <Card className="border-slate-200 shadow-sm">
                <CardContent className="p-6 space-y-5">
                  <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Starting Rate
                      </p>
                      <p className="font-heading text-3xl font-extrabold text-brand-navy tabular-nums">
                        {formatPrice(listing.startingHourlyRate, listing.currency)}
                        <span className="text-sm font-medium text-slate-500"> / hour</span>
                      </p>
                    </div>
                    <Badge variant="teal">{listing.totalCapacity} bays</Badge>
                  </div>

                  <div className="space-y-2 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-brand-teal shrink-0" />
                      <span>
                        Operated by{' '}
                        <strong className="text-brand-navy">
                          {listing.operator.businessName}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Car className="h-4 w-4 text-brand-teal shrink-0" />
                      <span>
                        Supports {listing.capacities.length} vehicle categor
                        {listing.capacities.length === 1 ? 'y' : 'ies'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <Button
                      type="button"
                      disabled
                      className="w-full h-12 cursor-not-allowed opacity-75"
                      aria-disabled="true"
                    >
                      <Lock className="h-4 w-4" />
                      Book Parking Space (Coming in Phase 4)
                    </Button>
                    <p className="text-[11px] text-center text-slate-500 leading-relaxed">
                      Online slot reservations, QR passes, and payments are intentionally disabled
                      during Phase 3 discovery and will launch in Phase 4.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
