import { useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Building2,
  Car,
  Crosshair,
  Filter,
  ImageIcon,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  useClearCustomerAIPreferencesMutation,
  useGetParkingRecommendationsQuery,
  useUpdateCustomerAIPreferencesMutation,
} from '@/features/ai/aiApi'
import type { SmartSearchResponse } from '@/features/ai/aiTypes'
import { ParkingRecommendationCard } from '@/features/ai/components/ParkingRecommendationCard'
import { SmartParkingSearch } from '@/features/ai/components/SmartParkingSearch'
import { LeafletDiscoveryMap, type MapMarkerItem } from '@/features/parking/components/LeafletDiscoveryMap'
import { useSearchPublicParkingQuery } from '@/features/parking/parkingApi'
import {
  LISTING_VEHICLE_TYPE_OPTIONS,
  PARKING_CATEGORY_OPTIONS,
  formatCategoryLabel,
  formatDistanceMeters,
  formatPrice,
  type ListingVehicleType,
  type ParkingCategory,
  type PublicSearchParams,
} from '@/features/parking/parkingTypes'

const AMENITY_FILTER_CHIPS = [
  { key: 'covered', label: 'Covered' },
  { key: 'openParking', label: 'Open Lot' },
  { key: 'evCharging', label: 'EV Charging' },
  { key: 'cctv', label: 'CCTV' },
  { key: 'security', label: 'Security Guard' },
  { key: 'access247', label: '24/7 Access' },
] as const

type AmenityChipKey = (typeof AMENITY_FILTER_CHIPS)[number]['key']

export function ParkingSearchPage() {
  const [urlParams, setUrlParams] = useSearchParams()

  const initialDest = urlParams.get('destination') ?? ''
  const initialLat = urlParams.get('lat') ? Number(urlParams.get('lat')) : undefined
  const initialLng = urlParams.get('lng') ? Number(urlParams.get('lng')) : undefined
  const initialVehicle = (urlParams.get('vehicleType') as ListingVehicleType | null) ?? ''

  const [destinationInput, setDestinationInput] = useState(initialDest)
  const [appliedDestination, setAppliedDestination] = useState(initialDest)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    initialLat !== undefined &&
      initialLng !== undefined &&
      Number.isFinite(initialLat) &&
      Number.isFinite(initialLng)
      ? { lat: initialLat, lng: initialLng }
      : null,
  )
  const [radiusKm, setRadiusKm] = useState<number>(10)
  const [vehicleType, setVehicleType] = useState<ListingVehicleType | ''>(initialVehicle)
  const [category, setCategory] = useState<ParkingCategory | ''>('')
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [sortBy, setSortBy] = useState<'nearest' | 'price_asc' | 'price_desc'>('nearest')
  const [amenityFlags, setAmenityFlags] = useState<Record<AmenityChipKey, boolean>>({
    covered: false,
    openParking: false,
    evCharging: false,
    cctv: false,
    security: false,
    access247: false,
  })
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list')
  const [geoStatus, setGeoStatus] = useState<'idle' | 'locating' | 'error'>('idle')
  const [geoMessage, setGeoMessage] = useState<string | null>(null)
  const [smartSearchResult, setSmartSearchResult] = useState<SmartSearchResponse | null>(null)
  const [usePersonalization, setUsePersonalization] = useState(true)
  const [prefMessage, setPrefMessage] = useState<string | null>(null)
  const authUser = useAppSelector((s) => s.auth.user)
  const isCustomerSignedIn = Boolean(authUser?.roles.includes('CUSTOMER'))
  const [updatePrefs] = useUpdateCustomerAIPreferencesMutation()
  const [clearPrefs] = useClearCustomerAIPreferencesMutation()

  const queryParams: PublicSearchParams = useMemo(() => {
    const minP = minPrice.trim() ? Number(minPrice) : undefined
    const maxP = maxPrice.trim() ? Number(maxPrice) : undefined
    return {
      lat: coords?.lat,
      lng: coords?.lng,
      radiusKm: coords || appliedDestination ? radiusKm : undefined,
      destination: appliedDestination.trim() || undefined,
      vehicleType: vehicleType || undefined,
      category: category || undefined,
      minPrice: minP !== undefined && Number.isFinite(minP) ? minP : undefined,
      maxPrice: maxP !== undefined && Number.isFinite(maxP) ? maxP : undefined,
      covered: amenityFlags.covered || undefined,
      openParking: amenityFlags.openParking || undefined,
      evCharging: amenityFlags.evCharging || undefined,
      cctv: amenityFlags.cctv || undefined,
      security: amenityFlags.security || undefined,
      access247: amenityFlags.access247 || undefined,
      sortBy,
      page,
      limit: 20,
    }
  }, [
    coords,
    radiusKm,
    appliedDestination,
    vehicleType,
    category,
    minPrice,
    maxPrice,
    amenityFlags,
    sortBy,
    page,
  ])

  const { data, isLoading, isFetching, isError, refetch } =
    useSearchPublicParkingQuery(queryParams)

  const { data: recommendationsData } = useGetParkingRecommendationsQuery({
    lat: coords?.lat,
    lng: coords?.lng,
    destination: appliedDestination.trim() || undefined,
    radiusKm,
    vehicleType: vehicleType || undefined,
    category: category || undefined,
    usePersonalization,
    limit: 3,
  })

  const listings = useMemo(
    () => (smartSearchResult ? smartSearchResult.listings : data?.listings ?? []),
    [smartSearchResult, data?.listings],
  )
  const pagination = smartSearchResult ? smartSearchResult.pagination : data?.pagination

  const mapMarkers: MapMarkerItem[] = useMemo(
    () =>
      listings.map((item) => ({
        id: item.id,
        title: item.title,
        latitude: item.latitude,
        longitude: item.longitude,
        startingHourlyRate: item.startingHourlyRate,
        currency: item.currency,
        address: `${item.addressLine1}, ${item.city}`,
      })),
    [listings],
  )

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    setCoords(null)
    setGeoMessage(null)
    const trimmed = destinationInput.trim()
    setAppliedDestination(trimmed)
    const nextParams = new URLSearchParams()
    if (trimmed) nextParams.set('destination', trimmed)
    if (vehicleType) nextParams.set('vehicleType', vehicleType)
    setUrlParams(nextParams, { replace: true })
  }

  const handleUseCurrentLocation = () => {
    setGeoMessage(null)
    if (!('geolocation' in navigator)) {
      setGeoStatus('error')
      setGeoMessage(
        'Browser geolocation is unavailable here. Enter a destination, city, or street address instead.',
      )
      return
    }
    setGeoStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        }
        setCoords(nextCoords)
        setDestinationInput('')
        setAppliedDestination('')
        setPage(1)
        setGeoStatus('idle')
        setGeoMessage(
          `Showing approved parking within ${radiusKm} km of your current location (${nextCoords.lat}, ${nextCoords.lng}).`,
        )
      },
      () => {
        setGeoStatus('error')
        setGeoMessage(
          'Location permission was denied or unavailable. Search by destination or city instead.',
        )
      },
      { enableHighAccuracy: false, timeout: 6000 },
    )
  }

  const handleResetFilters = () => {
    setDestinationInput('')
    setAppliedDestination('')
    setCoords(null)
    setRadiusKm(10)
    setVehicleType('')
    setCategory('')
    setMinPrice('')
    setMaxPrice('')
    setSortBy('nearest')
    setAmenityFlags({
      covered: false,
      openParking: false,
      evCharging: false,
      cctv: false,
      security: false,
      access247: false,
    })
    setPage(1)
    setGeoMessage(null)
    setUrlParams({}, { replace: true })
  }

  const detailQuerySuffix =
    coords ? `?lat=${coords.lat}&lng=${coords.lng}` : ''

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />

      <main className="flex-1 container py-6 lg:py-8 space-y-5">
        {/* Phase 7 AI Natural-Language Parking Search (non-blocking; standard search remains below) */}
        <SmartParkingSearch
          coords={coords}
          onSmartResults={(result) => {
            setSmartSearchResult(result)
            setSelectedId(result.listings[0]?.id ?? null)
          }}
          onClearSmartResults={() => setSmartSearchResult(null)}
        />

        {/* Phase 7 Intelligent Parking Recommendations (hidden while AI Smart Search results are active to avoid confusion) */}
        {!smartSearchResult &&
          Array.isArray(recommendationsData?.recommendations) &&
          recommendationsData.recommendations.length > 0 && (
          <section
            className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3"
            data-testid="recommended-parking-section"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-brand-navy flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-brand-teal" />
                  Recommended Parking For You
                </h2>
                <p className="text-xs text-slate-500">
                  {recommendationsData.personalization.reason}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-600 cursor-pointer">
                  <SlidersHorizontal className="h-3 w-3 text-brand-teal" />
                  <input
                    type="checkbox"
                    checked={usePersonalization}
                    onChange={(e) => {
                      const next = e.target.checked
                      setUsePersonalization(next)
                      if (isCustomerSignedIn) {
                        void updatePrefs({ personalizationEnabled: next })
                      }
                    }}
                  />
                  Personalization
                </label>
                {isCustomerSignedIn && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-slate-500"
                    onClick={async () => {
                      await clearPrefs().unwrap()
                      setPrefMessage('Saved recommendation preferences cleared.')
                    }}
                  >
                    Clear Preferences
                  </Button>
                )}
              </div>
            </div>
            {prefMessage && <p className="text-xs text-emerald-700 font-medium">{prefMessage}</p>}
            <div className="grid md:grid-cols-3 gap-3">
              {recommendationsData.recommendations.map((item) => (
                <ParkingRecommendationCard
                  key={item.listing.id}
                  item={item}
                  coordsSuffix={detailQuerySuffix}
                />
              ))}
            </div>
          </section>
        )}

        {/* Search & Filter Header */}
        <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
                Find Verified Parking Spaces
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Live PostGIS spatial discovery across administrator-approved parking listings.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleUseCurrentLocation}
                disabled={geoStatus === 'locating'}
              >
                {geoStatus === 'locating' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                ) : (
                  <Crosshair className="h-4 w-4 text-brand-teal" />
                )}
                Near My Location
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={handleResetFilters}>
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </Button>
            </div>
          </div>

          <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 relative">
              <MapPin className="h-4 w-4 text-brand-teal absolute left-3.5 top-1/2 -translate-y-1/2" />
              <Input
                aria-label="Search destination, city, landmark, or address"
                placeholder="City, landmark, or address…"
                value={destinationInput}
                onChange={(e) => setDestinationInput(e.target.value)}
                className="pl-10"
              />
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Search radius"
                value={radiusKm}
                onChange={(e) => {
                  setRadiusKm(Number(e.target.value))
                  setPage(1)
                }}
                className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand-navy"
              >
                <option value={2}>Within 2 km</option>
                <option value={5}>Within 5 km</option>
                <option value={10}>Within 10 km</option>
                <option value={25}>Within 25 km</option>
                <option value={50}>Within 50 km</option>
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                aria-label="Vehicle type filter"
                value={vehicleType}
                onChange={(e) => {
                  setVehicleType(e.target.value as ListingVehicleType | '')
                  setPage(1)
                }}
                className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand-navy"
              >
                <option value="">All Vehicle Types</option>
                {LISTING_VEHICLE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <Button type="submit" className="w-full h-11">
                <Search className="h-4 w-4" />
                Search
              </Button>
            </div>
          </form>

          {/* Secondary Filters Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <select
              aria-label="Parking category filter"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as ParkingCategory | '')
                setPage(1)
              }}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-surface-soft px-3 text-xs font-medium text-brand-navy"
            >
              <option value="">All Categories</option>
              {PARKING_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <Input
              aria-label="Minimum hourly price"
              type="number"
              min={0}
              placeholder="Min $/hr"
              value={minPrice}
              onChange={(e) => {
                setMinPrice(e.target.value)
                setPage(1)
              }}
              className="h-10 text-xs"
            />

            <Input
              aria-label="Maximum hourly price"
              type="number"
              min={0}
              placeholder="Max $/hr"
              value={maxPrice}
              onChange={(e) => {
                setMaxPrice(e.target.value)
                setPage(1)
              }}
              className="h-10 text-xs"
            />

            <select
              aria-label="Sort results"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as 'nearest' | 'price_asc' | 'price_desc')
                setPage(1)
              }}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-surface-soft px-3 text-xs font-semibold text-brand-navy"
            >
              <option value="nearest">Sort: Nearest First</option>
              <option value="price_asc">Sort: Lowest Hourly Price</option>
              <option value="price_desc">Sort: Highest Hourly Price</option>
            </select>
          </div>

          {/* Amenity Toggle Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 mr-1">
              <Filter className="h-3.5 w-3.5" />
              Amenities:
            </span>
            {AMENITY_FILTER_CHIPS.map((chip) => {
              const active = amenityFlags[chip.key]
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => {
                    setAmenityFlags((prev) => ({ ...prev, [chip.key]: !prev[chip.key] }))
                    setPage(1)
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand-teal text-white'
                      : 'bg-surface-soft border border-slate-200 text-slate-600 hover:border-brand-teal'
                  }`}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>

          {geoMessage && (
            <div className="rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3.5 py-2 text-xs font-medium text-brand-navy">
              {geoMessage}
            </div>
          )}
        </div>

        {/* Results Meta & Mobile Switcher */}
        <div
          id="search-results-section"
          className="flex flex-wrap items-center justify-between gap-3 scroll-mt-24"
        >
          <div className="text-sm font-semibold text-brand-navy flex flex-wrap items-center gap-2">
            {isFetching && <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />}
            {smartSearchResult && (
              <Badge variant="teal" className="text-[11px]">
                AI Smart Search Results
              </Badge>
            )}
            <span>
              {pagination
                ? `${smartSearchResult ? smartSearchResult.listings.length : pagination.total} verified parking space${(smartSearchResult ? smartSearchResult.listings.length : pagination.total) === 1 ? '' : 's'} found`
                : 'Searching…'}
            </span>
            {(smartSearchResult?.resolvedDestination ?? data?.resolvedDestination) && (
              <Badge variant="neutral">
                Near {(smartSearchResult?.resolvedDestination ?? data?.resolvedDestination)?.displayName}
              </Badge>
            )}
          </div>

          {/* Mobile Map / List Switcher */}
          <div className="flex lg:hidden items-center rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setMobileView('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mobileView === 'list' ? 'bg-brand-navy text-white' : 'text-slate-600'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setMobileView('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                mobileView === 'map' ? 'bg-brand-navy text-white' : 'text-slate-600'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Map
            </button>
          </div>
        </div>

        {/* Main Desktop Split View / Mobile Switched View */}
        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Searching approved parking listings…
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Unable to load parking search results right now.
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Try Again
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Results Column */}
            <div
              className={`lg:col-span-6 space-y-4 ${
                mobileView === 'map' ? 'hidden lg:block' : 'block'
              }`}
            >
              {listings.length === 0 ? (
                <Card className="border-dashed border-2 border-slate-200">
                  <CardContent className="p-10 text-center space-y-3">
                    <Building2 className="h-8 w-8 mx-auto text-slate-400" />
                    <h2 className="font-heading text-lg font-bold text-brand-navy">
                      No approved parking spaces match your filters
                    </h2>
                    <p className="text-xs text-slate-600 max-w-sm mx-auto">
                      Try expanding your search radius, clearing amenity filters, or searching a
                      nearby city or landmark.
                    </p>
                    <Button variant="outline" size="sm" onClick={handleResetFilters}>
                      Reset Search Filters
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                listings.map((item) => {
                  const isSelected = item.id === selectedId
                  const distLabel = formatDistanceMeters(item.distanceMeters)

                  return (
                    <Card
                      key={item.id}
                      onMouseEnter={() => setSelectedId(item.id)}
                      onClick={() => setSelectedId(item.id)}
                      className={`overflow-hidden cursor-pointer transition-all ${
                        isSelected
                          ? 'border-brand-teal ring-2 ring-brand-teal/20 shadow-md'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <CardContent className="p-0 flex flex-col sm:flex-row">
                        <div className="sm:w-44 shrink-0 bg-slate-100 relative min-h-[150px] flex items-center justify-center">
                          {item.primaryImageUrl ? (
                            <img
                              src={item.primaryImageUrl}
                              alt={`${item.title} parking in ${item.city}`}
                              loading="lazy"
                              className="h-full w-full object-cover max-h-[200px]"
                            />
                          ) : (
                            <ImageIcon className="h-8 w-8 text-slate-400" />
                          )}
                          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
                            {item.sponsorship?.isSponsored && (
                              <Badge variant="teal" className="text-[10px] shadow-sm">
                                {item.sponsorship.badgeLabel || 'Sponsored'}
                              </Badge>
                            )}
                            <Badge variant="default">{formatCategoryLabel(item.category)}</Badge>
                          </div>
                        </div>

                        <div className="flex-1 p-4 flex flex-col justify-between gap-3">
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h2 className="font-heading text-base font-bold text-brand-navy leading-snug">
                                  {item.title}
                                </h2>
                                <p className="text-xs text-slate-500">
                                  {item.addressLine1}, {item.city}, {item.state}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                                  {formatPrice(item.startingHourlyRate, item.currency)}
                                  <span className="text-xs font-medium text-slate-500">/hr</span>
                                </p>
                                {distLabel && (
                                  <p className="text-[11px] font-semibold text-brand-teal">
                                    {distLabel}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                <Car className="h-3 w-3 text-brand-teal" />
                                {item.totalCapacity} configured bays
                              </span>
                              {item.amenities.slice(0, 3).map((am) => (
                                <span
                                  key={am.code}
                                  className="rounded-lg bg-surface-soft border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                                >
                                  {am.name}
                                </span>
                              ))}
                              {item.amenities.length > 3 && (
                                <span className="text-[11px] text-slate-500">
                                  +{item.amenities.length - 3} more
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <span className="text-[11px] text-slate-500">
                              Capacity shown is owner-configured (not live slot availability)
                            </span>
                            <Button size="sm" asChild>
                              <Link to={`/parking/${item.id}${detailQuerySuffix}`}>
                                View Details
                              </Link>
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })
              )}

              {/* Pagination */}
              {pagination && pagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous Page
                  </Button>
                  <span className="text-xs font-semibold text-slate-600">
                    Page {pagination.page} of {pagination.totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next Page
                  </Button>
                </div>
              )}
            </div>

            {/* Interactive Leaflet Map Column */}
            <div
              className={`lg:col-span-6 lg:sticky lg:top-[92px] ${
                mobileView === 'list' ? 'hidden lg:block' : 'block'
              }`}
            >
              <LeafletDiscoveryMap
                markers={mapMarkers}
                selectedId={selectedId}
                onSelectMarker={(id) => setSelectedId(id)}
                center={data?.searchCenter ?? null}
                heightClassName="h-[520px] lg:h-[640px]"
              />
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
