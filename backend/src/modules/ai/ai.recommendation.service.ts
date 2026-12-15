import {
  AIFeatureType,
  AIFeedbackKind,
  BookingStatus,
  ParkingCategory,
  VehicleType,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import {
  AvailabilityService,
  isWindowWithinOperatingHours,
} from '../bookings/availability.service.js'
import { BookingPricingService, decimalToPaise, formatPaise } from '../bookings/pricing.service.js'
import type { ParkingDiscoveryService } from '../parking/parkingDiscovery.service.js'
import type { AIService } from './ai.service.js'
import type { RecommendationScoreBreakdown, RecommendedListingResult } from './ai.types.js'
import { VALID_AMENITY_CODES } from './ai.validators.js'

interface DerivedUserProfile {
  personalizationActive: boolean
  reason: string
  preferredVehicleType: VehicleType | null
  preferredCategory: ParkingCategory | null
  preferredAmenities: string[]
  preferredCity: string | null
  maxHourlyBudgetPaise: number | null
  historicalBookingCount: number
  frequentListingIds: Set<string>
}

/**
 * Deterministic, transparent, explainable parking recommendation and ranking engine.
 * - Never lets an LLM invent scores, availability, or prices.
 * - Never bypasses listing approval (`APPROVED`), active owner (`ACTIVE`), or availability checks.
 * - Respects account-level and global personalization privacy toggles.
 */
export class AIRecommendationService {
  private readonly prisma: PrismaClient
  private readonly aiService: AIService
  private readonly discoveryService: ParkingDiscoveryService
  private readonly availabilityService: AvailabilityService
  private readonly pricingService: BookingPricingService

  constructor(deps: {
    prisma: PrismaClient
    aiService: AIService
    discoveryService: ParkingDiscoveryService
    availabilityService: AvailabilityService
    pricingService: BookingPricingService
  }) {
    this.prisma = deps.prisma
    this.aiService = deps.aiService
    this.discoveryService = deps.discoveryService
    this.availabilityService = deps.availabilityService
    this.pricingService = deps.pricingService
  }

  async getCustomerPreferences(userId: string) {
    const settings = await this.aiService.getEffectiveSettings()
    const pref = await this.prisma.customerAIPreference.findUnique({ where: { userId } })
    return {
      globalPersonalizationEnabled: settings.personalizationEnabled,
      personalizationEnabled: pref?.personalizationEnabled ?? true,
      preferredVehicleType: pref?.preferredVehicleType ?? null,
      preferredCategory: pref?.preferredCategory ?? null,
      preferredAmenities: Array.isArray(pref?.preferredAmenitiesJson)
        ? (pref.preferredAmenitiesJson as string[])
        : [],
      preferredCity: pref?.preferredCity ?? null,
      maxHourlyBudgetPaise: pref?.maxHourlyBudgetPaise ?? null,
      recentSearchCount: Array.isArray(pref?.recentSearchQueriesJson)
        ? (pref.recentSearchQueriesJson as string[]).length
        : 0,
      clearedAt: pref?.clearedAt?.toISOString() ?? null,
      updatedAt: pref?.updatedAt?.toISOString() ?? null,
    }
  }

  async updateCustomerPreferences(
    userId: string,
    input: {
      personalizationEnabled?: boolean
      preferredVehicleType?: VehicleType | null
      preferredCategory?: ParkingCategory | null
      preferredAmenities?: string[]
      preferredCity?: string | null
      maxHourlyBudgetPaise?: number | null
    },
  ) {
    await this.prisma.customerAIPreference.upsert({
      where: { userId },
      create: {
        userId,
        personalizationEnabled: input.personalizationEnabled ?? true,
        preferredVehicleType: input.preferredVehicleType ?? null,
        preferredCategory: input.preferredCategory ?? null,
        preferredAmenitiesJson: input.preferredAmenities ?? [],
        preferredCity: input.preferredCity ?? null,
        maxHourlyBudgetPaise: input.maxHourlyBudgetPaise ?? null,
      },
      update: {
        ...(input.personalizationEnabled !== undefined
          ? { personalizationEnabled: input.personalizationEnabled }
          : {}),
        ...(input.preferredVehicleType !== undefined
          ? { preferredVehicleType: input.preferredVehicleType }
          : {}),
        ...(input.preferredCategory !== undefined
          ? { preferredCategory: input.preferredCategory }
          : {}),
        ...(input.preferredAmenities !== undefined
          ? { preferredAmenitiesJson: input.preferredAmenities }
          : {}),
        ...(input.preferredCity !== undefined ? { preferredCity: input.preferredCity } : {}),
        ...(input.maxHourlyBudgetPaise !== undefined
          ? { maxHourlyBudgetPaise: input.maxHourlyBudgetPaise }
          : {}),
      },
    })

    return this.getCustomerPreferences(userId)
  }

  async clearCustomerPreferences(userId: string) {
    const now = new Date()
    await this.prisma.customerAIPreference.upsert({
      where: { userId },
      create: {
        userId,
        personalizationEnabled: false,
        preferredVehicleType: null,
        preferredCategory: null,
        preferredAmenitiesJson: [],
        preferredCity: null,
        maxHourlyBudgetPaise: null,
        recentSearchQueriesJson: [],
        clearedAt: now,
      },
      update: {
        preferredVehicleType: null,
        preferredCategory: null,
        preferredAmenitiesJson: [],
        preferredCity: null,
        maxHourlyBudgetPaise: null,
        recentSearchQueriesJson: [],
        clearedAt: now,
      },
    })

    return this.getCustomerPreferences(userId)
  }

  private async buildUserPersonalizationProfile(
    userId: string | null | undefined,
    requestAllowsPersonalization: boolean,
  ): Promise<DerivedUserProfile> {
    const empty: DerivedUserProfile = {
      personalizationActive: false,
      reason: 'Anonymous session; using deterministic search-based ranking.',
      preferredVehicleType: null,
      preferredCategory: null,
      preferredAmenities: [],
      preferredCity: null,
      maxHourlyBudgetPaise: null,
      historicalBookingCount: 0,
      frequentListingIds: new Set(),
    }

    if (!userId) return empty

    const settings = await this.aiService.getEffectiveSettings()
    if (!settings.personalizationEnabled) {
      return {
        ...empty,
        reason: 'Personalization is disabled globally by platform settings.',
      }
    }

    if (!requestAllowsPersonalization) {
      return {
        ...empty,
        reason: 'Personalization disabled for this request.',
      }
    }

    const pref = await this.prisma.customerAIPreference.findUnique({ where: { userId } })
    if (pref && !pref.personalizationEnabled) {
      return {
        ...empty,
        reason: 'Personalization is turned off in your account privacy settings.',
      }
    }

    // Use ONLY first-party booking patterns after clearedAt (respecting cleared preference history)
    const bookings = await this.prisma.booking.findMany({
      where: {
        customerId: userId,
        status: { in: [BookingStatus.COMPLETED, BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
        ...(pref?.clearedAt ? { createdAt: { gte: pref.clearedAt } } : {}),
      },
      select: {
        listingId: true,
        vehicleType: true,
        listing: {
          select: {
            category: true,
            city: true,
            amenities: { include: { amenity: { select: { code: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
    })

    const hasExplicitPrefs = Boolean(
      pref?.preferredVehicleType ||
        pref?.preferredCategory ||
        pref?.preferredCity ||
        pref?.maxHourlyBudgetPaise ||
        (Array.isArray(pref?.preferredAmenitiesJson) &&
          (pref.preferredAmenitiesJson as string[]).length > 0),
    )

    if (!hasExplicitPrefs && bookings.length === 0) {
      return {
        ...empty,
        reason: 'Insufficient booking history or saved preferences; using deterministic ranking.',
      }
    }

    const vehicleCounts = new Map<VehicleType, number>()
    const categoryCounts = new Map<ParkingCategory, number>()
    const amenityCounts = new Map<string, number>()
    const cityCounts = new Map<string, number>()
    const frequentListingIds = new Set<string>()

    for (const b of bookings) {
      frequentListingIds.add(b.listingId)
      vehicleCounts.set(b.vehicleType, (vehicleCounts.get(b.vehicleType) ?? 0) + 1)
      categoryCounts.set(b.listing.category, (categoryCounts.get(b.listing.category) ?? 0) + 1)
      cityCounts.set(b.listing.city, (cityCounts.get(b.listing.city) ?? 0) + 1)
      for (const a of b.listing.amenities) {
        amenityCounts.set(a.amenity.code, (amenityCounts.get(a.amenity.code) ?? 0) + 1)
      }
    }

    const topOf = <K>(map: Map<K, number>): K | null => {
      let best: K | null = null
      let bestCount = 0
      for (const [k, count] of map.entries()) {
        if (count > bestCount) {
          best = k
          bestCount = count
        }
      }
      return best
    }

    const savedAmenities = Array.isArray(pref?.preferredAmenitiesJson)
      ? (pref.preferredAmenitiesJson as string[]).filter((c) => VALID_AMENITY_CODES.has(c))
      : []
    const derivedAmenities = Array.from(amenityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([code]) => code)

    return {
      personalizationActive: true,
      reason:
        bookings.length > 0 && hasExplicitPrefs
          ? `Personalized using your saved preferences and ${bookings.length} past booking(s).`
          : hasExplicitPrefs
            ? 'Personalized using your saved parking preferences.'
            : `Personalized using ${bookings.length} past Parqorbit booking(s).`,
      preferredVehicleType: pref?.preferredVehicleType ?? topOf(vehicleCounts),
      preferredCategory: pref?.preferredCategory ?? topOf(categoryCounts),
      preferredAmenities: Array.from(new Set([...savedAmenities, ...derivedAmenities])),
      preferredCity: pref?.preferredCity ?? topOf(cityCounts),
      maxHourlyBudgetPaise: pref?.maxHourlyBudgetPaise ?? null,
      historicalBookingCount: bookings.length,
      frequentListingIds,
    }
  }

  async getRecommendations(params: {
    userId?: string | null
    lat?: number
    lng?: number
    destination?: string
    city?: string
    radiusKm: number
    vehicleType?: VehicleType
    category?: ParkingCategory
    amenities?: string
    maxHourlyBudgetPaise?: number
    startTime?: string
    endTime?: string
    usePersonalization: boolean
    limit: number
  }) {
    const profile = await this.buildUserPersonalizationProfile(
      params.userId,
      params.usePersonalization,
    )

    const requestedAmenities = (params.amenities ?? '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((code) => VALID_AMENITY_CODES.has(code))

    const targetVehicle = params.vehicleType ?? profile.preferredVehicleType ?? undefined
    const targetCategory = params.category ?? undefined
    const targetBudgetPaise = params.maxHourlyBudgetPaise ?? profile.maxHourlyBudgetPaise ?? null
    const targetCity = params.city ?? (!params.destination && params.lat === undefined ? profile.preferredCity ?? undefined : undefined)

    // Always source candidates strictly via ParkingDiscoveryService (enforces APPROVED + ACTIVE owner)
    const discovery = await this.discoveryService.searchPublicListings({
      lat: params.lat,
      lng: params.lng,
      destination: params.destination,
      city: targetCity,
      radiusKm: params.radiusKm,
      vehicleType: targetVehicle,
      category: targetCategory,
      sortBy: 'nearest',
      page: 1,
      limit: 40,
    })

    if (discovery.listings.length === 0) {
      return {
        recommendations: [] as RecommendedListingResult[],
        personalization: {
          active: profile.personalizationActive,
          reason: profile.reason,
          historicalBookingCount: profile.historicalBookingCount,
        },
        rankingMethodology:
          'Deterministic multi-factor score (distance, price, availability, amenities, vehicle compatibility, operating hours, verified operator quality, optional preference match).',
      }
    }

    const listingIds = discovery.listings.map((l) => String((l as Record<string, unknown>).id))
    const dbListings = await this.prisma.parkingListing.findMany({
      where: { id: { in: listingIds } },
      include: {
        capacities: true,
        pricing: true,
        operatingHours: true,
        amenities: { include: { amenity: true } },
        owner: { include: { ownerProfile: { select: { ownerVerificationStatus: true } } } },
      },
    })
    const dbMap = new Map(dbListings.map((l) => [l.id, l]))

    const hasValidWindow = Boolean(
      params.startTime &&
        params.endTime &&
        !Number.isNaN(Date.parse(params.startTime)) &&
        !Number.isNaN(Date.parse(params.endTime)) &&
        new Date(params.endTime) > new Date(params.startTime),
    )
    const startDate = hasValidWindow ? new Date(params.startTime!) : null
    const endDate = hasValidWindow ? new Date(params.endTime!) : null

    // Compute baseline stats across candidate pool for deterministic normalization
    const hourlyRatesPaise: number[] = []
    const distances: number[] = []
    for (const raw of discovery.listings) {
      const obj = raw as Record<string, unknown>
      const rate = typeof obj.startingHourlyRate === 'number' ? Math.round(obj.startingHourlyRate * 100) : null
      if (rate !== null && rate > 0) hourlyRatesPaise.push(rate)
      if (typeof obj.distanceMeters === 'number') distances.push(obj.distanceMeters)
    }
    const minRate = hourlyRatesPaise.length > 0 ? Math.min(...hourlyRatesPaise) : 5000
    const maxRate = hourlyRatesPaise.length > 0 ? Math.max(...hourlyRatesPaise) : 50000
    const minDist = distances.length > 0 ? Math.min(...distances) : null
    const maxDist = distances.length > 0 ? Math.max(...distances) : params.radiusKm * 1000

    const scoredCandidates: Array<Omit<RecommendedListingResult, 'rankPosition'>> = []

    for (const raw of discovery.listings) {
      const listingObj = raw as Record<string, unknown>
      const id = String(listingObj.id)
      const dbListing = dbMap.get(id)
      if (!dbListing) continue

      const vehicleToEvaluate = targetVehicle ?? dbListing.capacities[0]?.vehicleType ?? null
      const supportsVehicle = vehicleToEvaluate
        ? dbListing.capacities.some(
            (c) => c.vehicleType === vehicleToEvaluate && c.totalCapacity > 0,
          )
        : dbListing.capacities.length > 0

      if (!supportsVehicle) {
        continue
      }

      // 1. Live Availability & Operating Hours (max 20 + 8)
      let availabilityChecked = false
      let available: boolean | null = dbListing.acceptingBookings
      let availabilityScore = dbListing.acceptingBookings ? 14 : 0
      let operatingHoursScore = 5
      let estimatedTotalPaise: number | null = null
      let estimatedTotalFormatted: string | null = null

      if (hasValidWindow && startDate && endDate && vehicleToEvaluate) {
        availabilityChecked = true
        const avail = await this.availabilityService.checkPublicAvailability({
          listingId: id,
          vehicleType: vehicleToEvaluate,
          startTime: startDate,
          endTime: endDate,
        })
        available = avail.available
        if (!avail.available) {
          // Never recommend unavailable listings for a requested time window
          continue
        }
        availabilityScore = avail.remainingCapacity >= 5 ? 20 : 16
        operatingHoursScore = avail.operatingHoursOk ? 8 : 0

        if (dbListing.pricing.length > 0) {
          try {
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
              vehicleType: vehicleToEvaluate,
              startTime: startDate,
              endTime: endDate,
            })
            estimatedTotalPaise = quote.totalAmountPaise
            estimatedTotalFormatted = formatPaise(quote.totalAmountPaise, quote.currency)
          } catch {
            // Skip quote if pricing rule not matched
          }
        }
      } else {
        const is247 = dbListing.operatingHours.some((h) => h.is24Hours)
        const nowOpen =
          dbListing.operatingHours.length === 0 ||
          isWindowWithinOperatingHours(new Date(), new Date(Date.now() + 60 * 60_000), dbListing.operatingHours)
        operatingHoursScore = is247 ? 8 : nowOpen ? 6 : 2
      }

      // 2. Distance Suitability (max 22)
      const distanceMeters =
        typeof listingObj.distanceMeters === 'number' ? listingObj.distanceMeters : null
      let distanceScore = 11
      if (distanceMeters !== null) {
        const radiusCap = Math.max(1000, maxDist || params.radiusKm * 1000)
        const ratio = Math.min(1, distanceMeters / radiusCap)
        distanceScore = Math.round((1 - ratio) * 22)
      }

      // 3. Price Suitability (max 18)
      const specificRule =
        dbListing.pricing.find((p) => p.vehicleType === vehicleToEvaluate) ??
        dbListing.pricing.find((p) => p.vehicleType === null)
      const effectiveHourlyPaise = specificRule ? decimalToPaise(specificRule.hourlyRate) : minRate
      let priceScore = 10
      if (maxRate > minRate) {
        const ratio = (effectiveHourlyPaise - minRate) / (maxRate - minRate)
        priceScore = Math.round((1 - Math.min(1, Math.max(0, ratio))) * 18)
      } else {
        priceScore = 15
      }
      if (targetBudgetPaise !== null && effectiveHourlyPaise > targetBudgetPaise) {
        priceScore = Math.max(0, priceScore - 10)
      }

      // 4. Amenity Match (max 12)
      const listingAmenityCodes = new Set(dbListing.amenities.map((a) => a.amenity.code))
      const desiredAmenities =
        requestedAmenities.length > 0 ? requestedAmenities : profile.preferredAmenities
      let amenityScore = 6
      if (desiredAmenities.length > 0) {
        const matchedCount = desiredAmenities.filter((c) => listingAmenityCodes.has(c)).length
        amenityScore = Math.round((matchedCount / desiredAmenities.length) * 12)
      } else if (listingAmenityCodes.size >= 3) {
        amenityScore = 9
      }

      // 5. Vehicle Compatibility (max 8)
      const vehicleCompatibilityScore = targetVehicle ? 8 : 5

      // 6. Listing Quality & Verified Operator (max 10)
      const verifiedOwner = dbListing.owner.ownerProfile?.ownerVerificationStatus === 'APPROVED'
      const avgRating = dbListing.averageRating ? Number(dbListing.averageRating) : 0
      const ratingPoints = dbListing.reviewCount > 0 ? Math.min(6, Math.round((avgRating / 5) * 6)) : 2
      const qualityScore = (verifiedOwner ? 4 : 0) + ratingPoints

      // 7. Personalization Preference Match (max 8, strictly zero if disabled)
      let preferenceBonus = 0
      let personalizationApplied = false
      if (profile.personalizationActive) {
        if (profile.preferredCategory && dbListing.category === profile.preferredCategory) {
          preferenceBonus += 3
          personalizationApplied = true
        }
        if (
          profile.preferredAmenities.length > 0 &&
          profile.preferredAmenities.some((c) => listingAmenityCodes.has(c))
        ) {
          preferenceBonus += 3
          personalizationApplied = true
        }
        if (profile.frequentListingIds.has(id)) {
          preferenceBonus += 2
          personalizationApplied = true
        }
      }

      const totalScore = Math.min(
        100,
        distanceScore +
          priceScore +
          availabilityScore +
          amenityScore +
          vehicleCompatibilityScore +
          operatingHoursScore +
          qualityScore +
          preferenceBonus,
      )

      // Strictly data-backed explanation labels (never assert anything absent from DB)
      const explanations: string[] = []
      if (distanceMeters !== null && minDist !== null && distanceMeters <= minDist + 150) {
        explanations.push(
          `Closest suitable parking (${distanceMeters < 1000 ? `${distanceMeters} m` : `${(distanceMeters / 1000).toFixed(1)} km`})`,
        )
      } else if (distanceMeters !== null) {
        explanations.push(
          `${distanceMeters < 1000 ? `${distanceMeters} m` : `${(distanceMeters / 1000).toFixed(1)} km`} away`,
        )
      }

      if (effectiveHourlyPaise <= minRate) {
        explanations.push(
          estimatedTotalFormatted
            ? `Best price for selected duration (${estimatedTotalFormatted})`
            : `Best hourly rate (${formatPaise(effectiveHourlyPaise, dbListing.currency)}/hr)`,
        )
      } else if (estimatedTotalFormatted) {
        explanations.push(`Verified quote: ${estimatedTotalFormatted}`)
      }

      if (targetVehicle) {
        explanations.push(`Supports ${targetVehicle.replace(/_/g, ' ').toLowerCase()}`)
      }

      if (listingAmenityCodes.has('COVERED_PARKING') && listingAmenityCodes.has('CCTV')) {
        explanations.push('Covered parking with CCTV')
      } else if (listingAmenityCodes.has('EV_CHARGING')) {
        explanations.push('EV charging available')
      } else if (listingAmenityCodes.has('CCTV')) {
        explanations.push('CCTV monitored facility')
      } else if (listingAmenityCodes.has('COVERED_PARKING')) {
        explanations.push('Covered parking')
      }

      if (availabilityChecked && available) {
        explanations.push('Available during requested hours')
      } else if (listingAmenityCodes.has('ACCESS_24_7')) {
        explanations.push('24/7 access')
      }

      if (verifiedOwner) {
        explanations.push(
          dbListing.reviewCount > 0
            ? `Verified operator • ${avgRating.toFixed(1)}★ (${dbListing.reviewCount})`
            : 'Verified operator',
        )
      }

      if (personalizationApplied) {
        explanations.push('Matches your saved parking preferences')
      }

      const breakdown: RecommendationScoreBreakdown = {
        totalScore,
        distanceScore,
        priceScore,
        availabilityScore,
        amenityScore,
        vehicleCompatibilityScore,
        operatingHoursScore,
        qualityScore,
        preferenceBonus,
      }

      scoredCandidates.push({
        listing: listingObj,
        score: totalScore,
        scoreBreakdown: breakdown,
        explanations: explanations.slice(0, 4),
        availabilityChecked,
        available,
        estimatedTotalPaise,
        estimatedTotalFormatted,
        personalizationApplied,
      })
    }

    scoredCandidates.sort((a, b) => b.score - a.score)

    const ranked: RecommendedListingResult[] = scoredCandidates
      .slice(0, params.limit)
      .map((item, idx) => ({
        ...item,
        rankPosition: idx + 1,
      }))

    return {
      recommendations: ranked,
      personalization: {
        active: profile.personalizationActive,
        reason: profile.reason,
        historicalBookingCount: profile.historicalBookingCount,
      },
      rankingMethodology:
        'Deterministic multi-factor score calculated strictly from live PostGIS distances, verified INR pricing, real availability, amenities, operating hours, verified operator ratings, and optional customer preferences.',
    }
  }

  async recordFeedback(params: {
    userId?: string | null
    listingId: string
    feature: AIFeatureType
    feedbackKind: AIFeedbackKind
    rankPosition?: number
    scoreSnapshot?: number
    reason?: string
  }) {
    const listing = await this.prisma.parkingListing.findUnique({
      where: { id: params.listingId },
      select: { id: true },
    })
    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    const created = await this.prisma.aIRecommendationFeedback.create({
      data: {
        userId: params.userId ?? null,
        listingId: params.listingId,
        feature: params.feature,
        feedbackKind: params.feedbackKind,
        rankPosition: params.rankPosition ?? null,
        scoreSnapshot: params.scoreSnapshot ?? null,
        reason: params.reason ?? null,
      },
    })

    return {
      id: created.id,
      listingId: created.listingId,
      feedbackKind: created.feedbackKind,
      createdAt: created.createdAt.toISOString(),
    }
  }
}
