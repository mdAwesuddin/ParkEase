import { authApi } from '@/features/auth/authApi'
import type { ApiSuccessEnvelope } from '@/features/auth/authTypes'
import type {
  AmenityItem,
  CreateOrUpdateListingPayload,
  ListingImageDto,
  ListingStatus,
  OwnerListingDto,
  PaginationMeta,
  PublicListingDto,
  PublicSearchParams,
  StatusSummary,
} from './parkingTypes'

export interface OwnerListingsResponse {
  listings: OwnerListingDto[]
  summary: StatusSummary
  pagination: PaginationMeta
}

export interface PublicSearchResponse {
  listings: PublicListingDto[]
  searchCenter: { latitude: number; longitude: number } | null
  resolvedDestination: {
    displayName: string
    latitude: number
    longitude: number
    source: string
  } | null
  radiusMeters: number
  pagination: PaginationMeta
}

export const parkingApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    // Public catalog & discovery
    getAmenities: builder.query<{ amenities: AmenityItem[] }, void>({
      query: () => '/parking/amenities',
      transformResponse: (res: ApiSuccessEnvelope<{ amenities: AmenityItem[] }>) => res.data,
      providesTags: ['Amenities'],
    }),

    searchPublicParking: builder.query<PublicSearchResponse, PublicSearchParams>({
      query: (params) => {
        const searchParams = new URLSearchParams()
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined && value !== '' && value !== false) {
            searchParams.set(key, String(value))
          }
        }
        const qs = searchParams.toString()
        return `/parking/search${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<PublicSearchResponse>) => res.data,
      providesTags: ['PublicListings'],
    }),

    getPublicParkingDetail: builder.query<
      { listing: PublicListingDto },
      { id: string; lat?: number; lng?: number }
    >({
      query: ({ id, lat, lng }) => {
        const qs =
          lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : ''
        return `/parking/${encodeURIComponent(id)}${qs}`
      },
      transformResponse: (res: ApiSuccessEnvelope<{ listing: PublicListingDto }>) => res.data,
      providesTags: (_result, _error, arg) => [{ type: 'PublicListings', id: arg.id }],
    }),

    // Owner listing management
    getOwnerListings: builder.query<
      OwnerListingsResponse,
      { status?: ListingStatus; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg && arg.status) params.set('status', arg.status)
        if (arg && arg.page) params.set('page', String(arg.page))
        if (arg && arg.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/owners/parking-listings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerListingsResponse>) => res.data,
      providesTags: ['OwnerListings'],
    }),

    getOwnerListingById: builder.query<{ listing: OwnerListingDto }, string>({
      query: (id) => `/owners/parking-listings/${encodeURIComponent(id)}`,
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      providesTags: (_result, _error, id) => [{ type: 'OwnerListings', id }],
    }),

    createOwnerListing: builder.mutation<
      { listing: OwnerListingDto },
      CreateOrUpdateListingPayload
    >({
      query: (body) => ({
        url: '/owners/parking-listings',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: ['OwnerListings', 'AdminListings'],
    }),

    updateOwnerListing: builder.mutation<
      { listing: OwnerListingDto },
      { id: string; body: Partial<CreateOrUpdateListingPayload> }
    >({
      query: ({ id, body }) => ({
        url: `/owners/parking-listings/${encodeURIComponent(id)}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'OwnerListings',
        { type: 'OwnerListings', id: arg.id },
        'AdminListings',
        'PublicListings',
      ],
    }),

    deleteOwnerListing: builder.mutation<{ message: string }, string>({
      query: (id) => ({
        url: `/owners/parking-listings/${encodeURIComponent(id)}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ message: string }>) => res.data,
      invalidatesTags: ['OwnerListings', 'AdminListings'],
    }),

    submitOwnerListing: builder.mutation<{ listing: OwnerListingDto }, string>({
      query: (id) => ({
        url: `/owners/parking-listings/${encodeURIComponent(id)}/submit`,
        method: 'POST',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: (_result, _error, id) => [
        'OwnerListings',
        { type: 'OwnerListings', id },
        'AdminListings',
      ],
    }),

    uploadListingImage: builder.mutation<
      { image: ListingImageDto },
      { listingId: string; file: File; altText?: string }
    >({
      query: ({ listingId, file, altText }) => {
        const formData = new FormData()
        formData.append('image', file)
        if (altText) formData.append('altText', altText)
        return {
          url: `/owners/parking-listings/${encodeURIComponent(listingId)}/images`,
          method: 'POST',
          body: formData,
        }
      },
      transformResponse: (res: ApiSuccessEnvelope<{ image: ListingImageDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'OwnerListings',
        { type: 'OwnerListings', id: arg.listingId },
      ],
    }),

    deleteListingImage: builder.mutation<
      { message: string },
      { listingId: string; imageId: string }
    >({
      query: ({ listingId, imageId }) => ({
        url: `/owners/parking-listings/${encodeURIComponent(listingId)}/images/${encodeURIComponent(imageId)}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ message: string }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'OwnerListings',
        { type: 'OwnerListings', id: arg.listingId },
      ],
    }),

    setPrimaryListingImage: builder.mutation<
      { image: ListingImageDto },
      { listingId: string; imageId: string }
    >({
      query: ({ listingId, imageId }) => ({
        url: `/owners/parking-listings/${encodeURIComponent(listingId)}/images/${encodeURIComponent(imageId)}/primary`,
        method: 'PATCH',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ image: ListingImageDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'OwnerListings',
        { type: 'OwnerListings', id: arg.listingId },
      ],
    }),

    reorderListingImages: builder.mutation<
      { images: ListingImageDto[] },
      { listingId: string; imageIds: string[] }
    >({
      query: ({ listingId, imageIds }) => ({
        url: `/owners/parking-listings/${encodeURIComponent(listingId)}/images/reorder`,
        method: 'PATCH',
        body: { imageIds },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ images: ListingImageDto[] }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'OwnerListings',
        { type: 'OwnerListings', id: arg.listingId },
      ],
    }),

    // Admin moderation endpoints
    getAdminListings: builder.query<
      OwnerListingsResponse,
      { status?: ListingStatus; search?: string; page?: number; limit?: number } | void
    >({
      query: (arg) => {
        const params = new URLSearchParams()
        if (arg?.status) params.set('status', arg.status)
        if (arg?.search) params.set('search', arg.search)
        if (arg?.page) params.set('page', String(arg.page))
        if (arg?.limit) params.set('limit', String(arg.limit))
        const qs = params.toString()
        return `/admin/parking-listings${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<OwnerListingsResponse>) => res.data,
      providesTags: ['AdminListings'],
    }),

    getAdminListingDetail: builder.query<{ listing: OwnerListingDto }, string>({
      query: (id) => `/admin/parking-listings/${encodeURIComponent(id)}`,
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      providesTags: (_result, _error, id) => [{ type: 'AdminListings', id }],
    }),

    approveAdminListing: builder.mutation<
      { listing: OwnerListingDto },
      { id: string; note?: string }
    >({
      query: ({ id, note }) => ({
        url: `/admin/parking-listings/${encodeURIComponent(id)}/approve`,
        method: 'POST',
        body: note ? { note } : {},
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'AdminListings',
        { type: 'AdminListings', id: arg.id },
        'PublicListings',
        'OwnerListings',
      ],
    }),

    rejectAdminListing: builder.mutation<
      { listing: OwnerListingDto },
      { id: string; reason: string }
    >({
      query: ({ id, reason }) => ({
        url: `/admin/parking-listings/${encodeURIComponent(id)}/reject`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'AdminListings',
        { type: 'AdminListings', id: arg.id },
        'PublicListings',
        'OwnerListings',
      ],
    }),

    suspendAdminListing: builder.mutation<
      { listing: OwnerListingDto },
      { id: string; reason: string }
    >({
      query: ({ id, reason }) => ({
        url: `/admin/parking-listings/${encodeURIComponent(id)}/suspend`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ listing: OwnerListingDto }>) => res.data,
      invalidatesTags: (_result, _error, arg) => [
        'AdminListings',
        { type: 'AdminListings', id: arg.id },
        'PublicListings',
        'OwnerListings',
      ],
    }),
  }),
})

export const {
  useGetAmenitiesQuery,
  useSearchPublicParkingQuery,
  useGetPublicParkingDetailQuery,
  useGetOwnerListingsQuery,
  useGetOwnerListingByIdQuery,
  useCreateOwnerListingMutation,
  useUpdateOwnerListingMutation,
  useDeleteOwnerListingMutation,
  useSubmitOwnerListingMutation,
  useUploadListingImageMutation,
  useDeleteListingImageMutation,
  useSetPrimaryListingImageMutation,
  useReorderListingImagesMutation,
  useGetAdminListingsQuery,
  useGetAdminListingDetailQuery,
  useApproveAdminListingMutation,
  useRejectAdminListingMutation,
  useSuspendAdminListingMutation,
} = parkingApi
