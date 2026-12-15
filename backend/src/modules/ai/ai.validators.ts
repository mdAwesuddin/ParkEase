import {
  AIFeatureType,
  AIFeedbackKind,
  ParkingCategory,
  SupportTicketCategory,
  SupportTicketPriority,
  VehicleType,
} from '@prisma/client'
import { z } from 'zod'
import { PARKING_AMENITY_CATALOG } from '../parking/amenities.catalog.js'

export const VALID_AMENITY_CODES = new Set<string>(
  PARKING_AMENITY_CATALOG.map((item) => item.code),
)

const isoDateTimeOptional = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'Must be a valid ISO-8601 timestamp.',
  })
  .nullable()
  .optional()

// ============================================================================
// HTTP Request Schemas
// ============================================================================

export const nlSearchInterpretBodySchema = z.object({
  query: z.string().trim().min(2, 'Search query must be at least 2 characters.').max(600),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(50).optional(),
})

export const nlSearchExecuteBodySchema = nlSearchInterpretBodySchema.extend({
  page: z.coerce.number().int().min(1).max(20).optional().default(1),
  limit: z.coerce.number().int().min(1).max(30).optional().default(15),
  overrides: z
    .object({
      vehicleType: z.nativeEnum(VehicleType).nullable().optional(),
      category: z.nativeEnum(ParkingCategory).nullable().optional(),
      maxBudgetPaise: z.coerce.number().int().min(100).max(50_000_000).nullable().optional(),
      amenities: z.array(z.string().trim().max(48)).max(10).optional(),
      startTime: isoDateTimeOptional,
      endTime: isoDateTimeOptional,
      sortBy: z.enum(['nearest', 'price_asc', 'price_desc']).optional(),
    })
    .optional(),
})

export const recommendationsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  destination: z.string().trim().max(200).optional(),
  city: z.string().trim().max(120).optional(),
  radiusKm: z.coerce.number().min(0.5).max(50).optional().default(15),
  vehicleType: z.nativeEnum(VehicleType).optional(),
  category: z.nativeEnum(ParkingCategory).optional(),
  amenities: z.string().trim().max(300).optional(),
  maxHourlyBudgetPaise: z.coerce.number().int().min(100).max(5_000_000).optional(),
  startTime: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid startTime')
    .optional(),
  endTime: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid endTime')
    .optional(),
  usePersonalization: z
    .union([z.boolean(), z.string()])
    .transform((v) => v !== false && v !== 'false')
    .optional()
    .default(true),
  limit: z.coerce.number().int().min(1).max(20).optional().default(8),
})

export const recommendationFeedbackBodySchema = z.object({
  listingId: z.string().uuid('Valid listingId is required.'),
  feature: z.nativeEnum(AIFeatureType).optional().default(AIFeatureType.RECOMMENDATIONS),
  feedbackKind: z.nativeEnum(AIFeedbackKind),
  rankPosition: z.coerce.number().int().min(1).max(100).optional(),
  scoreSnapshot: z.coerce.number().int().min(0).max(100).optional(),
  reason: z.string().trim().max(500).optional(),
})

export const updateCustomerAIPreferencesSchema = z.object({
  personalizationEnabled: z.boolean().optional(),
  preferredVehicleType: z.nativeEnum(VehicleType).nullable().optional(),
  preferredCategory: z.nativeEnum(ParkingCategory).nullable().optional(),
  preferredAmenities: z
    .array(z.string().trim().max(48))
    .max(10)
    .refine((items) => items.every((c) => VALID_AMENITY_CODES.has(c)), {
      message: 'One or more amenity codes are invalid.',
    })
    .optional(),
  preferredCity: z.string().trim().max(120).nullable().optional(),
  maxHourlyBudgetPaise: z.coerce.number().int().min(100).max(5_000_000).nullable().optional(),
})

export const assistantMessageBodySchema = z.object({
  message: z.string().trim().min(2, 'Message must be at least 2 characters.').max(2000),
  conversationId: z.string().uuid().optional(),
  contextType: z
    .enum(['PARKING_ASSISTANT', 'SUPPORT_ASSISTANT'])
    .optional()
    .default('PARKING_ASSISTANT'),
  latitude: z.coerce.number().min(-90).max(90).optional(),
  longitude: z.coerce.number().min(-180).max(180).optional(),
  listingId: z.string().uuid().optional(),
  bookingId: z.string().uuid().optional(),
})

export const assistantEscalateBodySchema = z.object({
  category: z.nativeEnum(SupportTicketCategory).default(SupportTicketCategory.OTHER),
  priority: z.nativeEnum(SupportTicketPriority).optional().default(SupportTicketPriority.MEDIUM),
  subject: z.string().trim().min(4).max(200),
  userMessage: z.string().trim().min(10).max(4000),
  bookingId: z.string().uuid().optional(),
  includeConversationSummary: z.boolean().optional().default(false),
})

export const assistantFlagMessageSchema = z.object({
  reason: z.string().trim().min(3).max(500),
})

export const listingWriterInputSchema = z.object({
  title: z.string().trim().max(180).optional().default(''),
  category: z.nativeEnum(ParkingCategory),
  city: z.string().trim().min(1).max(120),
  addressLine1: z.string().trim().max(240).optional().default(''),
  landmark: z.string().trim().max(180).optional().default(''),
  capacities: z
    .array(
      z.object({
        vehicleType: z.nativeEnum(VehicleType),
        totalCapacity: z.coerce.number().int().min(1).max(10000),
        maxHeightCm: z.coerce.number().int().min(100).max(600).nullable().optional(),
      }),
    )
    .min(1, 'At least one vehicle capacity is required.'),
  amenityCodes: z
    .array(z.string().trim().max(48))
    .max(15)
    .refine((items) => items.every((c) => VALID_AMENITY_CODES.has(c)), {
      message: 'One or more amenity codes are invalid.',
    })
    .optional()
    .default([]),
  operatingHoursSummary: z.string().trim().max(300).optional().default(''),
  hourlyRateInr: z.coerce.number().min(1).max(100000).optional(),
  dailyRateInr: z.coerce.number().min(1).max(1000000).optional(),
  currency: z.string().trim().length(3).optional().default('INR'),
  paymentPolicy: z.enum(['UPFRONT', 'AFTER_PARKING', 'BOTH']).optional(),
  rules: z.string().trim().max(1000).optional().default(''),
  entranceInstructions: z.string().trim().max(500).optional().default(''),
  existingDescription: z.string().trim().max(3000).optional().default(''),
  tone: z.enum(['PROFESSIONAL', 'FRIENDLY', 'CONCISE']).optional().default('PROFESSIONAL'),
})

export const ownerInsightsQuerySchema = z.object({
  listingId: z.string().uuid().optional(),
  days: z.coerce.number().int().min(7).max(365).optional().default(30),
})

export const ownerDemandForecastQuerySchema = z.object({
  listingId: z.string().uuid().optional(),
  horizonDays: z.coerce.number().int().min(3).max(30).optional().default(7),
})

export const ownerPricingRecommendationQuerySchema = z.object({
  listingId: z.string().uuid().optional(),
})

export const acceptPricingRecommendationBodySchema = z.object({
  appliedHourlyRatePaise: z.coerce
    .number()
    .int()
    .min(100, 'Hourly rate must be at least ₹1.00 (100 paise).')
    .max(10_000_000, 'Hourly rate exceeds permitted maximum.')
    .optional(),
  note: z.string().trim().max(400).optional(),
})

export const dismissPricingRecommendationBodySchema = z.object({
  reason: z.string().trim().max(400).optional(),
})

export const adminAIInsightsQuerySchema = z.object({
  dateFrom: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateFrom must be YYYY-MM-DD')
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateTo must be YYYY-MM-DD')
    .optional(),
  category: z
    .enum(['ALL', 'BOOKINGS', 'PAYMENTS', 'TRUST_OPS', 'SUPPORT', 'LISTINGS'])
    .optional()
    .default('ALL'),
  export: z.enum(['json', 'csv']).optional(),
})

export const adminAIUsageQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).optional().default(14),
  feature: z.nativeEnum(AIFeatureType).optional(),
})

export const adminUpdateAISettingsBodySchema = z.object({
  aiEnabled: z.boolean().optional(),
  enabledFeatures: z.record(z.nativeEnum(AIFeatureType), z.boolean()).optional(),
  dailyGlobalRequestLimit: z.coerce.number().int().min(1).max(1_000_000).optional(),
  dailyPerUserRequestLimit: z.coerce.number().int().min(1).max(10_000).optional(),
  maxInputChars: z.coerce.number().int().min(100).max(10_000).optional(),
  maxOutputTokens: z.coerce.number().int().min(64).max(4096).optional(),
  requestTimeoutMs: z.coerce.number().int().min(1000).max(60_000).optional(),
  cacheEnabled: z.boolean().optional(),
  cacheTtlSeconds: z.coerce.number().int().min(10).max(3600).optional(),
  personalizationEnabled: z.boolean().optional(),
  conversationRetentionDays: z.coerce.number().int().min(1).max(365).optional(),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters.').max(500),
})

export const adminAnomalyScanBodySchema = z.object({
  windowDays: z.coerce.number().int().min(7).max(90).optional().default(30),
  includeAiRanking: z.boolean().optional().default(true),
})

// ============================================================================
// Strict Structured Output Schemas for LLM Responses (Zero Trust Validation)
// ============================================================================

export const llmSearchIntentOutputSchema = z.object({
  locationQuery: z.string().trim().max(160).nullable().optional().default(null),
  useCurrentLocation: z.boolean().optional().default(false),
  vehicleType: z.nativeEnum(VehicleType).nullable().optional().default(null),
  category: z.nativeEnum(ParkingCategory).nullable().optional().default(null),
  amenities: z
    .array(z.string().trim().max(48))
    .max(10)
    .optional()
    .default([])
    .transform((items) => items.filter((code) => VALID_AMENITY_CODES.has(code))),
  securityPreferences: z.array(z.string().trim().max(60)).max(6).optional().default([]),
  startTimeIso: z.string().trim().max(64).nullable().optional().default(null),
  endTimeIso: z.string().trim().max(64).nullable().optional().default(null),
  durationMinutes: z.number().int().min(15).max(10080).nullable().optional().default(null),
  maxBudgetInr: z.number().min(1).max(500000).nullable().optional().default(null),
  maxHourlyRateInr: z.number().min(1).max(50000).nullable().optional().default(null),
  availabilityRequired: z.boolean().optional().default(false),
  sortBy: z.enum(['nearest', 'price_asc', 'price_desc']).optional().default('nearest'),
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']).optional().default('MEDIUM'),
  interpretationSummary: z.string().trim().max(320).optional().default(''),
  ambiguities: z.array(z.string().trim().max(160)).max(5).optional().default([]),
})

export const llmListingWriterOutputSchema = z.object({
  titleSuggestions: z.array(z.string().trim().min(4).max(140)).min(1).max(5),
  description: z.string().trim().min(20).max(2000),
  highlights: z.array(z.string().trim().min(3).max(140)).min(1).max(8),
  shortSummary: z.string().trim().min(10).max(320),
})

export const llmInsightSummaryOutputSchema = z.object({
  summary: z.string().trim().min(15).max(2000),
  highlights: z.array(z.string().trim().min(5).max(240)).min(1).max(8),
})

export const llmAnomalyRankOutputSchema = z.object({
  rankedAnomalies: z
    .array(
      z.object({
        flagKey: z.string().trim().min(1).max(120),
        priorityRank: z.number().int().min(1).max(100),
        advisoryNote: z.string().trim().min(5).max(300),
      }),
    )
    .max(30),
})
