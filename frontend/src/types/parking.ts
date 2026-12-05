export type VehicleType = 'compact' | 'sedan' | 'suv' | 'ev' | 'motorcycle'

export type ParkingAmenity =
  | 'covered'
  | 'ev_charging'
  | 'security_24_7'
  | 'accessible'
  | 'contactless_entry'

export type SortOption = 'recommended' | 'price_asc' | 'price_desc' | 'distance'

export type SearchOriginMode = 'destination' | 'current_location'

export interface GeoCoordinates {
  lat: number
  lng: number
}

export interface StylizedMapPosition {
  /** Horizontal percentage (0-100) on the stylized city map canvas */
  x: number
  /** Vertical percentage (0-100) on the stylized city map canvas */
  y: number
}

export interface ParkingListing {
  id: string
  name: string
  districtId: string
  districtName: string
  address: string
  landmarkNote: string
  hourlyRate: number
  dailyMax: number
  distanceMiles: number
  walkingMinutes: number
  clearanceHeight: string
  spaceCategory: 'Covered Garage' | 'EV Charging Hub' | 'Airport Deck' | 'Courtyard Lot' | 'Arena Structure'
  hostType: 'Commercial Operator' | 'Mixed-Use Property' | 'Private Deck Partner'
  accessMethod: string
  image: string
  vehicleTypes: VehicleType[]
  amenities: ParkingAmenity[]
  coordinates: GeoCoordinates
  mapPos: StylizedMapPosition
  highlights: string[]
  description: string
  isDemoData: true
}

export interface FeaturedLocation {
  id: string
  name: string
  subtitle: string
  sampleRateRange: string
  typicalUse: string
  image: string
  focusPosition: StylizedMapPosition
  searchTerm: string
}

export interface DestinationSuggestion {
  id: string
  label: string
  category: 'District' | 'Transit' | 'Venue' | 'Campus'
  districtId: string
  subtitle: string
}

export interface IllustrativeScenario {
  id: string
  role: 'driver' | 'owner'
  personaTitle: string
  contextLabel: string
  scenarioQuote: string
  keyNeed: string
}

export interface FaqEntry {
  id: string
  audience: 'drivers' | 'owners'
  question: string
  answer: string
}
