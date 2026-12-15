import type {
  AIFeatureType,
  AIProviderType,
  ParkingCategory,
  Role,
  VehicleType,
} from '@prisma/client'

export type AIProviderName = 'gemini' | 'openai' | 'openai_compatible' | 'disabled'

export type AIFeatureToggleMap = Record<AIFeatureType, boolean>

export const ALL_AI_FEATURES: readonly AIFeatureType[] = [
  'NL_SEARCH',
  'RECOMMENDATIONS',
  'PARKING_ASSISTANT',
  'SUPPORT_ASSISTANT',
  'LISTING_WRITER',
  'OWNER_INSIGHTS',
  'DEMAND_FORECAST',
  'PRICING_RECOMMENDATION',
  'ADMIN_INSIGHTS',
  'ANOMALY_DETECTION',
] as const

export interface EffectiveAISettings {
  aiEnabled: boolean
  provider: AIProviderName
  model: string
  lightweightModel: string
  enabledFeatures: AIFeatureToggleMap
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

export interface AIGenerateRequest {
  systemPrompt: string
  userPrompt: string
  model?: string
  maxOutputTokens: number
  temperature?: number
  responseFormat: 'text' | 'json'
  timeoutMs: number
}

export interface AIGenerateResult {
  text: string
  provider: AIProviderType
  model: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
  durationMs: number
}

export interface AIProvider {
  readonly name: AIProviderName
  readonly providerType: AIProviderType
  isConfigured(): boolean
  getDefaultModel(): string
  getLightweightModel(): string
  generate(request: AIGenerateRequest): Promise<AIGenerateResult>
}

export interface AIExecutionContext {
  feature: AIFeatureType
  userId?: string | null
  userRole?: Role | null
  useLightweightModel?: boolean
  cacheKey?: string | null
  bypassCache?: boolean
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

export interface RecommendedListingResult {
  listing: Record<string, unknown>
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

export interface AssistantGroundingRef {
  type: 'LISTING' | 'BOOKING' | 'POLICY' | 'PRICING' | 'SUPPORT'
  id: string
  label: string
}

export interface AssistantResponsePayload {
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

export interface ListingWriterOutput {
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
