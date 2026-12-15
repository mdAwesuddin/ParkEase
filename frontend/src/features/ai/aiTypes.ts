import type {
  ListingVehicleType as VehicleType,
  ParkingCategory,
  PublicListingDto as PublicParkingListing,
} from '@/features/parking/parkingTypes'

export type AIFeatureType =
  | 'NL_SEARCH'
  | 'RECOMMENDATIONS'
  | 'PARKING_ASSISTANT'
  | 'SUPPORT_ASSISTANT'
  | 'LISTING_WRITER'
  | 'OWNER_INSIGHTS'
  | 'DEMAND_FORECAST'
  | 'PRICING_RECOMMENDATION'
  | 'ADMIN_INSIGHTS'
  | 'ANOMALY_DETECTION'

export type AIFeedbackKind =
  | 'HELPFUL'
  | 'NOT_HELPFUL'
  | 'INACCURATE'
  | 'INAPPROPRIATE'
  | 'CLICKED'
  | 'BOOKED'
  | 'DISMISSED'

export interface AIStatusResponse {
  aiEnabled: boolean
  providerConfigured: boolean
  providerName: string
  personalizationEnabled: boolean
  enabledFeatures: Record<AIFeatureType, boolean>
  maxInputChars: number
}

export interface InterpretedParkingSearch {
  originalQuery: string
  location: {
    query: string | null
    useCurrentLocation: boolean
    latitude: number | null
    longitude: number | null
  }
  vehicleType: VehicleType | null
  category: ParkingCategory | null
  amenities: string[]
  securityPreferences: string[]
  startTime: string | null
  endTime: string | null
  durationMinutes: number | null
  maxBudgetPaise: number | null
  maxHourlyRatePaise: number | null
  availabilityRequired: boolean
  sortBy: 'nearest' | 'price_asc' | 'price_desc'
  confidence: 'HIGH' | 'MEDIUM' | 'LOW'
  interpretationSummary: string
  aiEnhanced: boolean
  fallbackUsed: boolean
  providerUsed: string
  ambiguities: string[]
}

export interface SmartSearchListing extends PublicParkingListing {
  liveAvailability?: {
    checked: boolean
    available: boolean | null
    remainingCapacity: number | null
    reason?: string
  }
  liveQuote?: {
    totalAmountPaise: number
    formattedTotal: string
    strategy: string
    currency: string
  } | null
}

export interface SmartSearchResponse {
  interpreted: InterpretedParkingSearch
  appliedFilters: {
    destination: string | null
    vehicleType: VehicleType | null
    category: ParkingCategory | null
    amenities: string[]
    maxBudgetPaise: number | null
    maxHourlyRatePaise: number | null
    startTime: string | null
    endTime: string | null
    sortBy: 'nearest' | 'price_asc' | 'price_desc'
  }
  listings: SmartSearchListing[]
  searchCenter: { latitude: number; longitude: number } | null
  resolvedDestination: { displayName: string; latitude: number; longitude: number } | null
  radiusMeters: number
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    returned: number
  }
  authoritativeNotice: string
}

export interface RecommendationScoreBreakdown {
  totalScore: number
  distanceScore: number
  priceScore: number
  availabilityScore: number
  amenityScore: number
  vehicleCompatibilityScore: number
  operatingHoursScore: number
  qualityScore: number
  preferenceBonus: number
}

export interface RecommendedListingItem {
  listing: PublicParkingListing
  rankPosition: number
  score: number
  scoreBreakdown: RecommendationScoreBreakdown
  explanations: string[]
  availabilityChecked: boolean
  available: boolean | null
  estimatedTotalPaise: number | null
  estimatedTotalFormatted: string | null
  personalizationApplied: boolean
}

export interface RecommendationsResponse {
  recommendations: RecommendedListingItem[]
  personalization: {
    active: boolean
    reason: string
    historicalBookingCount: number
  }
  rankingMethodology: string
}

export interface CustomerAIPreferences {
  globalPersonalizationEnabled: boolean
  personalizationEnabled: boolean
  preferredVehicleType: VehicleType | null
  preferredCategory: ParkingCategory | null
  preferredAmenities: string[]
  preferredCity: string | null
  maxHourlyBudgetPaise: number | null
  recentSearchCount: number
  clearedAt: string | null
  updatedAt: string | null
}

export interface AssistantGroundingRef {
  type: 'LISTING' | 'BOOKING' | 'POLICY' | 'PRICING' | 'SUPPORT'
  id: string
  label: string
}

export interface AssistantMessageResponse {
  conversationId: string | null
  messageId: string | null
  reply: string
  groundingRefs: AssistantGroundingRef[]
  suggestedFollowUps: string[]
  recommendedListings: Array<{
    id: string
    title: string
    city: string
    startingHourlyRate: number | null
    currency: string
    distanceMeters: number | null
  }>
  escalationRecommended: boolean
  escalationReason: string | null
  aiEnhanced: boolean
  fallbackUsed: boolean
  providerUsed: string
  disclaimer: string
}

export interface AIConversationSummary {
  id: string
  contextType: string
  title: string
  messageCount: number
  escalatedTicketId: string | null
  createdAt: string
  updatedAt: string
  expiresAt: string
}

export interface AIConversationDetail {
  id: string
  contextType: string
  title: string
  escalatedTicketId: string | null
  createdAt: string
  updatedAt: string
  messages: Array<{
    id: string
    role: 'USER' | 'ASSISTANT' | 'SYSTEM'
    content: string
    groundingRefs: AssistantGroundingRef[]
    providerUsed: string | null
    fallbackUsed: boolean
    flaggedIncorrect: boolean
    createdAt: string
  }>
}

export interface ListingWriterDraft {
  titleSuggestions: string[]
  description: string
  highlights: string[]
  shortSummary: string
  aiEnhanced: boolean
  fallbackUsed: boolean
  providerUsed: string
  groundingVerified: boolean
  disclaimer: string
}

export interface OwnerInsightsResponse {
  windowDays: number
  insufficientData: boolean
  insufficientDataMessage: string | null
  listingsCount: number
  listings?: Array<{ id: string; title: string; city: string; status: string }>
  metrics: {
    totalBookings: number
    completedBookings: number
    activeOrConfirmedBookings: number
    cancelledBookings: number
    noShowBookings: number
    cancellationRatePct: number
    noShowRatePct: number
    averageDurationMinutes: number
    totalConfiguredBays: number
    bookedBayHours: number
    occupancyRatePct: number
    revenue: {
      currency: string
      grossCapturedPaise: number
      grossCapturedFormatted: string
      netEarningsPaise: number
      netEarningsFormatted: string
      commissionPaise: number
      refundDeductionsPaise: number
      pendingUncollectedObligationsPaise: number
      pendingUncollectedFormatted: string
      sourceOfTruth: string
    }
    vehicleTypes: Array<{ vehicleType: string; count: number }>
    bookingsByDayOfWeek: Array<{ day: string; dayIndex: number; bookings: number }>
    peakHours: Array<{ hourUtc: number; label: string; bookings: number }>
    paymentPolicyDistribution: Array<{ paymentMode: string; count: number }>
  } | null
  summary: string
  insights: string[]
  aiEnhanced: boolean
  providerUsed: string
  disclaimer?: string
}

export interface OwnerDemandForecast {
  id?: string
  insufficientData: boolean
  reason: string | null
  periodStart: string
  periodEnd: string
  horizonDays: number
  generatedAt: string
  methodology?: string
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT'
  backtestMae: number | null
  historicalStats: {
    distinctDaysWithBookings?: number
    observedSpanDays?: number
    totalBookings: number
    nonCancelledBookings: number
    historicalCancellationRatePct?: number
    averageDailyBookings?: number
  }
  dailyForecast: Array<{
    date: string
    dayOfWeek: string
    expectedBookings: number
    lowerBound: number
    upperBound: number
    demandLevel: 'HIGH' | 'MODERATE' | 'LOW' | 'CLOSED'
  }>
  vehicleTypeDemand: Array<{
    vehicleType: string
    historicalBookings: number
    sharePct: number
  }>
  weekdayVsWeekend?: {
    weekdayAverage: number
    weekendAverage: number
    strongerSegment: 'WEEKEND' | 'WEEKDAY' | 'BALANCED'
  }
  disclaimer: string
}

export interface PricingRecommendationItem {
  id: string
  listingId: string
  listingTitle: string
  city: string
  listingStatus: string
  vehicleType: VehicleType | null
  currency: string
  currentHourlyRatePaise: number
  currentHourlyRateFormatted: string
  suggestedMinHourlyPaise: number
  suggestedMaxHourlyPaise: number
  suggestedTargetHourlyPaise: number
  suggestedRangeFormatted: string
  comparableCount: number
  comparableMedianPaise: number | null
  historicalBookings30d: number
  estimatedOccupancy30dPct: number
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW'
  factors: string[]
  considerations: string[]
  status: 'SUGGESTED' | 'ACCEPTED' | 'DISMISSED' | 'EXPIRED'
  expiresAt: string
}

export interface OwnerPricingRecommendationsResponse {
  recommendations: PricingRecommendationItem[]
  pricingHistory: Array<{
    id: string
    listingId: string
    listingTitle: string
    vehicleType: VehicleType | null
    previousHourlyRatePaise: number | null
    newHourlyRatePaise: number
    source: string
    note: string | null
    createdAt: string
  }>
  disclaimer: string
}

export interface AdminOperationalInsightsResponse {
  id: string
  period: { from: string; to: string }
  category: string
  metrics: {
    bookings: {
      total: number
      completed: number
      cancelled: number
      noShow: number
      cancellationRatePct: number
    }
    payments: {
      totalAttempts: number
      captured: number
      failed: number
      failureRatePct: number
      refundsInitiated: number
      reconciliationExceptions: number
    }
    marketplaceQueues: {
      pendingOwnerVerifications: number
      ownerInfoRequested: number
      pendingListingReviews: number
      suspendedListings: number
    }
    supportAndTrust: {
      openSupportTickets: number
      openDisputes: number
      openAbuseReports: number
      activeRiskFlags: number
      topSupportCategories: Array<{ category: string; count: number }>
      topReportCategories: Array<{ category: string; count: number }>
      riskSignalsInPeriod: Array<{ signalType: string; count: number }>
    }
  }
  summary: string
  highlights: string[]
  aiEnhanced: boolean
  fallbackUsed: boolean
  providerUsed: string
  relatedQueues: Array<{ label: string; path: string; count: number }>
  disclaimer: string
  generatedAt: string
}

export interface AdminAISettings {
  aiEnabled: boolean
  provider: string
  model: string
  lightweightModel: string
  enabledFeatures: Record<AIFeatureType, boolean>
  dailyGlobalRequestLimit: number
  dailyPerUserRequestLimit: number
  maxInputChars: number
  maxOutputTokens: number
  requestTimeoutMs: number
  maxRetries: number
  cacheEnabled: boolean
  cacheTtlSeconds: number
  personalizationEnabled: boolean
  conversationRetentionDays: number
  apiKeyConfigured: boolean
}

export interface AdminAIUsageResponse {
  windowDays: number
  settings: AdminAISettings
  totals: {
    totalRequests: number
    providerCalls: number
    todayProviderCalls: number
    dailyGlobalLimit: number
    cachedHits: number
    cacheHitRatePct: number
    fallbackCount: number
    failedCount: number
    successRatePct: number
    totalPromptTokens: number
    totalCompletionTokens: number
    totalTokens: number
    estimatedCostUsd: number
    averageDurationMs: number
  }
  byFeature: Array<{
    feature: string
    requests: number
    cached: number
    fallbacks: number
    failures: number
    totalTokens: number
    estimatedCostUsdMicros: number
  }>
  byProvider: Array<{
    provider: string
    model: string
    requests: number
    totalTokens: number
    estimatedCostUsdMicros: number
  }>
  recentEvents: Array<{
    id: string
    feature: string
    provider: string
    model: string
    totalTokens: number
    estimatedCostUsd: number
    durationMs: number
    success: boolean
    cached: boolean
    fallbackUsed: boolean
    errorCode: string | null
    createdAt: string
  }>
}

export interface AdminAnomalyScanResponse {
  windowDays: number
  flagsDetectedOrUpdated: number
  detectedFlags: Array<{
    id: string
    flagKey: string
    entityType: string
    signalType: string
    severity: string
    score: number
    summary: string
    layer: string
  }>
  aiPrioritization: Array<{
    flagKey: string
    priorityRank: number
    advisoryNote: string
  }>
  aiEnhanced: boolean
  advisoryNotice: string
}
