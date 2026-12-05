import { motion } from 'framer-motion'
import {
  ArrowUpRight,
  Footprints,
  Maximize2,
  Shield,
  Umbrella,
  Zap,
} from 'lucide-react'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { AMENITY_META } from '@/data/mockListings'
import { cn, formatCurrency } from '@/lib/utils'
import type { ParkingListing } from '@/types/parking'

interface ListingCardProps {
  listing: ParkingListing
  isSelected: boolean
  isHovered: boolean
  durationHours: number
  onSelect: () => void
  onHoverChange: (hovering: boolean) => void
  onInspect: () => void
}

export function ListingCard({
  listing,
  isSelected,
  isHovered,
  durationHours,
  onSelect,
  onHoverChange,
  onInspect,
}: ListingCardProps) {
  const days = Math.floor(durationHours / 24)
  const remainderHours = durationHours % 24
  const estimatedStay =
    days * listing.dailyMax + Math.min(remainderHours * listing.hourlyRate, listing.dailyMax)

  const hasEv = listing.amenities.includes('ev_charging')
  const hasCovered = listing.amenities.includes('covered')
  const hasSecurity = listing.amenities.includes('security_24_7')

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.35, ease: EASE_OUT_EXPO }}
      onClick={onSelect}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className={cn(
        'group cursor-pointer overflow-hidden rounded-2xl border bg-white transition-shadow duration-300',
        isSelected
          ? 'border-brand-teal ring-2 ring-brand-teal/20 shadow-card-hover'
          : isHovered
            ? 'border-slate-300 shadow-card-hover'
            : 'border-slate-200/85 shadow-card hover:shadow-card-hover',
      )}
    >
      <div className="grid grid-cols-1 sm:grid-cols-12">
        {/* Listing Photograph */}
        <div className="relative h-48 sm:h-full sm:col-span-5 overflow-hidden bg-slate-100">
          <img
            src={listing.image}
            alt={listing.name}
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.07]"
          />
          <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
            <Badge className="bg-slate-950/80 text-white backdrop-blur-sm text-[11px]">
              {listing.spaceCategory}
            </Badge>
          </div>
          <div className="absolute bottom-3 left-3">
            <span className="inline-flex items-center rounded-full bg-white/92 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-700 backdrop-blur-sm">
              Sample Listing
            </span>
          </div>
        </div>

        {/* Listing Details */}
        <div className="sm:col-span-7 flex flex-col justify-between p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-brand-teal">
                  {listing.districtName} &middot; {listing.hostType}
                </p>
                <h3 className="mt-0.5 font-heading text-base sm:text-lg font-bold text-brand-navy leading-snug group-hover:text-brand-teal transition-colors">
                  {listing.name}
                </h3>
              </div>
            </div>

            <p className="text-xs text-slate-500">{listing.address}</p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Footprints className="h-3.5 w-3.5 text-brand-teal" />
                {listing.landmarkNote}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Maximize2 className="h-3.5 w-3.5 text-slate-400" />
                Clearance {listing.clearanceHeight}
              </span>
            </div>

            {/* Key Amenities */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {hasCovered && (
                <Badge variant="neutral" className="text-[11px]">
                  <Umbrella className="h-3 w-3 text-slate-500" />
                  {AMENITY_META.covered.shortLabel}
                </Badge>
              )}
              {hasEv && (
                <Badge variant="teal" className="text-[11px]">
                  <Zap className="h-3 w-3" />
                  {AMENITY_META.ev_charging.shortLabel}
                </Badge>
              )}
              {hasSecurity && (
                <Badge variant="neutral" className="text-[11px]">
                  <Shield className="h-3 w-3 text-slate-500" />
                  {AMENITY_META.security_24_7.shortLabel}
                </Badge>
              )}
            </div>
          </div>

          {/* Pricing & Preview Action */}
          <div className="flex flex-wrap items-end justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="space-y-0.5">
              <div className="flex items-baseline gap-1.5">
                <span className="font-heading text-xl font-extrabold text-brand-navy tabular-nums">
                  {formatCurrency(listing.hourlyRate)}
                </span>
                <span className="text-xs font-medium text-slate-500">/ hr sample</span>
              </div>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Est. <strong className="text-slate-700">{formatCurrency(estimatedStay)}</strong>{' '}
                for {durationHours}h &middot; Daily max {formatCurrency(listing.dailyMax)}
              </p>
            </div>

            <Button
              type="button"
              size="sm"
              variant={isSelected ? 'default' : 'outline'}
              onClick={(e) => {
                e.stopPropagation()
                onInspect()
              }}
              className="group/btn"
            >
              Preview Details
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5" />
            </Button>
          </div>
        </div>
      </div>
    </motion.article>
  )
}
