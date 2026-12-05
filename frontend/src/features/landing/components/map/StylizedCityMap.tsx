import { useMemo, useRef, useState, type PointerEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpRight,
  Footprints,
  LocateFixed,
  Minus,
  Plus,
  Zap,
} from 'lucide-react'
import { EASE_OUT_EXPO } from '@/lib/motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn, formatCurrency } from '@/lib/utils'
import type { ParkingMapProps } from './mapTypes'

const MIN_ZOOM = 1
const MAX_ZOOM = 2.1

export function StylizedCityMap({
  listings,
  selectedId,
  hoveredId,
  activeDistrictName,
  durationHours,
  onSelect,
  onHover,
  onInspect,
}: ParkingMapProps) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)

  const selectedListing = useMemo(
    () => listings.find((item) => item.id === selectedId) ?? listings[0] ?? null,
    [listings, selectedId],
  )

  const clampPan = (nextX: number, nextY: number, nextZoom: number) => {
    const maxOffset = (nextZoom - 1) * 190
    return {
      x: Math.max(-maxOffset, Math.min(maxOffset, nextX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, nextY)),
    }
  }

  const handleZoomChange = (delta: number) => {
    setZoom((prev) => {
      const next = Number(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prev + delta)).toFixed(2))
      setPan((currentPan) => clampPan(currentPan.x, currentPan.y, next))
      return next
    })
  }

  const handleResetView = () => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return
    setIsDragging(true)
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y
    setPan(clampPan(dragStartRef.current.panX + dx, dragStartRef.current.panY + dy, zoom))
  }

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false)
      dragStartRef.current = null
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
  }

  const estimateStayCost = (hourlyRate: number, dailyMax: number) => {
    const days = Math.floor(durationHours / 24)
    const remainder = durationHours % 24
    return days * dailyMax + Math.min(remainder * hourlyRate, dailyMax)
  }

  return (
    <div className="relative flex h-[480px] sm:h-[560px] lg:h-[640px] w-full flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-[#EDF2F7] shadow-card select-none">
      {/* Top Floating Map Status Bar */}
      <div className="pointer-events-none absolute left-4 right-4 top-4 z-20 flex items-start justify-between gap-2">
        <div className="pointer-events-auto inline-flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3.5 py-2 shadow-sm backdrop-blur-sm">
          <span className="h-2 w-2 rounded-full bg-brand-teal" aria-hidden="true" />
          <span className="text-xs font-semibold text-brand-navy">
            {activeDistrictName ? `${activeDistrictName} Preview` : 'Metro Area Map Preview'}
          </span>
          <span className="text-[11px] text-slate-500 tabular-nums">
            &middot; {listings.length} sample {listings.length === 1 ? 'space' : 'spaces'} &middot;{' '}
            {Math.round(zoom * 100)}%
          </span>
        </div>

        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-sm backdrop-blur-sm">
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => handleZoomChange(0.25)}
            disabled={zoom >= MAX_ZOOM}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-brand-navy transition-colors hover:bg-slate-100 disabled:opacity-35"
            aria-label="Zoom in map"
            title="Zoom in"
          >
            <Plus className="h-4 w-4" />
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => handleZoomChange(-0.25)}
            disabled={zoom <= MIN_ZOOM}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-brand-navy transition-colors hover:bg-slate-100 disabled:opacity-35"
            aria-label="Zoom out map"
            title="Zoom out"
          >
            <Minus className="h-4 w-4" />
          </motion.button>
          <div className="h-px bg-slate-200 mx-1" />
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={handleResetView}
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-brand-teal"
            aria-label="Reset map view"
            title="Reset zoom and position"
          >
            <LocateFixed className="h-4 w-4" />
          </motion.button>
        </div>
      </div>

      {/* Interactive Pan/Zoom Canvas */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={cn(
          'relative h-full w-full overflow-hidden touch-none',
          isDragging ? 'cursor-grabbing' : zoom > 1 ? 'cursor-grab' : 'cursor-default',
        )}
      >
        <div
          className="relative h-full w-full origin-center transition-transform duration-200 ease-out"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transitionDuration: isDragging ? '0ms' : '240ms',
          }}
        >
          {/* Bespoke Stylized Cartography SVG */}
          <svg
            viewBox="0 0 800 640"
            preserveAspectRatio="xMidYMid slice"
            className="h-full w-full"
            aria-hidden="true"
          >
            <rect width="800" height="640" fill="#F1F5F9" />

            {/* Waterfront Bay Inlet */}
            <path
              d="M 540 0 C 590 60, 625 95, 675 135 C 720 170, 755 210, 800 265 L 800 0 Z"
              fill="#D6E6F2"
            />
            <path
              d="M 556 0 C 602 54, 636 88, 686 128 C 728 162, 760 198, 800 248"
              fill="none"
              stroke="#BBD4E7"
              strokeWidth="3"
            />

            {/* Urban Parks */}
            <path
              d="M 90 120 Q 150 95, 210 135 Q 230 190, 170 215 Q 105 210, 90 120 Z"
              fill="#DFECE4"
            />
            <path
              d="M 390 420 Q 465 395, 495 455 Q 485 520, 415 510 Q 375 480, 390 420 Z"
              fill="#DFECE4"
            />
            <rect x="575" y="210" width="96" height="58" rx="18" fill="#E3EFE8" />

            {/* Architectural City Blocks */}
            <g fill="#E6ECF2">
              <rect x="245" y="135" width="95" height="62" rx="8" />
              <rect x="360" y="135" width="115" height="62" rx="8" />
              <rect x="245" y="220" width="105" height="72" rx="8" />
              <rect x="370" y="220" width="120" height="72" rx="8" />
              <rect x="515" y="285" width="100" height="75" rx="8" />
              <rect x="135" y="340" width="120" height="84" rx="8" />
              <rect x="275" y="320" width="100" height="78" rx="8" />
              <rect x="550" y="425" width="135" height="85" rx="10" />
            </g>

            {/* Secondary Street Network */}
            <g stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round">
              <line x1="0" y1="210" x2="640" y2="210" />
              <line x1="0" y1="312" x2="740" y2="312" />
              <line x1="80" y1="418" x2="720" y2="418" />
              <line x1="120" y1="530" x2="780" y2="530" />
              <line x1="230" y1="0" x2="230" y2="640" />
              <line x1="352" y1="0" x2="352" y2="640" />
              <line x1="498" y1="0" x2="498" y2="640" />
              <line x1="635" y1="120" x2="635" y2="640" />
            </g>

            {/* Primary Arterial Boulevards */}
            <g fill="none" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="round">
              <path d="M -20 275 C 180 265, 360 255, 530 270 C 640 280, 725 310, 820 355" />
              <path d="M 415 -20 C 425 180, 415 360, 465 660" />
              <path d="M 160 660 C 210 470, 290 365, 575 170" />
            </g>
            {/* Subtle Animated Route Flow Overlay */}
            <g
              fill="none"
              stroke="#0D9488"
              strokeOpacity="0.32"
              strokeWidth="2"
              strokeDasharray="6 12"
              className="animate-route-flow"
            >
              <path d="M -20 275 C 180 265, 360 255, 530 270 C 640 280, 725 310, 820 355" />
              <path d="M 415 -20 C 425 180, 415 360, 465 660" />
            </g>

            {/* Airport Runway Accent */}
            <g opacity="0.55">
              <line
                x1="620"
                y1="560"
                x2="755"
                y2="490"
                stroke="#CBD5E1"
                strokeWidth="10"
                strokeLinecap="round"
              />
              <line
                x1="620"
                y1="560"
                x2="755"
                y2="490"
                stroke="#FFFFFF"
                strokeWidth="1.5"
                strokeDasharray="8 6"
              />
            </g>

            {/* District Labels */}
            <g
              fill="#64748B"
              fontFamily="Plus Jakarta Sans, Inter, sans-serif"
              fontSize="11"
              fontWeight="700"
              letterSpacing="1.6"
            >
              <text x="372" y="256">DOWNTOWN CORE</text>
              <text x="200" y="198">MIDTOWN EV</text>
              <text x="562" y="168">WATERFRONT</text>
              <text x="122" y="446">CIVIC ARENA</text>
              <text x="385" y="486">MEDICAL CAMPUS</text>
              <text x="572" y="520">AIRPORT EXPRESS</text>
            </g>
          </svg>

          {/* Interactive Price-Pill Markers with Spring Physics & Active Ripple */}
          {listings.map((listing) => {
            const isSelected = listing.id === selectedListing?.id
            const isHovered = listing.id === hoveredId
            const hasEv = listing.amenities.includes('ev_charging')

            return (
              <div
                key={listing.id}
                style={{
                  left: `${listing.mapPos.x}%`,
                  top: `${listing.mapPos.y}%`,
                }}
                className={cn(
                  'absolute -translate-x-1/2 -translate-y-1/2',
                  isSelected ? 'z-30' : isHovered ? 'z-20' : 'z-10',
                )}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-full bg-brand-teal/35 animate-marker-ripple"
                  />
                )}
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.94 }}
                  animate={{ scale: isSelected ? 1.1 : isHovered ? 1.06 : 1 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 24 }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect(listing.id)
                  }}
                  onMouseEnter={() => onHover(listing.id)}
                  onMouseLeave={() => onHover(null)}
                  aria-label={`${listing.name}, sample rate ${formatCurrency(listing.hourlyRate)} per hour`}
                  aria-pressed={isSelected}
                  className={cn(
                    'relative inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold tabular-nums shadow-pin transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                    isSelected
                      ? 'bg-brand-teal text-white ring-4 ring-brand-teal/25'
                      : isHovered
                        ? 'bg-brand-navy text-white'
                        : 'bg-white text-brand-navy border border-slate-200/90 hover:bg-brand-navy hover:text-white',
                  )}
                >
                  {hasEv && (
                    <Zap
                      className={cn(
                        'h-3 w-3 shrink-0',
                        isSelected ? 'text-teal-100' : 'text-brand-teal',
                      )}
                    />
                  )}
                  <span>{formatCurrency(listing.hourlyRate)}/hr</span>
                </motion.button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Animated Bottom Synchronized Listing Card */}
      <AnimatePresence mode="wait">
        {selectedListing && (
          <motion.div
            key={selectedListing.id}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="pointer-events-none absolute bottom-4 left-4 right-4 z-20 flex flex-col gap-2"
          >
            <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 rounded-2xl border border-slate-200/90 bg-white/97 p-3 shadow-card-hover backdrop-blur-md">
              <img
                src={selectedListing.image}
                alt={selectedListing.name}
                className="h-24 sm:h-20 w-full sm:w-28 shrink-0 rounded-xl object-cover"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="teal" className="text-[10px] py-0">
                    Sample Space
                  </Badge>
                  <span className="truncate text-[11px] font-medium text-slate-500">
                    {selectedListing.districtName}
                  </span>
                </div>
                <h4 className="truncate font-heading text-sm font-bold text-brand-navy">
                  {selectedListing.name}
                </h4>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Footprints className="h-3.5 w-3.5 text-brand-teal" />
                    {selectedListing.walkingMinutes} min walk
                  </span>
                  <span className="tabular-nums font-semibold text-brand-navy">
                    Est.{' '}
                    {formatCurrency(
                      estimateStayCost(selectedListing.hourlyRate, selectedListing.dailyMax),
                    )}{' '}
                    for {durationHours}h
                  </span>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="navy"
                onClick={() => onInspect(selectedListing.id)}
                className="group shrink-0"
              >
                Details
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
