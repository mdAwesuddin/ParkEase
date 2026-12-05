import {
  ListingStatus,
  ParkingCategory,
  PaymentPolicy,
  VehicleType,
  type Prisma,
} from '@prisma/client'
import { z } from 'zod'

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function isOvernightRange(openTime: string, closeTime: string): boolean {
  return parseTimeToMinutes(closeTime) < parseTimeToMinutes(openTime)
}

export const capacityInputSchema = z
  .object({
    vehicleType: z.nativeEnum(VehicleType),
    totalCapacity: z.number().int().min(1, 'Capacity must be at least 1.').max(10000),
    maxHeightCm: z.number().int().min(100).max(600).nullable().optional(),
    notes: z.string().trim().max(240).nullable().optional(),
  })
  .strict()

export const pricingInputSchema = z
  .object({
    vehicleType: z.nativeEnum(VehicleType).nullable().optional(),
    hourlyRate: z.number().min(0, 'Hourly rate cannot be negative.').max(100000),
    dailyRate: z.number().min(0, 'Daily rate cannot be negative.').max(1000000).nullable().optional(),
    overnightRate: z
      .number()
      .min(0, 'Overnight rate cannot be negative.')
      .max(1000000)
      .nullable()
      .optional(),
    minDurationMinutes: z
      .number()
      .int()
      .min(15, 'Minimum duration must be at least 15 minutes.')
      .max(1440 * 7)
      .default(60),
    additionalCharges: z
      .number()
      .min(0, 'Additional charges cannot be negative.')
      .max(100000)
      .nullable()
      .optional(),
    additionalChargesNote: z.string().trim().max(240).nullable().optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((s) => s.toUpperCase())
      .default('INR'),
  })
  .strict()

export const operatingHoursInputSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    isClosed: z.boolean().default(false),
    is24Hours: z.boolean().default(false),
    openTime: z.string().regex(TIME_HHMM_RE, 'openTime must be HH:MM (24h).').nullable().optional(),
    closeTime: z
      .string()
      .regex(TIME_HHMM_RE, 'closeTime must be HH:MM (24h).')
      .nullable()
      .optional(),
    isOvernight: z.boolean().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.isClosed && val.is24Hours) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['is24Hours'],
        message: 'A day cannot be both closed and open 24 hours.',
      })
    }
    if (!val.isClosed && !val.is24Hours) {
      if (!val.openTime || !val.closeTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['openTime'],
          message: 'openTime and closeTime are required when neither closed nor 24 hours.',
        })
      } else if (val.openTime === val.closeTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['closeTime'],
          message: 'openTime and closeTime cannot be identical; set is24Hours instead.',
        })
      }
    }
  })

function validateUniqueNestedArrays(
  val: {
    capacities?: Array<z.infer<typeof capacityInputSchema>>
    pricing?: Array<z.infer<typeof pricingInputSchema>>
    operatingHours?: Array<z.infer<typeof operatingHoursInputSchema>>
    entranceLatitude?: number | null
    entranceLongitude?: number | null
  },
  ctx: z.RefinementCtx,
) {
  if (
    (val.entranceLatitude !== undefined && val.entranceLatitude !== null) !==
    (val.entranceLongitude !== undefined && val.entranceLongitude !== null)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['entranceLatitude'],
      message: 'Both entranceLatitude and entranceLongitude must be provided together.',
    })
  }

  if (val.capacities) {
    const seen = new Set<VehicleType>()
    for (const item of val.capacities) {
      if (seen.has(item.vehicleType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['capacities'],
          message: `Duplicate capacity entry for vehicle type ${item.vehicleType}.`,
        })
      }
      seen.add(item.vehicleType)
    }
  }

  if (val.pricing) {
    const seen = new Set<string>()
    for (const item of val.pricing) {
      const key = item.vehicleType ?? '__DEFAULT__'
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['pricing'],
          message: `Duplicate pricing rule for ${item.vehicleType ?? 'default vehicle rate'}.`,
        })
      }
      seen.add(key)
    }
  }

  if (val.operatingHours) {
    const seen = new Set<number>()
    for (const item of val.operatingHours) {
      if (seen.has(item.dayOfWeek)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['operatingHours'],
          message: `Duplicate operating hours entry for dayOfWeek ${item.dayOfWeek}.`,
        })
      }
      seen.add(item.dayOfWeek)
    }
  }
}

// Strict schemas intentionally omit status, ownerId, publishedAt, and rejectionReason so owners cannot self-approve.
export const createListingSchema = z
  .object({
    title: z.string().trim().min(3, 'Parking name must be at least 3 characters.').max(180),
    description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(4000),
    category: z.nativeEnum(ParkingCategory),
    addressLine1: z.string().trim().min(3, 'Street address is required.').max(240),
    addressLine2: z.string().trim().max(240).nullable().optional(),
    landmark: z.string().trim().max(180).nullable().optional(),
    city: z.string().trim().min(2, 'City is required.').max(120),
    state: z.string().trim().min(2, 'State is required.').max(120),
    country: z.string().trim().min(2, 'Country is required.').max(100).default('United States'),
    postalCode: z.string().trim().min(2, 'Postal code is required.').max(24),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    entranceLatitude: z.number().min(-90).max(90).nullable().optional(),
    entranceLongitude: z.number().min(-180).max(180).nullable().optional(),
    entranceInstructions: z.string().trim().max(1000).nullable().optional(),
    contactName: z.string().trim().max(120).nullable().optional(),
    contactPhone: z.string().trim().max(32).nullable().optional(),
    contactEmail: z.string().trim().email('Invalid contact email.').max(320).nullable().optional(),
    rules: z.string().trim().max(2000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((s) => s.toUpperCase())
      .default('INR'),
    paymentPolicy: z.nativeEnum(PaymentPolicy).default(PaymentPolicy.AFTER_PARKING),
    acceptingBookings: z.boolean().default(true),
    bufferMinutes: z.number().int().min(0).max(120).default(15),
    gracePeriodMinutes: z.number().int().min(0).max(120).default(15),
    overtimeMultiplier: z.number().min(1).max(5).default(1.5),
    freeCancellationMinutes: z.number().int().min(0).max(1440 * 7).default(60),
    capacities: z.array(capacityInputSchema).max(6).optional().default([]),
    pricing: z.array(pricingInputSchema).max(7).optional().default([]),
    amenityCodes: z.array(z.string().trim().min(1).max(64)).max(30).optional().default([]),
    operatingHours: z.array(operatingHoursInputSchema).max(7).optional().default([]),
  })
  .strict()
  .superRefine(validateUniqueNestedArrays)

export const updateListingSchema = z
  .object({
    title: z.string().trim().min(3).max(180).optional(),
    description: z.string().trim().min(10).max(4000).optional(),
    category: z.nativeEnum(ParkingCategory).optional(),
    addressLine1: z.string().trim().min(3).max(240).optional(),
    addressLine2: z.string().trim().max(240).nullable().optional(),
    landmark: z.string().trim().max(180).nullable().optional(),
    city: z.string().trim().min(2).max(120).optional(),
    state: z.string().trim().min(2).max(120).optional(),
    country: z.string().trim().min(2).max(100).optional(),
    postalCode: z.string().trim().min(2).max(24).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    entranceLatitude: z.number().min(-90).max(90).nullable().optional(),
    entranceLongitude: z.number().min(-180).max(180).nullable().optional(),
    entranceInstructions: z.string().trim().max(1000).nullable().optional(),
    contactName: z.string().trim().max(120).nullable().optional(),
    contactPhone: z.string().trim().max(32).nullable().optional(),
    contactEmail: z.string().trim().email('Invalid contact email.').max(320).nullable().optional(),
    rules: z.string().trim().max(2000).nullable().optional(),
    currency: z
      .string()
      .trim()
      .length(3)
      .transform((s) => s.toUpperCase())
      .optional(),
    paymentPolicy: z.nativeEnum(PaymentPolicy).optional(),
    acceptingBookings: z.boolean().optional(),
    bufferMinutes: z.number().int().min(0).max(120).optional(),
    gracePeriodMinutes: z.number().int().min(0).max(120).optional(),
    overtimeMultiplier: z.number().min(1).max(5).optional(),
    freeCancellationMinutes: z.number().int().min(0).max(1440 * 7).optional(),
    capacities: z.array(capacityInputSchema).max(6).optional(),
    pricing: z.array(pricingInputSchema).max(7).optional(),
    amenityCodes: z.array(z.string().trim().min(1).max(64)).max(30).optional(),
    operatingHours: z.array(operatingHoursInputSchema).max(7).optional(),
  })
  .strict()
  .superRefine(validateUniqueNestedArrays)

export const reorderImagesSchema = z
  .object({
    imageIds: z.array(z.string().uuid()).min(1).max(20),
  })
  .strict()

export const moderationReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(5, 'Please provide a clear moderation reason (at least 5 characters).')
      .max(1000),
  })
  .strict()

export const approveListingSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict()

const optionalBoolQuery = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === '') return undefined
    if (typeof v === 'boolean') return v
    if (v === 'true' || v === '1') return true
    if (v === 'false' || v === '0') return false
    return undefined
  })

export const publicSearchQuerySchema = z
  .object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radiusMeters: z.coerce.number().min(100).max(50000).optional(),
    radiusKm: z.coerce.number().min(0.1).max(50).optional(),
    destination: z.string().trim().max(200).optional(),
    city: z.string().trim().max(120).optional(),
    vehicleType: z.nativeEnum(VehicleType).optional(),
    minPrice: z.coerce.number().min(0).max(100000).optional(),
    maxPrice: z.coerce.number().min(0).max(100000).optional(),
    category: z.nativeEnum(ParkingCategory).optional(),
    amenities: z.string().trim().max(500).optional(),
    covered: optionalBoolQuery,
    openParking: optionalBoolQuery,
    evCharging: optionalBoolQuery,
    cctv: optionalBoolQuery,
    security: optionalBoolQuery,
    access247: optionalBoolQuery,
    sortBy: z.enum(['nearest', 'price_asc', 'price_desc']).default('nearest'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .superRefine((val, ctx) => {
    if ((val.lat !== undefined) !== (val.lng !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lat'],
        message: 'Both lat and lng must be provided together for coordinate search.',
      })
    }
    if (val.minPrice !== undefined && val.maxPrice !== undefined && val.minPrice > val.maxPrice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['minPrice'],
        message: 'minPrice cannot exceed maxPrice.',
      })
    }
  })

export const ownerListQuerySchema = z.object({
  status: z.nativeEnum(ListingStatus).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminListQuerySchema = z.object({
  status: z.nativeEnum(ListingStatus).optional(),
  city: z.string().trim().max(120).optional(),
  search: z.string().trim().max(160).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const LISTING_FULL_INCLUDE = {
  capacities: { orderBy: { vehicleType: 'asc' as const } },
  images: { orderBy: [{ isPrimary: 'desc' as const }, { sortOrder: 'asc' as const }, { createdAt: 'asc' as const }] },
  amenities: {
    include: { amenity: true },
    orderBy: { amenity: { name: 'asc' as const } },
  },
  operatingHours: { orderBy: { dayOfWeek: 'asc' as const } },
  pricing: { orderBy: [{ vehicleType: 'asc' as const }, { hourlyRate: 'asc' as const }] },
  approvalHistory: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      actor: {
        select: {
          id: true,
          email: true,
        },
      },
    },
  },
  owner: {
    select: {
      id: true,
      email: true,
      accountStatus: true,
      ownerProfile: {
        select: {
          displayName: true,
          businessName: true,
          ownerVerificationStatus: true,
        },
      },
    },
  },
} satisfies Prisma.ParkingListingInclude

export type FullListingRecord = Prisma.ParkingListingGetPayload<{
  include: typeof LISTING_FULL_INCLUDE
}>

function toNumber(value: Prisma.Decimal | number | null | undefined): number | null {
  if (value === null || value === undefined) return null
  return Number(value)
}

export function serializeOwnerOrAdminListing(
  record: FullListingRecord,
  options: { includeOwnerAccount?: boolean } = {},
) {
  const totalCapacity = record.capacities.reduce((sum, item) => sum + item.totalCapacity, 0)
  const hourlyRates = record.pricing.map((p) => Number(p.hourlyRate))
  const startingHourlyRate = hourlyRates.length > 0 ? Math.min(...hourlyRates) : null

  return {
    id: record.id,
    ownerId: record.ownerId,
    title: record.title,
    slug: record.slug,
    description: record.description,
    category: record.category,
    addressLine1: record.addressLine1,
    addressLine2: record.addressLine2,
    landmark: record.landmark,
    city: record.city,
    state: record.state,
    country: record.country,
    postalCode: record.postalCode,
    latitude: Number(record.latitude),
    longitude: Number(record.longitude),
    entranceLatitude: toNumber(record.entranceLatitude),
    entranceLongitude: toNumber(record.entranceLongitude),
    entranceInstructions: record.entranceInstructions,
    contactName: record.contactName,
    contactPhone: record.contactPhone,
    contactEmail: record.contactEmail,
    rules: record.rules,
    currency: record.currency,
    paymentPolicy: record.paymentPolicy,
    acceptingBookings: record.acceptingBookings,
    bufferMinutes: record.bufferMinutes,
    gracePeriodMinutes: record.gracePeriodMinutes,
    overtimeMultiplier: Number(record.overtimeMultiplier),
    freeCancellationMinutes: record.freeCancellationMinutes,
    status: record.status,
    rejectionReason: record.rejectionReason,
    submittedAt: record.submittedAt?.toISOString() ?? null,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    totalCapacity,
    startingHourlyRate,
    capacities: record.capacities.map((c) => ({
      id: c.id,
      vehicleType: c.vehicleType,
      totalCapacity: c.totalCapacity,
      maxHeightCm: c.maxHeightCm,
      notes: c.notes,
    })),
    images: record.images.map((img) => ({
      id: img.id,
      publicUrl: img.publicUrl,
      mimeType: img.mimeType,
      fileSizeBytes: img.fileSizeBytes,
      altText: img.altText,
      isPrimary: img.isPrimary,
      sortOrder: img.sortOrder,
      createdAt: img.createdAt.toISOString(),
    })),
    amenities: record.amenities.map((la) => ({
      id: la.amenity.id,
      code: la.amenity.code,
      name: la.amenity.name,
      category: la.amenity.category,
      iconKey: la.amenity.iconKey,
    })),
    operatingHours: record.operatingHours.map((oh) => ({
      id: oh.id,
      dayOfWeek: oh.dayOfWeek,
      isClosed: oh.isClosed,
      is24Hours: oh.is24Hours,
      openTime: oh.openTime,
      closeTime: oh.closeTime,
      isOvernight: oh.isOvernight,
    })),
    pricing: record.pricing.map((p) => ({
      id: p.id,
      vehicleType: p.vehicleType,
      hourlyRate: Number(p.hourlyRate),
      dailyRate: toNumber(p.dailyRate),
      overnightRate: toNumber(p.overnightRate),
      minDurationMinutes: p.minDurationMinutes,
      additionalCharges: toNumber(p.additionalCharges),
      additionalChargesNote: p.additionalChargesNote,
      currency: p.currency,
    })),
    approvalHistory: record.approvalHistory.map((h) => ({
      id: h.id,
      actorUserId: h.actorUserId,
      actorEmail: options.includeOwnerAccount ? h.actor.email : undefined,
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      reason: h.reason,
      createdAt: h.createdAt.toISOString(),
    })),
    ...(options.includeOwnerAccount
      ? {
          owner: {
            id: record.owner.id,
            email: record.owner.email,
            accountStatus: record.owner.accountStatus,
            displayName: record.owner.ownerProfile?.displayName ?? null,
            businessName: record.owner.ownerProfile?.businessName ?? null,
            ownerVerificationStatus:
              record.owner.ownerProfile?.ownerVerificationStatus ?? 'INCOMPLETE',
          },
        }
      : {}),
  }
}

/**
 * Strictly sanitized public projection for Customer Discovery & Detail endpoints.
 * NEVER includes private owner contactPhone, contactEmail, contactName, owner.email, or internal moderation history.
 */
export function serializePublicListing(
  record: FullListingRecord,
  options: { distanceMeters?: number | null } = {},
) {
  const totalCapacity = record.capacities.reduce((sum, item) => sum + item.totalCapacity, 0)
  const hourlyRates = record.pricing.map((p) => Number(p.hourlyRate))
  const startingHourlyRate = hourlyRates.length > 0 ? Math.min(...hourlyRates) : null
  const primaryImage = record.images.find((i) => i.isPrimary) ?? record.images[0] ?? null

  return {
    id: record.id,
    title: record.title,
    slug: record.slug,
    description: record.description,
    category: record.category,
    addressLine1: record.addressLine1,
    addressLine2: record.addressLine2,
    landmark: record.landmark,
    city: record.city,
    state: record.state,
    country: record.country,
    postalCode: record.postalCode,
    latitude: Number(record.latitude),
    longitude: Number(record.longitude),
    entranceLatitude: toNumber(record.entranceLatitude) ?? Number(record.latitude),
    entranceLongitude: toNumber(record.entranceLongitude) ?? Number(record.longitude),
    entranceInstructions: record.entranceInstructions,
    rules: record.rules,
    currency: record.currency,
    paymentPolicy: record.paymentPolicy,
    acceptingBookings: record.acceptingBookings,
    bufferMinutes: record.bufferMinutes,
    gracePeriodMinutes: record.gracePeriodMinutes,
    overtimeMultiplier: Number(record.overtimeMultiplier),
    freeCancellationMinutes: record.freeCancellationMinutes,
    publishedAt: record.publishedAt?.toISOString() ?? null,
    distanceMeters:
      options.distanceMeters !== undefined && options.distanceMeters !== null
        ? Math.round(options.distanceMeters)
        : null,
    capacityNotice: 'OWNER_CONFIGURED_CAPACITY',
    totalCapacity,
    startingHourlyRate,
    primaryImageUrl: primaryImage?.publicUrl ?? null,
    operator: {
      businessName: record.owner.ownerProfile?.businessName ?? 'Verified Parqorbit Operator',
      verifiedOwner: record.owner.ownerProfile?.ownerVerificationStatus === 'APPROVED',
    },
    capacities: record.capacities.map((c) => ({
      vehicleType: c.vehicleType,
      totalCapacity: c.totalCapacity,
      maxHeightCm: c.maxHeightCm,
      notes: c.notes,
    })),
    images: record.images.map((img) => ({
      id: img.id,
      publicUrl: img.publicUrl,
      altText: img.altText,
      isPrimary: img.isPrimary,
      sortOrder: img.sortOrder,
    })),
    amenities: record.amenities.map((la) => ({
      code: la.amenity.code,
      name: la.amenity.name,
      category: la.amenity.category,
      iconKey: la.amenity.iconKey,
    })),
    operatingHours: record.operatingHours.map((oh) => ({
      dayOfWeek: oh.dayOfWeek,
      isClosed: oh.isClosed,
      is24Hours: oh.is24Hours,
      openTime: oh.openTime,
      closeTime: oh.closeTime,
      isOvernight: oh.isOvernight,
    })),
    pricing: record.pricing.map((p) => ({
      vehicleType: p.vehicleType,
      hourlyRate: Number(p.hourlyRate),
      dailyRate: toNumber(p.dailyRate),
      overnightRate: toNumber(p.overnightRate),
      minDurationMinutes: p.minDurationMinutes,
      additionalCharges: toNumber(p.additionalCharges),
      additionalChargesNote: p.additionalChargesNote,
      currency: p.currency,
    })),
  }
}
