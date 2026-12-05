import type { ParkingListing } from '@/types/parking'

/**
 * Modular map adapter interface.
 * Phase 1 renders StylizedCityMap (zero external API keys).
 * Phase 2 can drop in LeafletCityMap (Leaflet + OpenStreetMap + PostGIS)
 * implementing this exact interface without modifying parent state.
 */
export interface ParkingMapProps {
  listings: ParkingListing[]
  selectedId: string | null
  hoveredId: string | null
  activeDistrictName?: string | null
  durationHours: number
  onSelect: (id: string) => void
  onHover: (id: string | null) => void
  onInspect: (id: string) => void
}
