import {
  AIFeatureType,
  ParkingCategory,
  VehicleType,
  type PrismaClient,
  type Role,
} from '@prisma/client'
import type { AvailabilityService } from '../bookings/availability.service.js'
import {
  BookingPricingService,
  decimalToPaise,
  formatPaise,
} from '../bookings/pricing.service.js'
import type { ParkingDiscoveryService } from '../parking/parkingDiscovery.service.js'
import { AIRequestValidator } from './ai.guardrails.js'
import type { AIPromptService } from './ai.prompts.js'
import type { AIService } from './ai.service.js'
import type { InterpretedParkingSearch } from './ai.types.js'
import { VALID_AMENITY_CODES, llmSearchIntentOutputSchema } from './ai.validators.js'

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  twenty: 20,
}

/**
 * Deterministic fallback NLP parser for natural-language parking search queries.
 * Guarantees graceful, accurate intent extraction when AI is disabled, timed out,
 * or returns invalid output.
 */
export function parseNaturalLanguageQueryDeterministic(
  rawQuery: string,
  coords?: { latitude?: number; longitude?: number },
  now = new Date(),
): Omit<InterpretedParkingSearch, 'aiEnhanced' | 'fallbackUsed' | 'providerUsed'> {
  const query = rawQuery.trim()
  const lower = query.toLowerCase()
  const ambiguities: string[] = []

  // Vehicle type extraction
  let vehicleType: VehicleType | null = null
  if (/\b(two[\s-]?wheeler|2[\s-]?wheeler|bike|scooter|motorcycle|moped)\b/i.test(query)) {
    vehicleType = VehicleType.TWO_WHEELER
  } else if (/\b(ev|electric\s+vehicle|electric\s+car)\b/i.test(query)) {
    vehicleType = VehicleType.EV
  } else if (/\b(suv|4x4|crossover|mpv)\b/i.test(query)) {
    vehicleType = VehicleType.SUV
  } else if (/\b(hatchback|compact\s+car)\b/i.test(query)) {
    vehicleType = VehicleType.HATCHBACK
  } else if (/\b(commercial|truck|van|tempo|bus|lorry)\b/i.test(query)) {
    vehicleType = VehicleType.COMMERCIAL
  } else if (/\b(car|sedan|four[\s-]?wheeler|4[\s-]?wheeler)\b/i.test(query)) {
    vehicleType = VehicleType.SEDAN
  }

  // Category & amenities extraction
  let category: ParkingCategory | null = null
  const amenities = new Set<string>()
  const securityPreferences: string[] = []

  if (/\b(covered|indoor|shaded|roofed|garage)\b/i.test(query)) {
    amenities.add('COVERED_PARKING')
    if (/\bgarage\b/i.test(query)) {
      category = ParkingCategory.COVERED_GARAGE
    }
  }
  if (/\b(open\s+lot|open\s+parking|outdoor)\b/i.test(query)) {
    amenities.add('OPEN_PARKING')
    category = category ?? ParkingCategory.OPEN_LOT
  }
  if (/\b(basement|underground)\b/i.test(query)) {
    category = ParkingCategory.BASEMENT
    amenities.add('COVERED_PARKING')
  }
  if (/\b(multi[\s-]?level|multilevel)\b/i.test(query)) {
    category = ParkingCategory.MULTI_LEVEL
  }
  if (/\b(valet)\b/i.test(query)) {
    amenities.add('VALET_PARKING')
    category = category ?? ParkingCategory.VALET_HUB
  }
  if (/\b(ev\s+charg\w*|charging\s+station|ev\s+hub|electric\s+charg\w*)\b/i.test(query)) {
    amenities.add('EV_CHARGING')
    if (!vehicleType) {
      vehicleType = VehicleType.EV
    }
  }
  if (/\b(cctv|camera|surveillance)\b/i.test(query)) {
    amenities.add('CCTV')
    securityPreferences.push('CCTV')
  }
  if (/\b(security\s+guard|guarded|secure|manned|safe)\b/i.test(query)) {
    if (/\b(guard|manned)\b/i.test(query)) {
      amenities.add('SECURITY_GUARD')
      securityPreferences.push('SECURITY_GUARD')
    } else if (!amenities.has('CCTV')) {
      amenities.add('CCTV')
      securityPreferences.push('CCTV')
    }
  }
  if (/\b(24[\s/-]?7|24[\s-]?hour|24\s*hours?|round\s+the\s+clock|all[\s-]?night|overnight)\b/i.test(query)) {
    amenities.add('ACCESS_24_7')
  }
  if (/\b(wheelchair|accessible|disabled\s+access)\b/i.test(query)) {
    amenities.add('WHEELCHAIR_ACCESSIBLE')
  }
  if (/\b(well[\s-]?lit|lighting|bright)\b/i.test(query)) {
    amenities.add('LIGHTING')
  }
  if (/\b(washroom|restroom|toilet)\b/i.test(query)) {
    amenities.add('WASHROOM')
  }

  // Duration extraction (e.g., "for 3 hours", "for three hours", "for 90 minutes", "for 2 days")
  let durationMinutes: number | null = null
  const hourDigitMatch = query.match(/\b(?:for\s+)?(\d{1,3})\s*(?:hours?|hrs?|h)\b/i)
  const hourWordMatch = query.match(
    /\b(?:for\s+)?(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*(?:hours?|hrs?)\b/i,
  )
  const minMatch = query.match(/\b(?:for\s+)?(\d{2,4})\s*(?:minutes?|mins?)\b/i)
  const dayMatch = query.match(/\b(?:for\s+)?(\d{1,2})\s*(?:days?)\b/i)

  if (hourDigitMatch) {
    durationMinutes = Math.min(10080, Number.parseInt(hourDigitMatch[1], 10) * 60)
  } else if (hourWordMatch) {
    const num = NUMBER_WORDS[hourWordMatch[1].toLowerCase()] ?? 2
    durationMinutes = num * 60
  } else if (minMatch) {
    durationMinutes = Math.min(10080, Math.max(15, Number.parseInt(minMatch[1], 10)))
  } else if (dayMatch) {
    durationMinutes = Math.min(10080, Number.parseInt(dayMatch[1], 10) * 1440)
  }

  // Start / end time extraction ("tomorrow morning", "tonight", "today evening", "now")
  let startDate: Date | null = null
  if (/\btomorrow\s+morning\b/i.test(query)) {
    startDate = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    startDate.setUTCHours(3, 30, 0, 0) // 09:00 IST
  } else if (/\btomorrow\s+afternoon\b/i.test(query)) {
    startDate = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    startDate.setUTCHours(8, 30, 0, 0) // 14:00 IST
  } else if (/\btomorrow\s+evening\b/i.test(query)) {
    startDate = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    startDate.setUTCHours(12, 30, 0, 0) // 18:00 IST
  } else if (/\btomorrow\b/i.test(query)) {
    startDate = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    startDate.setUTCHours(4, 30, 0, 0) // 10:00 IST
  } else if (/\b(tonight|overnight)\b/i.test(query)) {
    startDate = new Date(now.getTime() + 60 * 60 * 1000)
    if (!durationMinutes) durationMinutes = 480
  } else if (/\b(now|right\s+now|immediately|today)\b/i.test(query) || durationMinutes !== null) {
    startDate = new Date(now.getTime() + 15 * 60 * 1000)
  }

  const resolvedDuration = durationMinutes ?? (startDate ? 120 : null)
  const endDate =
    startDate && resolvedDuration
      ? new Date(startDate.getTime() + resolvedDuration * 60_000)
      : null

  // Budget extraction (e.g., "under ₹200", "under Rs 150", "below 100 per hour", "max 500")
  let maxBudgetPaise: number | null = null
  let maxHourlyRatePaise: number | null = null
  let sortBy: 'nearest' | 'price_asc' | 'price_desc' = 'nearest'

  const hourlyBudgetMatch = query.match(
    /\b(?:under|below|max|within|less\s+than|up\s+to)\s*(?:₹|rs\.?|inr)?\s*(\d{1,5})\s*(?:\/|\s*per\s*)(?:hr|hour)\b/i,
  )
  const totalBudgetMatch = query.match(
    /\b(?:under|below|max|within|budget\s+of|less\s+than|up\s+to)\s*(?:₹|rs\.?|inr)?\s*(\d{1,6})\b/i,
  )

  if (hourlyBudgetMatch) {
    maxHourlyRatePaise = Number.parseInt(hourlyBudgetMatch[1], 10) * 100
    sortBy = 'price_asc'
  } else if (totalBudgetMatch) {
    const inr = Number.parseInt(totalBudgetMatch[1], 10)
    maxBudgetPaise = inr * 100
    if (resolvedDuration && resolvedDuration >= 60) {
      maxHourlyRatePaise = Math.max(100, Math.round((maxBudgetPaise / resolvedDuration) * 60))
    } else {
      maxHourlyRatePaise = maxBudgetPaise
    }
    sortBy = 'price_asc'
  }

  if (/\b(affordable|cheap|budget|low[\s-]?cost|economical|cheapest|lowest\s+price)\b/i.test(query)) {
    sortBy = 'price_asc'
  }

  // Location extraction
  const useCurrentLocation = /\b(near\s+me|near\s+my\s+(?:current\s+)?location|nearby|around\s+me|closest\s+to\s+me)\b/i.test(
    query,
  )
  let locationQuery: string | null = null

  if (!useCurrentLocation) {
    const locMatch = query.match(
      /\b(?:near|in|at|around|close\s+to|by)\s+([A-Za-z0-9][A-Za-z0-9\s,'-]{1,60}?)(?=\s+(?:for|with|under|below|below|tomorrow|today|tonight|at\s+\d|from|on|within|costing|max|having|offering|that)\b|[?.!]|$)/i,
    )
    if (locMatch?.[1]) {
      const candidate = locMatch[1]
        .replace(/\b(my\s+current\s+location|my\s+location|me|a\s+restaurant)\b/gi, '')
        .trim()
      if (candidate.length >= 2) {
        locationQuery = candidate
      }
    }
  }

  if (useCurrentLocation && (coords?.latitude === undefined || coords?.longitude === undefined)) {
    ambiguities.push('Current location requested, but GPS coordinates were not supplied.')
  }
  if (!useCurrentLocation && !locationQuery && coords?.latitude === undefined) {
    ambiguities.push('No specific location detected; showing approved listings across available areas.')
  }

  const summaryParts: string[] = []
  if (vehicleType) summaryParts.push(vehicleType.replace('_', ' '))
  if (category) summaryParts.push(category.replace(/_/g, ' ').toLowerCase())
  if (amenities.size > 0) summaryParts.push(`with ${Array.from(amenities).join(', ')}`)
  if (locationQuery) summaryParts.push(`near ${locationQuery}`)
  else if (useCurrentLocation) summaryParts.push('near your current location')
  if (resolvedDuration) summaryParts.push(`for ${Math.round(resolvedDuration / 60 * 10) / 10}h`)
  if (maxHourlyRatePaise) summaryParts.push(`up to ${formatPaise(maxHourlyRatePaise)}/hr`)
  else if (sortBy === 'price_asc') summaryParts.push('sorted by lowest price')

  const confidence: 'HIGH' | 'MEDIUM' | 'LOW' =
    (locationQuery || useCurrentLocation) && (vehicleType || amenities.size > 0)
      ? 'HIGH'
      : locationQuery || vehicleType || amenities.size > 0 || maxBudgetPaise !== null
        ? 'MEDIUM'
        : 'LOW'

  return {
    originalQuery: query,
    location: {
      query: locationQuery,
      useCurrentLocation,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
    },
    vehicleType,
    category,
    amenities: Array.from(amenities).filter((code) => VALID_AMENITY_CODES.has(code)),
    securityPreferences,
    startTime: startDate ? startDate.toISOString() : null,
    endTime: endDate ? endDate.toISOString() : null,
    durationMinutes: resolvedDuration,
    maxBudgetPaise,
    maxHourlyRatePaise,
    availabilityRequired: Boolean(
      startDate || /\b(available|open\s+now|free\s+slot|book\s+now)\b/i.test(lower),
    ),
    sortBy,
    confidence,
    interpretationSummary:
      summaryParts.length > 0
        ? `Searching for ${summaryParts.join(' ')}`
        : 'Searching approved Parqorbit parking listings',
    ambiguities,
  }
}

export class AIParkingSearchService {
  private readonly prisma: PrismaClient
  private readonly aiService: AIService
  private readonly promptService: AIPromptService
  private readonly discoveryService: ParkingDiscoveryService
  private readonly availabilityService: AvailabilityService
  private readonly pricingService: BookingPricingService

  constructor(deps: {
    prisma: PrismaClient
    aiService: AIService
    promptService: AIPromptService
    discoveryService: ParkingDiscoveryService
    availabilityService: AvailabilityService
    pricingService: BookingPricingService
  }) {
    this.prisma = deps.prisma
    this.aiService = deps.aiService
    this.promptService = deps.promptService
    this.discoveryService = deps.discoveryService
    this.availabilityService = deps.availabilityService
    this.pricingService = deps.pricingService
  }

  async interpretQuery(params: {
    query: string
    latitude?: number
    longitude?: number
    userId?: string | null
    userRole?: Role | null
  }): Promise<InterpretedParkingSearch> {
    const settings = await this.aiService.getEffectiveSettings()
    const cleanQuery = AIRequestValidator.validateTextInput(
      params.query,
      Math.min(600, settings.maxInputChars),
      'query',
    )

    const injectionCheck = this.aiService.guardrails.detectPromptInjection(cleanQuery)
    const deterministic = parseNaturalLanguageQueryDeterministic(cleanQuery, {
      latitude: params.latitude,
      longitude: params.longitude,
    })

    // Never send suspected prompt-injection strings to external AI providers; handle deterministically
    if (injectionCheck.flagged) {
      return {
        ...deterministic,
        aiEnhanced: false,
        fallbackUsed: true,
        providerUsed: 'deterministic-guardrail',
        ambiguities: [
          ...deterministic.ambiguities,
          'Query contained restricted instruction patterns; parsed safely with local filter rules.',
        ],
      }
    }

    const now = new Date()
    const systemPrompt = this.promptService.buildNLSearchSystemPrompt(now.toISOString())
    const userPrompt = [
      'Parse the following customer parking search request into structured search filters.',
      this.aiService.guardrails.wrapUntrustedBlock('QUERY', cleanQuery, 600),
      `User supplied GPS coordinates: ${
        params.latitude !== undefined && params.longitude !== undefined ? 'yes' : 'no'
      }`,
    ].join('\n')

    const result = await this.aiService.generateStructuredWithFallback({
      context: {
        feature: AIFeatureType.NL_SEARCH,
        userId: params.userId,
        userRole: params.userRole,
        useLightweightModel: true,
        cacheKey: JSON.stringify({
          q: cleanQuery.toLowerCase(),
          hasCoords: params.latitude !== undefined && params.longitude !== undefined,
        }),
      },
      systemPrompt,
      userPrompt,
      schema: llmSearchIntentOutputSchema,
      fallback: () => ({
        locationQuery: deterministic.location.query,
        useCurrentLocation: deterministic.location.useCurrentLocation,
        vehicleType: deterministic.vehicleType,
        category: deterministic.category,
        amenities: deterministic.amenities,
        securityPreferences: deterministic.securityPreferences,
        startTimeIso: deterministic.startTime,
        endTimeIso: deterministic.endTime,
        durationMinutes: deterministic.durationMinutes,
        maxBudgetInr:
          deterministic.maxBudgetPaise !== null ? deterministic.maxBudgetPaise / 100 : null,
        maxHourlyRateInr:
          deterministic.maxHourlyRatePaise !== null ? deterministic.maxHourlyRatePaise / 100 : null,
        availabilityRequired: deterministic.availabilityRequired,
        sortBy: deterministic.sortBy,
        confidence: deterministic.confidence,
        interpretationSummary: deterministic.interpretationSummary,
        ambiguities: deterministic.ambiguities,
      }),
    })

    const extracted = result.data
    const validStart =
      extracted.startTimeIso && !Number.isNaN(Date.parse(extracted.startTimeIso))
        ? new Date(extracted.startTimeIso)
        : null
    let validEnd =
      extracted.endTimeIso && !Number.isNaN(Date.parse(extracted.endTimeIso))
        ? new Date(extracted.endTimeIso)
        : null
    if (validStart && !validEnd && extracted.durationMinutes) {
      validEnd = new Date(validStart.getTime() + extracted.durationMinutes * 60_000)
    }

    const maxBudgetPaise =
      extracted.maxBudgetInr !== null ? Math.round(extracted.maxBudgetInr * 100) : null
    const maxHourlyRatePaise =
      extracted.maxHourlyRateInr !== null
        ? Math.round(extracted.maxHourlyRateInr * 100)
        : maxBudgetPaise !== null && extracted.durationMinutes && extracted.durationMinutes >= 60
          ? Math.max(100, Math.round((maxBudgetPaise / extracted.durationMinutes) * 60))
          : maxBudgetPaise

    return {
      originalQuery: cleanQuery,
      location: {
        query: extracted.locationQuery ?? null,
        useCurrentLocation: extracted.useCurrentLocation,
        latitude: params.latitude ?? null,
        longitude: params.longitude ?? null,
      },
      vehicleType: extracted.vehicleType ?? null,
      category: extracted.category ?? null,
      amenities: extracted.amenities,
      securityPreferences: extracted.securityPreferences,
      startTime: validStart ? validStart.toISOString() : null,
      endTime: validEnd ? validEnd.toISOString() : null,
      durationMinutes: extracted.durationMinutes ?? null,
      maxBudgetPaise,
      maxHourlyRatePaise,
      availabilityRequired: extracted.availabilityRequired,
      sortBy: extracted.sortBy,
      confidence: extracted.confidence,
      interpretationSummary:
        extracted.interpretationSummary || deterministic.interpretationSummary,
      aiEnhanced: result.aiEnhanced,
      fallbackUsed: result.fallbackUsed,
      providerUsed: result.providerUsed,
      ambiguities: extracted.ambiguities,
    }
  }

  /**
   * End-to-end Natural-Language Search:
   * 1. Interprets intent (AI or deterministic fallback)
   * 2. Applies any explicit user overrides
   * 3. Queries real PostgreSQL + PostGIS via ParkingDiscoveryService
   * 4. Validates real booking availability & calculates integer-paise quotes when a window is specified
   * 5. Records sanitized query for authenticated customer personalization (only if opted in)
   */
  async executeSmartSearch(params: {
    query: string
    latitude?: number
    longitude?: number
    radiusKm?: number
    page: number
    limit: number
    overrides?: {
      vehicleType?: VehicleType | null
      category?: ParkingCategory | null
      maxBudgetPaise?: number | null
      amenities?: string[]
      startTime?: string | null
      endTime?: string | null
      sortBy?: 'nearest' | 'price_asc' | 'price_desc'
    }
    userId?: string | null
    userRole?: Role | null
  }) {
    const interpreted = await this.interpretQuery({
      query: params.query,
      latitude: params.latitude,
      longitude: params.longitude,
      userId: params.userId,
      userRole: params.userRole,
    })

    const effectiveVehicleType =
      params.overrides?.vehicleType !== undefined
        ? params.overrides.vehicleType
        : interpreted.vehicleType
    const effectiveCategory =
      params.overrides?.category !== undefined ? params.overrides.category : interpreted.category
    const rawAmenities =
      params.overrides?.amenities !== undefined
        ? params.overrides.amenities.filter((c) => VALID_AMENITY_CODES.has(c))
        : interpreted.amenities

    // Avoid over-filtering when both a structural category and its redundant amenity tag are extracted
    const effectiveAmenities = rawAmenities.filter((code) => {
      if (
        code === 'COVERED_PARKING' &&
        (effectiveCategory === ParkingCategory.COVERED_GARAGE ||
          effectiveCategory === ParkingCategory.BASEMENT ||
          effectiveCategory === ParkingCategory.MULTI_LEVEL)
      ) {
        return false
      }
      if (code === 'OPEN_PARKING' && effectiveCategory === ParkingCategory.OPEN_LOT) {
        return false
      }
      if (code === 'VALET_PARKING' && effectiveCategory === ParkingCategory.VALET_HUB) {
        return false
      }
      return true
    })

    const effectiveSortBy = params.overrides?.sortBy ?? interpreted.sortBy
    const effectiveMaxBudgetPaise =
      params.overrides?.maxBudgetPaise !== undefined
        ? params.overrides.maxBudgetPaise
        : interpreted.maxBudgetPaise
    const effectiveMaxHourlyInr =
      interpreted.maxHourlyRatePaise !== null
        ? Math.ceil(interpreted.maxHourlyRatePaise / 100)
        : effectiveMaxBudgetPaise !== null
          ? Math.ceil(effectiveMaxBudgetPaise / 100)
          : undefined

    const startTimeIso =
      params.overrides?.startTime !== undefined ? params.overrides.startTime : interpreted.startTime
    const endTimeIso =
      params.overrides?.endTime !== undefined ? params.overrides.endTime : interpreted.endTime

    const baseSearchParams = {
      lat:
        interpreted.location.useCurrentLocation || !interpreted.location.query
          ? params.latitude
          : undefined,
      lng:
        interpreted.location.useCurrentLocation || !interpreted.location.query
          ? params.longitude
          : undefined,
      destination: interpreted.location.query ?? undefined,
      radiusKm: params.radiusKm ?? 15,
      vehicleType: effectiveVehicleType ?? undefined,
      category: effectiveCategory ?? undefined,
      amenities: effectiveAmenities.length > 0 ? effectiveAmenities.join(',') : undefined,
      maxPrice: effectiveMaxHourlyInr,
      sortBy: effectiveSortBy,
      page: params.page,
      limit: params.limit,
    }

    // Authoritative PostgreSQL + PostGIS discovery query
    let discovery = await this.discoveryService.searchPublicListings(baseSearchParams)

    // If user asked for covered/open/valet via amenity tag and 0 listings matched, also check
    // matching structural categories (e.g., COVERED_GARAGE listings without redundant COVERED_PARKING chip)
    if (discovery.listings.length === 0 && !effectiveCategory) {
      if (effectiveAmenities.includes('COVERED_PARKING')) {
        const remaining = effectiveAmenities.filter((c) => c !== 'COVERED_PARKING')
        discovery = await this.discoveryService.searchPublicListings({
          ...baseSearchParams,
          category: ParkingCategory.COVERED_GARAGE,
          amenities: remaining.length > 0 ? remaining.join(',') : undefined,
        })
      } else if (effectiveAmenities.includes('OPEN_PARKING')) {
        const remaining = effectiveAmenities.filter((c) => c !== 'OPEN_PARKING')
        discovery = await this.discoveryService.searchPublicListings({
          ...baseSearchParams,
          category: ParkingCategory.OPEN_LOT,
          amenities: remaining.length > 0 ? remaining.join(',') : undefined,
        })
      } else if (effectiveAmenities.includes('VALET_PARKING')) {
        const remaining = effectiveAmenities.filter((c) => c !== 'VALET_PARKING')
        discovery = await this.discoveryService.searchPublicListings({
          ...baseSearchParams,
          category: ParkingCategory.VALET_HUB,
          amenities: remaining.length > 0 ? remaining.join(',') : undefined,
        })
      }
    }

    // Enrich with authoritative real-time availability & integer-paise quote when a valid window exists
    let validWindow: { start: Date; end: Date } | null = null
    if (startTimeIso && endTimeIso) {
      const start = new Date(startTimeIso)
      const end = new Date(endTimeIso)
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end > start) {
        validWindow = { start, end }
      }
    }

    const enrichedListings = await Promise.all(
      discovery.listings.map(async (listing) => {
        const listingObj = listing as Record<string, unknown>
        const listingId = String(listingObj.id)
        const capacities = (listingObj.capacities as Array<{ vehicleType: VehicleType }>) ?? []
        const targetVehicle = effectiveVehicleType ?? capacities[0]?.vehicleType ?? null

        let liveAvailability: {
          checked: boolean
          available: boolean | null
          remainingCapacity: number | null
          reason?: string
        } = { checked: false, available: null, remainingCapacity: null }

        let liveQuote: {
          totalAmountPaise: number
          formattedTotal: string
          strategy: string
          currency: string
        } | null = null

        if (validWindow && targetVehicle) {
          try {
            const avail = await this.availabilityService.checkPublicAvailability({
              listingId,
              vehicleType: targetVehicle,
              startTime: validWindow.start,
              endTime: validWindow.end,
            })
            liveAvailability = {
              checked: true,
              available: avail.available,
              remainingCapacity: avail.remainingCapacity,
              reason: avail.reason,
            }

            const dbListing = await this.prisma.parkingListing.findUnique({
              where: { id: listingId },
              include: { pricing: true },
            })
            if (dbListing && dbListing.pricing.length > 0) {
              const quote = this.pricingService.calculateQuote({
                pricingRules: dbListing.pricing,
                policy: {
                  currency: dbListing.currency,
                  paymentPolicy: dbListing.paymentPolicy,
                  gracePeriodMinutes: dbListing.gracePeriodMinutes,
                  overtimeMultiplier: Number(dbListing.overtimeMultiplier),
                  freeCancellationMinutes: dbListing.freeCancellationMinutes,
                  bufferMinutes: dbListing.bufferMinutes,
                },
                vehicleType: targetVehicle,
                startTime: validWindow.start,
                endTime: validWindow.end,
              })
              liveQuote = {
                totalAmountPaise: quote.totalAmountPaise,
                formattedTotal: formatPaise(quote.totalAmountPaise, quote.currency),
                strategy: quote.pricingStrategy,
                currency: quote.currency,
              }
            }
          } catch {
            // Keep authoritative listing even if requested time window is out of range for quote
          }
        }

        // Filter out listings exceeding explicit total budget when quote is computed
        const withinBudget =
          effectiveMaxBudgetPaise === null ||
          liveQuote === null ||
          liveQuote.totalAmountPaise <= effectiveMaxBudgetPaise

        return {
          ...listingObj,
          liveAvailability,
          liveQuote,
          _withinBudget: withinBudget,
        }
      }),
    )

    const finalListings = enrichedListings
      .filter((item) => {
        if (!item._withinBudget) return false
        if (interpreted.availabilityRequired && item.liveAvailability.checked) {
          return item.liveAvailability.available === true
        }
        return true
      })
      .map(({ _withinBudget: _unused, ...rest }) => rest)

    // Record sanitized search history only when user is logged in & has personalization enabled
    if (params.userId) {
      await this.recordSanitizedSearchHistory(params.userId, interpreted.originalQuery)
    }

    return {
      interpreted,
      appliedFilters: {
        destination: interpreted.location.query,
        vehicleType: effectiveVehicleType,
        category: effectiveCategory,
        amenities: effectiveAmenities,
        maxBudgetPaise: effectiveMaxBudgetPaise,
        maxHourlyRatePaise: interpreted.maxHourlyRatePaise,
        startTime: startTimeIso,
        endTime: endTimeIso,
        sortBy: effectiveSortBy,
      },
      listings: finalListings,
      searchCenter: discovery.searchCenter,
      resolvedDestination: discovery.resolvedDestination,
      radiusMeters: discovery.radiusMeters,
      pagination: {
        ...discovery.pagination,
        returned: finalListings.length,
      },
      authoritativeNotice:
        'All listings, distances, live availability, and INR prices are verified directly by Parqorbit PostGIS, Availability, and Pricing services.',
    }
  }

  private async recordSanitizedSearchHistory(userId: string, query: string): Promise<void> {
    try {
      const settings = await this.aiService.getEffectiveSettings()
      if (!settings.personalizationEnabled) return

      const pref = await this.prisma.customerAIPreference.findUnique({ where: { userId } })
      if (pref && !pref.personalizationEnabled) return

      const sanitized = this.aiService.guardrails
        .redactPiiAndSecretsForProvider(query)
        .slice(0, 140)
      const existing = Array.isArray(pref?.recentSearchQueriesJson)
        ? (pref.recentSearchQueriesJson as string[])
        : []
      const updated = [sanitized, ...existing.filter((q) => q !== sanitized)].slice(0, 10)

      await this.prisma.customerAIPreference.upsert({
        where: { userId },
        create: {
          userId,
          personalizationEnabled: true,
          recentSearchQueriesJson: updated,
        },
        update: {
          recentSearchQueriesJson: updated,
        },
      })
    } catch {
      // Never block search on preference write failure
    }
  }
}

export { decimalToPaise }
