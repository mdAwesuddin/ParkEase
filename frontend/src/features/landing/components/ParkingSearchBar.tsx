import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CalendarClock,
  Car,
  Crosshair,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DESTINATION_SUGGESTIONS,
  VEHICLE_TYPE_OPTIONS,
} from '@/data/mockListings'
import {
  clearGeoMessage,
  selectDestinationPreset,
  setDestinationQuery,
  setEndDateTime,
  setGeolocationError,
  setGeolocationSuccess,
  setSearching,
  setStartDateTime,
  setVehicleType,
  startGeolocation,
} from '@/features/search/searchSlice'
import {
  calculateHoursBetween,
  cn,
  formatDateTimeLabel,
} from '@/lib/utils'
import type { VehicleType } from '@/types/parking'

interface ParkingSearchBarProps {
  onSearchExecuted?: () => void
}

export function ParkingSearchBar({ onSearchExecuted }: ParkingSearchBarProps) {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const search = useAppSelector((state) => state.search)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [datePopoverOpen, setDatePopoverOpen] = useState(false)
  const blurTimeoutRef = useRef<number | null>(null)

  const filteredSuggestions = useMemo(() => {
    const q = search.destinationQuery.trim().toLowerCase()
    if (!q || search.originMode === 'current_location') {
      return DESTINATION_SUGGESTIONS
    }
    return DESTINATION_SUGGESTIONS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    )
  }, [search.destinationQuery, search.originMode])

  const durationHours = calculateHoursBetween(search.startDateTime, search.endDateTime)

  const handleCurrentLocation = () => {
    setShowSuggestions(false)
    if (!('geolocation' in navigator)) {
      dispatch(
        setGeolocationError({
          status: 'unsupported',
          message:
            'Geolocation is unavailable in this browser. Try selecting a destination district from the list.',
        }),
      )
      return
    }

    dispatch(startGeolocation())
    navigator.geolocation.getCurrentPosition(
      (position) => {
        dispatch(
          setGeolocationSuccess({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          }),
        )
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was declined. You can search by destination or choose a featured district below.'
            : 'Unable to determine your current location right now. Please select a sample district instead.'
        dispatch(setGeolocationError({ status: 'denied', message }))
      },
      { enableHighAccuracy: false, timeout: 6000 },
    )
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setShowSuggestions(false)
    setDatePopoverOpen(false)
    dispatch(setSearching(false))
    onSearchExecuted?.()

    const params = new URLSearchParams()
    if (search.originMode === 'current_location' && search.userCoordinates) {
      params.set('lat', String(search.userCoordinates.lat))
      params.set('lng', String(search.userCoordinates.lng))
    } else if (search.destinationQuery.trim()) {
      params.set('destination', search.destinationQuery.trim())
    }
    const qs = params.toString()
    navigate(`/search${qs ? `?${qs}` : ''}`)
  }

  return (
    <div className="w-full">
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-search transition-shadow duration-300 hover:shadow-[0_16px_48px_rgba(15,23,42,0.16)]"
        aria-label="Search parking spaces"
      >
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center lg:gap-2">
          {/* Destination + Current Location */}
          <div className="relative lg:col-span-5">
            <label
              htmlFor="destination-search-input"
              className="block px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500"
            >
              Destination or Current Location
            </label>
            <div className="mt-1 flex items-center gap-1.5 rounded-2xl border border-slate-200/90 bg-surface-soft px-3 py-1.5 transition-all duration-200 focus-within:border-brand-teal focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-teal/20">
              <MapPin className="h-4 w-4 shrink-0 text-brand-teal" />
              <input
                id="destination-search-input"
                type="text"
                value={search.destinationQuery}
                onFocus={() => {
                  if (blurTimeoutRef.current) {
                    window.clearTimeout(blurTimeoutRef.current)
                  }
                  setShowSuggestions(true)
                }}
                onBlur={() => {
                  blurTimeoutRef.current = window.setTimeout(() => {
                    setShowSuggestions(false)
                  }, 180)
                }}
                onChange={(e) => dispatch(setDestinationQuery(e.target.value))}
                placeholder="Search downtown, airport, arena..."
                className="w-full bg-transparent py-1.5 text-sm font-medium text-brand-navy placeholder:text-slate-400 focus:outline-none"
                autoComplete="off"
              />
              {search.destinationQuery && (
                <button
                  type="button"
                  onClick={() => dispatch(setDestinationQuery(''))}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-brand-navy"
                  aria-label="Clear destination"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleCurrentLocation}
                disabled={search.geoStatus === 'locating'}
                title="Use browser current location"
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  search.originMode === 'current_location'
                    ? 'border-brand-teal/30 bg-brand-teal-soft text-brand-teal'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-brand-teal/40 hover:text-brand-teal',
                )}
              >
                {search.geoStatus === 'locating' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">Current Location</span>
              </motion.button>
            </div>

            {/* Animated Autocomplete Dropdown */}
            <AnimatePresence>
              {showSuggestions && (
                <motion.div
                  role="listbox"
                  aria-label="Sample destinations"
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.98 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card-hover"
                >
                  <div className="border-b border-slate-100 bg-surface-soft px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Sample Destinations (Local Data)
                  </div>
                  <div className="max-h-64 overflow-y-auto p-1.5">
                    {filteredSuggestions.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-slate-500">
                        No sample destinations match &ldquo;{search.destinationQuery}&rdquo;. Press
                        Find Parking to search all listing details.
                      </div>
                    ) : (
                      filteredSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault()
                            dispatch(
                              selectDestinationPreset({
                                label: suggestion.label,
                                districtId: suggestion.districtId,
                              }),
                            )
                            setShowSuggestions(false)
                          }}
                          className="flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-slate-100/80"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-brand-navy">
                              {suggestion.label}
                            </p>
                            <p className="truncate text-xs text-slate-500">{suggestion.subtitle}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            {suggestion.category}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Date & Time Range Popover */}
          <div className="lg:col-span-3">
            <span className="block px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Arrive &amp; Depart
            </span>
            <Popover open={datePopoverOpen} onOpenChange={setDatePopoverOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  id="parking-datetime-trigger"
                  className="mt-1 flex h-[46px] w-full items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-surface-soft px-3.5 text-left text-sm transition-colors hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <CalendarClock className="h-4 w-4 shrink-0 text-brand-teal" />
                    <span className="truncate font-medium text-brand-navy tabular-nums">
                      {formatDateTimeLabel(search.startDateTime)}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 tabular-nums">
                    {durationHours}h
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-[320px] sm:w-[340px] space-y-4">
                <div>
                  <h4 className="font-heading text-sm font-bold text-brand-navy">
                    Select Parking Window
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Duration previews estimate total sample cost automatically.
                  </p>
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkin-datetime"
                      className="text-xs font-semibold text-slate-600"
                    >
                      Arrival Date &amp; Time
                    </label>
                    <input
                      id="checkin-datetime"
                      type="datetime-local"
                      value={search.startDateTime}
                      onChange={(e) => dispatch(setStartDateTime(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-surface-soft px-3 py-2 text-sm text-brand-navy focus:border-brand-teal focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="checkout-datetime"
                      className="text-xs font-semibold text-slate-600"
                    >
                      Departure Date &amp; Time
                    </label>
                    <input
                      id="checkout-datetime"
                      type="datetime-local"
                      value={search.endDateTime}
                      min={search.startDateTime}
                      onChange={(e) => dispatch(setEndDateTime(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-surface-soft px-3 py-2 text-sm text-brand-navy focus:border-brand-teal focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <span className="text-xs font-medium text-slate-600 tabular-nums">
                    Duration: <strong className="text-brand-navy">{durationHours} hours</strong>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDatePopoverOpen(false)}
                  >
                    Apply Window
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>

          {/* Vehicle Type Select */}
          <div className="lg:col-span-2">
            <span className="block px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Vehicle Type
            </span>
            <div className="mt-1">
              <Select
                value={search.vehicleType}
                onValueChange={(value) => dispatch(setVehicleType(value as VehicleType))}
              >
                <SelectTrigger
                  id="vehicle-type-select"
                  className="h-[46px] rounded-2xl border-slate-200/90 bg-surface-soft font-medium"
                  aria-label="Vehicle type"
                >
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    <Car className="h-4 w-4 shrink-0 text-brand-teal" />
                    <SelectValue placeholder="Vehicle" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  {VEHICLE_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Primary Search CTA */}
          <div className="lg:col-span-2 lg:pt-4">
            <Button
              type="submit"
              id="find-parking-submit"
              disabled={search.isSearching}
              className="h-[46px] w-full rounded-2xl text-sm font-bold shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              {search.isSearching ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Searching…
                </>
              ) : (
                <>
                  <Search className="h-4 w-4" />
                  Find Parking
                </>
              )}
            </Button>
          </div>
        </div>
      </form>

      {/* Animated Geolocation Feedback Banner */}
      <AnimatePresence>
        {search.geoMessage && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-2.5 text-xs text-slate-700 shadow-sm backdrop-blur-sm"
          >
            <div className="flex items-center gap-2">
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-brand-teal" />
              <span>{search.geoMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => dispatch(clearGeoMessage())}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-navy"
              aria-label="Dismiss location message"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
