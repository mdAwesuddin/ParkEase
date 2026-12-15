import { authApi } from '@/features/auth/authApi'
import type { ApiSuccessEnvelope } from '@/features/auth/authTypes'
import type {
  ListingVehicleType as VehicleType,
  ParkingCategory,
} from '@/features/parking/parkingTypes'
import type {
  AIConversationDetail,
  AIConversationSummary,
  AIFeatureType,
  AIFeedbackKind,
  AIStatusResponse,
  AdminAISettings,
  AdminAIUsageResponse,
  AdminAnomalyScanResponse,
  AdminOperationalInsightsResponse,
  AssistantMessageResponse,
  CustomerAIPreferences,
  InterpretedParkingSearch,
  ListingWriterDraft,
  OwnerDemandForecast,
  OwnerInsightsResponse,
  OwnerPricingRecommendationsResponse,
  RecommendationsResponse,
  SmartSearchResponse,
} from './aiTypes'

export const aiApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    getAIStatus: builder.query<AIStatusResponse, void>({
      query: () => '/ai/status',
      transformResponse: (res: ApiSuccessEnvelope<AIStatusResponse>) => res.data,
      providesTags: ['AIStatus'],
    }),

    interpretNaturalLanguageSearch: builder.mutation<
      { interpreted: InterpretedParkingSearch },
      { query: string; latitude?: number; longitude?: number; radiusKm?: number }
    >({
      query: (body) => ({
        url: '/ai/search/interpret',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ interpreted: InterpretedParkingSearch }>) =>
        res.data,
    }),

    executeSmartParkingSearch: builder.mutation<
      SmartSearchResponse,
      {
        query: string
        latitude?: number
        longitude?: number
        radiusKm?: number
        page?: number
        limit?: number
      }
    >({
      query: (body) => ({
        url: '/ai/search',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<SmartSearchResponse>) => res.data,
    }),

    getParkingRecommendations: builder.query<
      RecommendationsResponse,
      {
        lat?: number
        lng?: number
        destination?: string
        city?: string
        radiusKm?: number
        vehicleType?: VehicleType
        category?: ParkingCategory
        amenities?: string
        maxHourlyBudgetPaise?: number
        startTime?: string
        endTime?: string
        usePersonalization?: boolean
        limit?: number
      }
    >({
      query: (params) => ({
        url: '/ai/recommendations',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<RecommendationsResponse>) => res.data,
      providesTags: ['AIRecommendations'],
    }),

    submitRecommendationFeedback: builder.mutation<
      { feedback: { id: string; listingId: string; feedbackKind: AIFeedbackKind } },
      {
        listingId: string
        feature?: AIFeatureType
        feedbackKind: AIFeedbackKind
        rankPosition?: number
        scoreSnapshot?: number
        reason?: string
      }
    >({
      query: (body) => ({
        url: '/ai/recommendations/feedback',
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          feedback: { id: string; listingId: string; feedbackKind: AIFeedbackKind }
        }>,
      ) => res.data,
    }),

    getCustomerAIPreferences: builder.query<CustomerAIPreferences, void>({
      query: () => '/ai/preferences',
      transformResponse: (res: ApiSuccessEnvelope<{ preferences: CustomerAIPreferences }>) =>
        res.data.preferences,
      providesTags: ['AIPreferences'],
    }),

    updateCustomerAIPreferences: builder.mutation<
      CustomerAIPreferences,
      {
        personalizationEnabled?: boolean
        preferredVehicleType?: VehicleType | null
        preferredCategory?: ParkingCategory | null
        preferredAmenities?: string[]
        preferredCity?: string | null
        maxHourlyBudgetPaise?: number | null
      }
    >({
      query: (body) => ({
        url: '/ai/preferences',
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ preferences: CustomerAIPreferences }>) =>
        res.data.preferences,
      invalidatesTags: ['AIPreferences', 'AIRecommendations'],
    }),

    clearCustomerAIPreferences: builder.mutation<CustomerAIPreferences, void>({
      query: () => ({
        url: '/ai/preferences',
        method: 'DELETE',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ preferences: CustomerAIPreferences }>) =>
        res.data.preferences,
      invalidatesTags: ['AIPreferences', 'AIRecommendations'],
    }),

    sendAssistantMessage: builder.mutation<
      AssistantMessageResponse,
      {
        message: string
        conversationId?: string
        contextType?: 'PARKING_ASSISTANT' | 'SUPPORT_ASSISTANT'
        latitude?: number
        longitude?: number
        listingId?: string
        bookingId?: string
      }
    >({
      query: (body) => ({
        url: '/ai/assistant/message',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<AssistantMessageResponse>) => res.data,
      invalidatesTags: ['AIConversations'],
    }),

    listAssistantConversations: builder.query<AIConversationSummary[], void>({
      query: () => '/ai/assistant/conversations',
      transformResponse: (res: ApiSuccessEnvelope<{ conversations: AIConversationSummary[] }>) =>
        res.data.conversations,
      providesTags: ['AIConversations'],
    }),

    getAssistantConversation: builder.query<AIConversationDetail, string>({
      query: (id) => `/ai/assistant/conversations/${id}`,
      transformResponse: (res: ApiSuccessEnvelope<{ conversation: AIConversationDetail }>) =>
        res.data.conversation,
      providesTags: ['AIConversations'],
    }),

    deleteAssistantConversation: builder.mutation<{ deleted: boolean; id: string }, string>({
      query: (id) => ({
        url: `/ai/assistant/conversations/${id}`,
        method: 'DELETE',
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ deleted: boolean; id: string }>) => res.data,
      invalidatesTags: ['AIConversations'],
    }),

    escalateAssistantConversation: builder.mutation<
      { conversationId: string; ticket: { id: string; ticketReference: string; subject: string } },
      {
        conversationId: string
        category: string
        priority?: string
        subject: string
        userMessage: string
        bookingId?: string
        includeConversationSummary?: boolean
      }
    >({
      query: ({ conversationId, ...body }) => ({
        url: `/ai/assistant/conversations/${conversationId}/escalate`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          conversationId: string
          ticket: { id: string; ticketReference: string; subject: string }
        }>,
      ) => res.data,
      invalidatesTags: ['AIConversations', 'SupportTickets'],
    }),

    flagAssistantMessage: builder.mutation<
      { message: { id: string; flaggedIncorrect: boolean } },
      { messageId: string; reason: string }
    >({
      query: ({ messageId, reason }) => ({
        url: `/ai/assistant/messages/${messageId}/flag`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{ message: { id: string; flaggedIncorrect: boolean } }>,
      ) => res.data,
      invalidatesTags: ['AIConversations'],
    }),

    generateListingDescription: builder.mutation<ListingWriterDraft, Record<string, unknown>>({
      query: (body) => ({
        url: '/ai/listings/generate-description',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ draft: ListingWriterDraft }>) => res.data.draft,
    }),

    improveListingDescription: builder.mutation<ListingWriterDraft, Record<string, unknown>>({
      query: (body) => ({
        url: '/ai/listings/improve-description',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ draft: ListingWriterDraft }>) => res.data.draft,
    }),

    getOwnerInsights: builder.query<OwnerInsightsResponse, { listingId?: string; days?: number }>({
      query: (params) => ({
        url: '/owners/insights',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<OwnerInsightsResponse>) => res.data,
      providesTags: ['OwnerInsights'],
    }),

    getOwnerDemandForecast: builder.query<
      OwnerDemandForecast,
      { listingId?: string; horizonDays?: number }
    >({
      query: (params) => ({
        url: '/owners/insights/demand',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ forecast: OwnerDemandForecast }>) =>
        res.data.forecast,
      providesTags: ['OwnerDemandForecast'],
    }),

    getOwnerPricingRecommendations: builder.query<
      OwnerPricingRecommendationsResponse,
      { listingId?: string }
    >({
      query: (params) => ({
        url: '/owners/insights/pricing-recommendations',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<OwnerPricingRecommendationsResponse>) => res.data,
      providesTags: ['OwnerPricingRecs'],
    }),

    acceptPricingRecommendation: builder.mutation<
      {
        recommendationId: string
        listingId: string
        newHourlyRatePaise: number
        newHourlyRateFormatted: string
      },
      { id: string; appliedHourlyRatePaise?: number; note?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `/owners/insights/pricing-recommendations/${id}/accept`,
        method: 'POST',
        body,
      }),
      transformResponse: (
        res: ApiSuccessEnvelope<{
          recommendationId: string
          listingId: string
          newHourlyRatePaise: number
          newHourlyRateFormatted: string
        }>,
      ) => res.data,
      invalidatesTags: ['OwnerPricingRecs', 'OwnerListings'],
    }),

    dismissPricingRecommendation: builder.mutation<
      { id: string; status: string },
      { id: string; reason?: string }
    >({
      query: ({ id, reason }) => ({
        url: `/owners/insights/pricing-recommendations/${id}/dismiss`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ id: string; status: string }>) => res.data,
      invalidatesTags: ['OwnerPricingRecs'],
    }),

    getAdminOperationalInsights: builder.query<
      AdminOperationalInsightsResponse,
      { dateFrom?: string; dateTo?: string; category?: string }
    >({
      query: (params) => ({
        url: '/admin/operational-insights',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<AdminOperationalInsightsResponse>) => res.data,
      providesTags: ['AdminAIInsights'],
    }),

    getAdminAIUsage: builder.query<
      AdminAIUsageResponse,
      { days?: number; feature?: AIFeatureType }
    >({
      query: (params) => ({
        url: '/admin/ai-usage',
        params,
      }),
      transformResponse: (res: ApiSuccessEnvelope<AdminAIUsageResponse>) => res.data,
      providesTags: ['AdminAIUsage'],
    }),

    getAdminAISettings: builder.query<AdminAISettings, void>({
      query: () => '/admin/ai-settings',
      transformResponse: (res: ApiSuccessEnvelope<{ settings: AdminAISettings }>) =>
        res.data.settings,
      providesTags: ['AdminAISettings'],
    }),

    updateAdminAISettings: builder.mutation<
      AdminAISettings,
      Partial<{
        aiEnabled: boolean
        enabledFeatures: Record<AIFeatureType, boolean>
        dailyGlobalRequestLimit: number
        dailyPerUserRequestLimit: number
        maxInputChars: number
        maxOutputTokens: number
        requestTimeoutMs: number
        cacheEnabled: boolean
        cacheTtlSeconds: number
        personalizationEnabled: boolean
        conversationRetentionDays: number
      }> & { reason: string }
    >({
      query: (body) => ({
        url: '/admin/ai-settings',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ settings: AdminAISettings }>) =>
        res.data.settings,
      invalidatesTags: ['AdminAISettings', 'AdminAIUsage', 'AIStatus', 'AdminAuditLogs'],
    }),

    runAdminAnomalyScan: builder.mutation<
      AdminAnomalyScanResponse,
      { windowDays?: number; includeAiRanking?: boolean }
    >({
      query: (body) => ({
        url: '/admin/anomalies/scan',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<AdminAnomalyScanResponse>) => res.data,
      invalidatesTags: ['AdminRiskFlags', 'AdminAuditLogs', 'AdminAIInsights'],
    }),
  }),
})

export const {
  useGetAIStatusQuery,
  useInterpretNaturalLanguageSearchMutation,
  useExecuteSmartParkingSearchMutation,
  useGetParkingRecommendationsQuery,
  useSubmitRecommendationFeedbackMutation,
  useGetCustomerAIPreferencesQuery,
  useUpdateCustomerAIPreferencesMutation,
  useClearCustomerAIPreferencesMutation,
  useSendAssistantMessageMutation,
  useListAssistantConversationsQuery,
  useGetAssistantConversationQuery,
  useDeleteAssistantConversationMutation,
  useEscalateAssistantConversationMutation,
  useFlagAssistantMessageMutation,
  useGenerateListingDescriptionMutation,
  useImproveListingDescriptionMutation,
  useGetOwnerInsightsQuery,
  useGetOwnerDemandForecastQuery,
  useGetOwnerPricingRecommendationsQuery,
  useAcceptPricingRecommendationMutation,
  useDismissPricingRecommendationMutation,
  useGetAdminOperationalInsightsQuery,
  useGetAdminAIUsageQuery,
  useGetAdminAISettingsQuery,
  useUpdateAdminAISettingsMutation,
  useRunAdminAnomalyScanMutation,
} = aiApi
