import { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Info,
  ListFilter,
  Map as MapIcon,
  RotateCcw,
  SearchX,
  SlidersHorizontal,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { Reveal } from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AMENITY_META } from '@/data/mockListings'
import { FEATURED_LOCATIONS } from '@/data/mockLocations'
import {
  closeQuickView,
  openQuickView,
  setHoveredListingId,
  setSelectedListingId,
} from '@/features/listings/listingsSlice'
import { selectFilteredListings } from '@/features/listings/selectors'
import {
  resetAllFilters,
  setSortBy,
  toggleAmenityFilter,
} from '@/features/search/searchSlice'
import { calculateHoursBetween, cn } from '@/lib/utils'
import type { ParkingAmenity, SortOption } from '@/types/parking'
import { ListingCard } from './ListingCard'
import { ListingDetailModal } from './ListingDetailModal'
import { StylizedCityMap } from './map/StylizedCityMap'

const AMENITY_FILTER_KEYS: ParkingAmenity[] = [
  'covered',
  'ev_charging',
  'security_24_7',
  'accessible',
  'contactless_entry',
]

export function ListingsExplorer() {
  const dispatch = useAppDispatch()
  const search = useAppSelector((state) => state.search)
  const { items: allListings, selectedListingId, hoveredListingId, quickViewListingId } =
    useAppSelector((state) => state.listings)
  const filteredListings = useAppSelector(selectFilteredListings)

  const durationHours = calculateHoursBetween(search.startDateTime, search.endDateTime)

  const activeDistrictName = search.selectedDistrictId
    ? FEATURED_LOCATIONS.find((loc) => loc.id === search.selectedDistrictId)?.name ?? null
    : null

  const quickViewListing =
    allListings.find((item) => item.id === quickViewListingId) ?? null

  useEffect(() => {
    if (
      filteredListings.length > 0 &&
      !filteredListings.some((item) => item.id === selectedListingId)
    ) {
      dispatch(setSelectedListingId(filteredListings[0].id))
    }
  }, [filteredListings, selectedListingId, dispatch])

  const hasActiveFilters =
    Boolean(search.destinationQuery) ||
    Boolean(search.selectedDistrictId) ||
    search.amenityFilters.length > 0 ||
    search.vehicleType !== 'sedan'

  const renderListingsColumn = () => {
    if (search.isSearching) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading sample parking spaces">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 sm:grid-cols-12 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 gap-4"
            >
              <Skeleton className="h-40 sm:col-span-5" />
              <div className="sm:col-span-7 space-y-3 py-1">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-2/3" />
                <div className="flex gap-2 pt-2">
                  <Skeleton className="h-6 w-20 rounded-full" />
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
                <div className="flex justify-between pt-3">
                  <Skeleton className="h-7 w-24" />
                  <Skeleton className="h-9 w-28" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )
    }

    if (filteredListings.length === 0) {
      return (
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center space-y-4"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <SearchX className="h-7 w-7" />
          </div>
          <div className="space-y-1.5 max-w-md">
            <h3 className="font-heading text-lg font-bold text-brand-navy">
              No sample parking spaces match those filters
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Try removing an amenity filter, switching vehicle types, or clearing your
              destination search to explore all demonstration spaces.
            </p>
          </div>
          <Button variant="navy" onClick={() => dispatch(resetAllFilters())}>
            <RotateCcw className="h-4 w-4" />
            Reset All Filters
          </Button>
        </motion.div>
      )
    }

    return (
      <div className="space-y-4">
        <AnimatePresence mode="popLayout">
          {filteredListings.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              isSelected={listing.id === selectedListingId}
              isHovered={listing.id === hoveredListingId}
              durationHours={durationHours}
              onSelect={() => dispatch(setSelectedListingId(listing.id))}
              onHoverChange={(hovering) =>
                dispatch(setHoveredListingId(hovering ? listing.id : null))
              }
              onInspect={() => dispatch(openQuickView(listing.id))}
            />
          ))}
        </AnimatePresence>
      </div>
    )
  }

  return (
    <section id="find-parking" className="py-12 lg:py-16 scroll-mt-20">
      <div className="container space-y-6">
        <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
                Marketplace Explorer
              </p>
              <Badge variant="amber">Local Sample Data</Badge>
            </div>
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Compare spaces alongside the interactive map
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              Hover or select any parking card to highlight its location pin on the map.
              Sample listings demonstrate marketplace filtering and do not represent live
              available inventory.
            </p>
          </div>

          <div className="flex items-center gap-2.5 self-start lg:self-end">
            <span className="text-xs font-semibold text-slate-500">Sort by</span>
            <Select
              value={search.sortBy}
              onValueChange={(value) => dispatch(setSortBy(value as SortOption))}
            >
              <SelectTrigger className="w-[180px] h-10 rounded-xl bg-white text-xs font-semibold">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recommended">Featured Order</SelectItem>
                <SelectItem value="price_asc">Sample Rate: Low to High</SelectItem>
                <SelectItem value="price_desc">Sample Rate: High to Low</SelectItem>
                <SelectItem value="distance">Shortest Walk</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Reveal>

        {/* Amenity Filter Pills Row */}
        <Reveal
          delay={0.05}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-semibold text-slate-500">
              <SlidersHorizontal className="h-3.5 w-3.5 text-brand-teal" />
              Amenities:
            </span>
            {AMENITY_FILTER_KEYS.map((key) => {
              const active = search.amenityFilters.includes(key)
              return (
                <motion.button
                  key={key}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  whileHover={{ y: -1 }}
                  onClick={() => dispatch(toggleAmenityFilter(key))}
                  aria-pressed={active}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                    active
                      ? 'border-brand-teal bg-brand-teal text-white shadow-sm'
                      : 'border-slate-200 bg-surface-soft text-slate-700 hover:border-slate-300 hover:bg-white',
                  )}
                >
                  {AMENITY_META[key].shortLabel}
                </motion.button>
              )
            })}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-slate-500 tabular-nums">
              Showing <strong className="text-brand-navy">{filteredListings.length}</strong>{' '}
              sample {filteredListings.length === 1 ? 'listing' : 'listings'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => dispatch(resetAllFilters())}
                className="inline-flex items-center gap-1 font-semibold text-brand-teal hover:text-brand-teal-hover"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        </Reveal>

        {/* Mobile / Tablet Tabs Switcher */}
        <div className="lg:hidden">
          <Tabs defaultValue="list" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="list" className="gap-2">
                <ListFilter className="h-4 w-4" />
                Sample Listings ({filteredListings.length})
              </TabsTrigger>
              <TabsTrigger value="map" className="gap-2">
                <MapIcon className="h-4 w-4" />
                Interactive Map
              </TabsTrigger>
            </TabsList>
            <TabsContent value="list">{renderListingsColumn()}</TabsContent>
            <TabsContent value="map">
              <StylizedCityMap
                listings={filteredListings}
                selectedId={selectedListingId}
                hoveredId={hoveredListingId}
                activeDistrictName={activeDistrictName}
                durationHours={durationHours}
                onSelect={(id) => dispatch(setSelectedListingId(id))}
                onHover={(id) => dispatch(setHoveredListingId(id))}
                onInspect={(id) => dispatch(openQuickView(id))}
              />
            </TabsContent>
          </Tabs>
        </div>

        {/* Desktop Split Marketplace Grid */}
        <div className="hidden lg:grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7">{renderListingsColumn()}</div>
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
            <StylizedCityMap
              listings={filteredListings}
              selectedId={selectedListingId}
              hoveredId={hoveredListingId}
              activeDistrictName={activeDistrictName}
              durationHours={durationHours}
              onSelect={(id) => dispatch(setSelectedListingId(id))}
              onHover={(id) => dispatch(setHoveredListingId(id))}
              onInspect={(id) => dispatch(openQuickView(id))}
            />
            <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-500">
              <Info className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
              <span>
                Bespoke interactive map preview for Phase 1. Built with a modular map adapter
                ready for Leaflet &amp; OpenStreetMap integration in Phase 2.
              </span>
            </div>
          </div>
        </div>
      </div>

      <ListingDetailModal
        listing={quickViewListing}
        durationHours={durationHours}
        onClose={() => dispatch(closeQuickView())}
      />
    </section>
  )
}
