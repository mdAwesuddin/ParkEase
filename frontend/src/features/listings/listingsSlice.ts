import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { ParkingListing } from '@/types/parking'

export interface ListingsState {
  items: ParkingListing[]
  selectedListingId: string | null
  hoveredListingId: string | null
  quickViewListingId: string | null
}

const initialState: ListingsState = {
  items: [],
  selectedListingId: null,
  hoveredListingId: null,
  quickViewListingId: null,
}

const listingsSlice = createSlice({
  name: 'listings',
  initialState,
  reducers: {
    setSelectedListingId(state, action: PayloadAction<string | null>) {
      state.selectedListingId = action.payload
    },
    setHoveredListingId(state, action: PayloadAction<string | null>) {
      state.hoveredListingId = action.payload
    },
    openQuickView(state, action: PayloadAction<string>) {
      state.quickViewListingId = action.payload
      state.selectedListingId = action.payload
    },
    closeQuickView(state) {
      state.quickViewListingId = null
    },
  },
})

export const {
  setSelectedListingId,
  setHoveredListingId,
  openQuickView,
  closeQuickView,
} = listingsSlice.actions

export default listingsSlice.reducer
