import { configureStore } from '@reduxjs/toolkit'
import listingsReducer from '@/features/listings/listingsSlice'
import searchReducer from '@/features/search/searchSlice'

export const store = configureStore({
  reducer: {
    search: searchReducer,
    listings: listingsReducer,
  },
})

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
