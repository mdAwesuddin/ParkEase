import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { getDefaultDateRange } from '@/lib/utils'
import type {
  GeoCoordinates,
  ParkingAmenity,
  SearchOriginMode,
  SortOption,
  VehicleType,
} from '@/types/parking'

export interface SearchState {
  originMode: SearchOriginMode
  destinationQuery: string
  selectedDistrictId: string | null
  startDateTime: string
  endDateTime: string
  vehicleType: VehicleType
  amenityFilters: ParkingAmenity[]
  sortBy: SortOption
  isSearching: boolean
  geoStatus: 'idle' | 'locating' | 'located' | 'denied' | 'unsupported'
  userCoordinates: GeoCoordinates | null
  geoMessage: string | null
  searchCount: number
}

const defaults = getDefaultDateRange()

const initialState: SearchState = {
  originMode: 'destination',
  destinationQuery: '',
  selectedDistrictId: null,
  startDateTime: defaults.start,
  endDateTime: defaults.end,
  vehicleType: 'sedan',
  amenityFilters: [],
  sortBy: 'recommended',
  isSearching: false,
  geoStatus: 'idle',
  userCoordinates: null,
  geoMessage: null,
  searchCount: 0,
}

const searchSlice = createSlice({
  name: 'search',
  initialState,
  reducers: {
    setDestinationQuery(state, action: PayloadAction<string>) {
      state.destinationQuery = action.payload
      state.originMode = 'destination'
      if (!action.payload.trim()) {
        state.selectedDistrictId = null
      }
    },
    selectDestinationPreset(
      state,
      action: PayloadAction<{ label: string; districtId: string | null }>,
    ) {
      state.originMode = 'destination'
      state.destinationQuery = action.payload.label
      state.selectedDistrictId = action.payload.districtId
      state.geoMessage = null
    },
    setDistrictFilter(
      state,
      action: PayloadAction<{ districtId: string | null; label?: string }>,
    ) {
      state.selectedDistrictId = action.payload.districtId
      if (action.payload.label !== undefined) {
        state.destinationQuery = action.payload.label
        state.originMode = 'destination'
      }
    },
    setStartDateTime(state, action: PayloadAction<string>) {
      state.startDateTime = action.payload
    },
    setEndDateTime(state, action: PayloadAction<string>) {
      state.endDateTime = action.payload
    },
    setVehicleType(state, action: PayloadAction<VehicleType>) {
      state.vehicleType = action.payload
    },
    toggleAmenityFilter(state, action: PayloadAction<ParkingAmenity>) {
      const exists = state.amenityFilters.includes(action.payload)
      if (exists) {
        state.amenityFilters = state.amenityFilters.filter((item) => item !== action.payload)
      } else {
        state.amenityFilters.push(action.payload)
      }
    },
    setSortBy(state, action: PayloadAction<SortOption>) {
      state.sortBy = action.payload
    },
    setSearching(state, action: PayloadAction<boolean>) {
      state.isSearching = action.payload
      if (!action.payload) {
        state.searchCount += 1
      }
    },
    startGeolocation(state) {
      state.geoStatus = 'locating'
      state.geoMessage = 'Requesting browser location permission…'
    },
    setGeolocationSuccess(state, action: PayloadAction<GeoCoordinates>) {
      state.originMode = 'current_location'
      state.geoStatus = 'located'
      state.userCoordinates = action.payload
      state.selectedDistrictId = null
      state.destinationQuery = 'Current Location (Demo Metro Area)'
      state.geoMessage = `Browser location detected (${action.payload.lat.toFixed(3)}, ${action.payload.lng.toFixed(3)}) — showing nearby sample listings.`
    },
    setGeolocationError(
      state,
      action: PayloadAction<{ status: 'denied' | 'unsupported'; message: string }>,
    ) {
      state.geoStatus = action.payload.status
      state.geoMessage = action.payload.message
    },
    clearGeoMessage(state) {
      state.geoMessage = null
    },
    resetAllFilters(state) {
      state.originMode = 'destination'
      state.destinationQuery = ''
      state.selectedDistrictId = null
      state.vehicleType = 'sedan'
      state.amenityFilters = []
      state.sortBy = 'recommended'
      state.geoMessage = null
    },
  },
})

export const {
  setDestinationQuery,
  selectDestinationPreset,
  setDistrictFilter,
  setStartDateTime,
  setEndDateTime,
  setVehicleType,
  toggleAmenityFilter,
  setSortBy,
  setSearching,
  startGeolocation,
  setGeolocationSuccess,
  setGeolocationError,
  clearGeoMessage,
  resetAllFilters,
} = searchSlice.actions

export default searchSlice.reducer
