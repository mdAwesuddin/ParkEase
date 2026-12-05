import { createSelector } from '@reduxjs/toolkit'
import type { RootState } from '@/app/store'
import type { ParkingListing } from '@/types/parking'

const selectAllListings = (state: RootState) => state.listings.items
const selectSearchState = (state: RootState) => state.search

export const selectFilteredListings = createSelector(
  [selectAllListings, selectSearchState],
  (items, search): ParkingListing[] => {
    const query = search.destinationQuery.trim().toLowerCase()
    const isCurrentLocationLabel = search.originMode === 'current_location'

    const filtered = items.filter((item) => {
      if (!item.vehicleTypes.includes(search.vehicleType)) {
        return false
      }

      if (search.amenityFilters.length > 0) {
        const hasAllAmenities = search.amenityFilters.every((amenity) =>
          item.amenities.includes(amenity),
        )
        if (!hasAllAmenities) return false
      }

      if (search.selectedDistrictId) {
        return item.districtId === search.selectedDistrictId
      }

      if (query && !isCurrentLocationLabel) {
        const searchable = [
          item.name,
          item.districtName,
          item.address,
          item.landmarkNote,
          item.spaceCategory,
        ]
          .join(' ')
          .toLowerCase()
        return searchable.includes(query)
      }

      return true
    })

    const sorted = [...filtered]
    switch (search.sortBy) {
      case 'price_asc':
        sorted.sort((a, b) => a.hourlyRate - b.hourlyRate)
        break
      case 'price_desc':
        sorted.sort((a, b) => b.hourlyRate - a.hourlyRate)
        break
      case 'distance':
        sorted.sort((a, b) => a.distanceMiles - b.distanceMiles)
        break
      case 'recommended':
      default:
        break
    }

    return sorted
  },
)
