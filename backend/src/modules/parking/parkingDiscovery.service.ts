import { AccountStatus, ListingStatus, Prisma, type PrismaClient } from '@prisma/client'
import type { z } from 'zod'
import { AppError } from '../../utils/AppError.js'
import type { GeocodingProvider, GeocodingResult } from '../geocoding/geocoding.provider.js'
import type { FeaturedListingService } from '../growth/featuredListing.service.js'
import { seedParkingAmenities } from './amenities.catalog.js'
import {
  LISTING_FULL_INCLUDE,
  isUuid,
  publicSearchQuerySchema,
  serializePublicListing,
} from './parking.validators.js'

type PublicSearchQuery = z.infer<typeof publicSearchQuerySchema>

interface SpatialCandidateRow {
  id: string
  distance_meters: number | null
  effective_hourly_rate: string | null
  total_count: bigint
}

export class ParkingDiscoveryService {
  private readonly prisma: PrismaClient
  private readonly geocoder: GeocodingProvider
  private featuredListingService?: FeaturedListingService

  constructor(deps: {
    prisma: PrismaClient
    geocoder: GeocodingProvider
    featuredListingService?: FeaturedListingService
  }) {
    this.prisma = deps.prisma
    this.geocoder = deps.geocoder
    this.featuredListingService = deps.featuredListingService
  }

  setFeaturedListingService(service: FeaturedListingService) {
    this.featuredListingService = service
  }

  async listAmenities() {
    let amenities = await this.prisma.parkingAmenity.findMany({
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    })
    if (amenities.length === 0) {
      await seedParkingAmenities(this.prisma)
      amenities = await this.prisma.parkingAmenity.findMany({
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      })
    }
    return amenities.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      description: a.description,
      category: a.category,
      iconKey: a.iconKey,
    }))
  }

  async geocodeDestination(query: string): Promise<GeocodingResult[]> {
    const trimmed = query.trim()
    if (trimmed.length < 2) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Search query must be at least 2 characters.')
    }
    return this.geocoder.searchDestination(trimmed)
  }

  async searchPublicListings(query: PublicSearchQuery) {
    let searchLat = query.lat ?? null
    let searchLng = query.lng ?? null
    let resolvedDestination: GeocodingResult | null = null

    const radiusMeters =
      query.radiusMeters ??
      (query.radiusKm !== undefined ? Math.round(query.radiusKm * 1000) : 10000)

    // If a destination string was given without coordinates, attempt server-side geocoding
    if (query.destination && (searchLat === null || searchLng === null)) {
      const geoMatches = await this.geocoder.searchDestination(query.destination)
      if (geoMatches.length > 0) {
        resolvedDestination = geoMatches[0] ?? null
        if (resolvedDestination) {
          searchLat = resolvedDestination.latitude
          searchLng = resolvedDestination.longitude
        }
      }
    }

    // Collect required amenity codes from comma-separated list + boolean filter shortcuts
    const requiredAmenities = new Set<string>()
    if (query.amenities) {
      for (const raw of query.amenities.split(',')) {
        const clean = raw.trim().toUpperCase()
        if (clean) requiredAmenities.add(clean)
      }
    }
    if (query.covered) requiredAmenities.add('COVERED_PARKING')
    if (query.openParking) requiredAmenities.add('OPEN_PARKING')
    if (query.evCharging) requiredAmenities.add('EV_CHARGING')
    if (query.cctv) requiredAmenities.add('CCTV')
    if (query.security) requiredAmenities.add('SECURITY_GUARD')
    if (query.access247) requiredAmenities.add('ACCESS_24_7')

    const conditions: Prisma.Sql[] = [
      Prisma.sql`pl.status = ${ListingStatus.APPROVED}::"ListingStatus"`,
      Prisma.sql`u.account_status = ${AccountStatus.ACTIVE}::"AccountStatus"`,
    ]

    const hasCoordinates = searchLat !== null && searchLng !== null

    if (hasCoordinates && !query.destination) {
      conditions.push(
        Prisma.sql`pl.location IS NOT NULL AND ST_DWithin(pl.location, ST_SetSRID(ST_MakePoint(${searchLng}, ${searchLat}), 4326)::geography, ${radiusMeters})`,
      )
    } else if (query.destination) {
      const pattern = `%${query.destination}%`
      const textMatch = Prisma.sql`(
        pl.title ILIKE ${pattern}
        OR pl.address_line1 ILIKE ${pattern}
        OR COALESCE(pl.landmark, '') ILIKE ${pattern}
        OR pl.city ILIKE ${pattern}
        OR pl.state ILIKE ${pattern}
        OR pl.postal_code ILIKE ${pattern}
      )`
      if (hasCoordinates) {
        // Match either within spatial radius of geocoded destination OR direct text match
        conditions.push(
          Prisma.sql`(
            (pl.location IS NOT NULL AND ST_DWithin(pl.location, ST_SetSRID(ST_MakePoint(${searchLng}, ${searchLat}), 4326)::geography, ${radiusMeters}))
            OR ${textMatch}
          )`,
        )
      } else {
        conditions.push(textMatch)
      }
    }

    if (query.city) {
      conditions.push(Prisma.sql`LOWER(pl.city) = LOWER(${query.city})`)
    }

    if (query.category) {
      conditions.push(Prisma.sql`pl.category = ${query.category}::"ParkingCategory"`)
    }

    if (query.vehicleType) {
      conditions.push(
        Prisma.sql`EXISTS (
          SELECT 1 FROM "parking_capacities" pc
          WHERE pc.listing_id = pl.id
            AND pc.vehicle_type = ${query.vehicleType}::"VehicleType"
            AND pc.total_capacity > 0
        )`,
      )
    }

    for (const amenityCode of requiredAmenities) {
      conditions.push(
        Prisma.sql`EXISTS (
          SELECT 1
          FROM "listing_amenities" la
          JOIN "parking_amenities" pa ON pa.id = la.amenity_id
          WHERE la.listing_id = pl.id
            AND pa.code = ${amenityCode}
        )`,
      )
    }

    const effectivePriceExpr = query.vehicleType
      ? Prisma.sql`(
          SELECT MIN(pp.hourly_rate)
          FROM "parking_pricing" pp
          WHERE pp.listing_id = pl.id
            AND (pp.vehicle_type = ${query.vehicleType}::"VehicleType" OR pp.vehicle_type IS NULL)
        )`
      : Prisma.sql`(
          SELECT MIN(pp.hourly_rate)
          FROM "parking_pricing" pp
          WHERE pp.listing_id = pl.id
        )`

    if (query.minPrice !== undefined) {
      conditions.push(Prisma.sql`${effectivePriceExpr} >= ${query.minPrice}`)
    }

    if (query.maxPrice !== undefined) {
      conditions.push(Prisma.sql`${effectivePriceExpr} <= ${query.maxPrice}`)
    }

    const distanceExpr = hasCoordinates
      ? Prisma.sql`ST_Distance(pl.location, ST_SetSRID(ST_MakePoint(${searchLng}, ${searchLat}), 4326)::geography)`
      : Prisma.sql`NULL::double precision`

    const orderByClause =
      query.sortBy === 'price_asc'
        ? Prisma.sql`matched.effective_hourly_rate ASC NULLS LAST, matched.distance_meters ASC NULLS LAST, matched.published_at DESC NULLS LAST`
        : query.sortBy === 'price_desc'
          ? Prisma.sql`matched.effective_hourly_rate DESC NULLS LAST, matched.distance_meters ASC NULLS LAST, matched.published_at DESC NULLS LAST`
          : Prisma.sql`matched.distance_meters ASC NULLS LAST, matched.effective_hourly_rate ASC NULLS LAST, matched.published_at DESC NULLS LAST`

    const whereSql = Prisma.join(conditions, ' AND ')
    const offset = (query.page - 1) * query.limit

    const rows = await this.prisma.$queryRaw<SpatialCandidateRow[]>(Prisma.sql`
      WITH matched AS (
        SELECT
          pl.id,
          pl.published_at,
          ${distanceExpr} AS distance_meters,
          (${effectivePriceExpr})::double precision AS effective_hourly_rate
        FROM "parking_listings" pl
        JOIN "users" u ON u.id = pl.owner_id
        WHERE ${whereSql}
      )
      SELECT
        matched.id,
        matched.distance_meters,
        matched.effective_hourly_rate::text AS effective_hourly_rate,
        COUNT(*) OVER() AS total_count
      FROM matched
      ORDER BY ${orderByClause}
      LIMIT ${query.limit}
      OFFSET ${offset}
    `)

    const total = rows.length > 0 ? Number(rows[0]!.total_count) : 0
    const orderedIds = rows.map((r) => r.id)
    const distanceMap = new Map<string, number | null>(
      rows.map((r) => [r.id, r.distance_meters !== null ? Number(r.distance_meters) : null]),
    )

    if (orderedIds.length === 0) {
      return {
        listings: [],
        searchCenter: hasCoordinates ? { latitude: searchLat, longitude: searchLng } : null,
        resolvedDestination,
        radiusMeters,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 1,
        },
      }
    }

    const fullRecords = await this.prisma.parkingListing.findMany({
      where: { id: { in: orderedIds } },
      include: LISTING_FULL_INCLUDE,
    })

    const recordMap = new Map(fullRecords.map((rec) => [rec.id, rec]))
    const featuredMap = this.featuredListingService
      ? await this.featuredListingService.getActiveFeaturedMapForListings(
          orderedIds,
          resolvedDestination?.city ?? query.city ?? null,
        )
      : new Map()

    let orderedListings = orderedIds
      .map((id) => {
        const rec = recordMap.get(id)
        if (!rec) return null
        const base = serializePublicListing(rec, { distanceMeters: distanceMap.get(id) ?? null })
        const sponsor = featuredMap.get(id)
        return {
          ...base,
          sponsorship: sponsor
            ? {
                isSponsored: true,
                badgeLabel: sponsor.badgeLabel,
                placementType: sponsor.placementType,
                featuredListingId: sponsor.featuredListingId,
                boostPriority: sponsor.boostPriority,
              }
            : {
                isSponsored: false,
                badgeLabel: null,
                placementType: null,
                featuredListingId: null,
                boostPriority: 0,
              },
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    // Promote active sponsored listings to the top ONLY among already-approved & filter-matched results
    // when using default relevance/nearest sort (never bypassing approval, suspension, vehicle, or filter rules)
    if (query.sortBy !== 'price_asc' && query.sortBy !== 'price_desc') {
      orderedListings = [...orderedListings].sort((a, b) => {
        if (a.sponsorship.isSponsored !== b.sponsorship.isSponsored) {
          return Number(b.sponsorship.isSponsored) - Number(a.sponsorship.isSponsored)
        }
        return (b.sponsorship.boostPriority ?? 0) - (a.sponsorship.boostPriority ?? 0)
      })
    }

    // Track anonymous search funnel event for Growth Analytics (fire-and-forget)
    void this.prisma.customerAcquisitionEvent
      .create({
        data: {
          eventType: 'PARKING_SEARCH',
          source: 'ORGANIC_SEARCH',
          city: resolvedDestination?.city ?? query.city ?? null,
          metadataJson: { totalMatches: total },
        },
      })
      .catch(() => {})

    return {
      listings: orderedListings,
      searchCenter: hasCoordinates ? { latitude: searchLat, longitude: searchLng } : null,
      resolvedDestination,
      radiusMeters,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getPublicListingDetail(idOrSlug: string, coords?: { lat?: number; lng?: number }) {
    const where: Prisma.ParkingListingWhereInput = {
      status: ListingStatus.APPROVED,
      owner: { accountStatus: AccountStatus.ACTIVE },
      ...(isUuid(idOrSlug) ? { id: idOrSlug } : { slug: idOrSlug }),
    }

    const record = await this.prisma.parkingListing.findFirst({
      where,
      include: LISTING_FULL_INCLUDE,
    })

    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    let distanceMeters: number | null = null
    if (coords?.lat !== undefined && coords?.lng !== undefined) {
      const distRows = await this.prisma.$queryRaw<Array<{ distance_meters: number | null }>>(
        Prisma.sql`
          SELECT ST_Distance(
            pl.location,
            ST_SetSRID(ST_MakePoint(${coords.lng}, ${coords.lat}), 4326)::geography
          ) AS distance_meters
          FROM "parking_listings" pl
          WHERE pl.id = ${record.id}::uuid
        `,
      )
      const rawDist = distRows[0]?.distance_meters
      distanceMeters = rawDist !== null && rawDist !== undefined ? Number(rawDist) : null
    }

    const serialized = serializePublicListing(record, { distanceMeters })
    const featuredMap = this.featuredListingService
      ? await this.featuredListingService.getActiveFeaturedMapForListings([record.id], record.city)
      : new Map()
    const sponsor = featuredMap.get(record.id)

    return {
      ...serialized,
      sponsorship: sponsor
        ? {
            isSponsored: true,
            badgeLabel: sponsor.badgeLabel,
            placementType: sponsor.placementType,
            featuredListingId: sponsor.featuredListingId,
          }
        : {
            isSponsored: false,
            badgeLabel: null,
            placementType: null,
            featuredListingId: null,
          },
    }
  }
}
