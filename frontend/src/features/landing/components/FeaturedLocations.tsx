import { motion } from 'framer-motion'
import { ArrowRight, MapPin } from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { Reveal, StaggerContainer, StaggerItem } from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { FEATURED_LOCATIONS } from '@/data/mockLocations'
import { setDistrictFilter } from '@/features/search/searchSlice'
import { cn } from '@/lib/utils'

export function FeaturedLocations() {
  const dispatch = useAppDispatch()
  const selectedDistrictId = useAppSelector((state) => state.search.selectedDistrictId)

  const handleSelectDistrict = (districtId: string, searchTerm: string) => {
    const isSame = selectedDistrictId === districtId
    dispatch(
      setDistrictFilter({
        districtId: isSame ? null : districtId,
        label: isSame ? '' : searchTerm,
      }),
    )
    const target = document.getElementById('find-parking')
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <section id="featured-locations" className="py-16 lg:py-20">
      <div className="container space-y-8">
        <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              Featured Parking Districts
            </p>
            <h2 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Explore popular urban parking zones
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Select a sample district below to filter parking listings and center the
              interactive map preview.
            </p>
          </div>
          {selectedDistrictId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => dispatch(setDistrictFilter({ districtId: null, label: '' }))}
            >
              Show All Districts
            </Button>
          )}
        </Reveal>

        <StaggerContainer
          staggerDelay={0.07}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4"
        >
          {FEATURED_LOCATIONS.map((loc) => {
            const isActive = selectedDistrictId === loc.id
            return (
              <StaggerItem key={loc.id} className="h-full">
                <motion.button
                  type="button"
                  whileHover={{ y: -6 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  onClick={() => handleSelectDistrict(loc.id, loc.searchTerm)}
                  className={cn(
                    'group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-white text-left transition-shadow duration-300 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
                    isActive
                      ? 'border-brand-teal ring-2 ring-brand-teal/20 shadow-card-hover'
                      : 'border-slate-200/85 shadow-card',
                  )}
                >
                  <div className="relative h-36 w-full overflow-hidden bg-slate-100">
                    <img
                      src={loc.image}
                      alt={loc.name}
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-110"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-slate-950/15 to-transparent" />
                    <div className="absolute left-3 top-3">
                      <Badge
                        variant={isActive ? 'teal' : 'default'}
                        className={cn(
                          'text-[11px] font-semibold',
                          !isActive && 'bg-slate-950/75 text-white backdrop-blur-sm',
                        )}
                      >
                        {loc.sampleRateRange}
                      </Badge>
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white">
                      <span className="font-heading text-base font-bold leading-tight">
                        {loc.name}
                      </span>
                      <ArrowRight className="h-4 w-4 opacity-85 transition-transform duration-300 group-hover:translate-x-1" />
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                    <p className="text-xs text-slate-600 leading-relaxed">{loc.subtitle}</p>
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0" />
                      <span>{loc.typicalUse}</span>
                    </div>
                  </div>
                </motion.button>
              </StaggerItem>
            )
          })}
        </StaggerContainer>
      </div>
    </section>
  )
}
