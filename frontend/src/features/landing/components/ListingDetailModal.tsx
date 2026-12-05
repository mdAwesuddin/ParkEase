import { Link } from 'react-router-dom'
import {
  Car,
  CheckCircle2,
  Footprints,
  Info,
  KeyRound,
  MapPin,
  Maximize2,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { AMENITY_META, VEHICLE_TYPE_OPTIONS } from '@/data/mockListings'
import { formatCurrency } from '@/lib/utils'
import type { ParkingListing } from '@/types/parking'

interface ListingDetailModalProps {
  listing: ParkingListing | null
  durationHours: number
  onClose: () => void
}

export function ListingDetailModal({
  listing,
  durationHours,
  onClose,
}: ListingDetailModalProps) {
  if (!listing) return null

  const days = Math.floor(durationHours / 24)
  const remainderHours = durationHours % 24
  const estimatedStay =
    days * listing.dailyMax + Math.min(remainderHours * listing.hourlyRate, listing.dailyMax)

  return (
    <Dialog open={Boolean(listing)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto p-0 gap-0">
        <div className="relative h-56 sm:h-64 w-full overflow-hidden rounded-t-3xl bg-slate-100">
          <img
            src={listing.image}
            alt={listing.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
          <div className="absolute bottom-4 left-6 right-12 text-white space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="amber">Demonstration Sample Listing</Badge>
              <Badge variant="dark">{listing.spaceCategory}</Badge>
            </div>
            <h3 className="font-heading text-2xl font-extrabold text-white">
              {listing.name}
            </h3>
          </div>
        </div>

        <div className="p-6 space-y-6">
          <DialogHeader className="sr-only">
            <DialogTitle>{listing.name}</DialogTitle>
            <DialogDescription>{listing.description}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-brand-teal" />
              {listing.address}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Footprints className="h-4 w-4 text-brand-teal" />
              {listing.landmarkNote}
            </span>
          </div>

          <p className="text-sm text-slate-600 leading-relaxed">{listing.description}</p>

          {/* Specifications Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-slate-200 bg-surface-soft p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Sample Hourly Rate
              </p>
              <p className="mt-1 font-heading text-xl font-extrabold text-brand-navy tabular-nums">
                {formatCurrency(listing.hourlyRate)}/hr
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                Daily max {formatCurrency(listing.dailyMax)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-surface-soft p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Est. {durationHours}h Window
              </p>
              <p className="mt-1 font-heading text-xl font-extrabold text-brand-teal tabular-nums">
                {formatCurrency(estimatedStay)}
              </p>
              <p className="text-xs text-slate-500">Illustrative calculation</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-surface-soft p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Clearance &amp; Access
              </p>
              <p className="mt-1 font-heading text-base font-bold text-brand-navy inline-flex items-center gap-1.5 tabular-nums">
                <Maximize2 className="h-4 w-4 text-slate-500" />
                {listing.clearanceHeight}
              </p>
              <p className="text-xs text-slate-500 truncate">{listing.accessMethod}</p>
            </div>
          </div>

          {/* Highlights & Amenities */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <h4 className="font-heading text-sm font-bold text-brand-navy">
                Space Highlights
              </h4>
              <ul className="space-y-2">
                {listing.highlights.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-sm text-slate-600">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-teal" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h4 className="font-heading text-sm font-bold text-brand-navy">
                Supported Vehicles &amp; Amenities
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {listing.vehicleTypes.map((vt) => {
                  const found = VEHICLE_TYPE_OPTIONS.find((opt) => opt.value === vt)
                  return (
                    <Badge key={vt} variant="outline" className="text-xs">
                      <Car className="h-3 w-3 text-slate-500" />
                      {found?.label ?? vt}
                    </Badge>
                  )
                })}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {listing.amenities.map((am) => (
                  <Badge key={am} variant="teal" className="text-xs">
                    {AMENITY_META[am].label}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          {/* Honest Prototype Disclosure */}
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200/80 bg-brand-amber-soft p-4 text-xs text-amber-950 leading-relaxed">
            <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <span>
              <strong>Phase 1 Demonstration Listing:</strong> This space is sample data to
              preview the marketplace layout and pricing calculations. Live availability checks
              and booking checkout are not active yet.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <KeyRound className="h-4 w-4 text-slate-400" />
              <span>Operator type: {listing.hostType}</span>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <Button variant="outline" onClick={onClose} className="flex-1 sm:flex-initial">
                Close Preview
              </Button>
              <Button asChild className="flex-1 sm:flex-initial">
                <Link to="/user/login">User Login Preview</Link>
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
