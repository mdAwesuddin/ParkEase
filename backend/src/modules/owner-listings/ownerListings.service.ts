import crypto from 'node:crypto'
import { ListingStatus, Prisma, type PrismaClient } from '@prisma/client'
import type { z } from 'zod'
import { AppError } from '../../utils/AppError.js'
import { decimalToPaise } from '../bookings/pricing.service.js'
import type { MediaStorageProvider } from '../media/media.storage.js'
import type { SubscriptionService } from '../growth/subscription.service.js'
import { validateUploadedImageBuffer } from '../media/media.upload.js'
import { PARKING_AMENITY_CATALOG, seedParkingAmenities } from '../parking/amenities.catalog.js'
import {
  LISTING_FULL_INCLUDE,
  createListingSchema,
  isOvernightRange,
  isUuid,
  ownerListQuerySchema,
  serializeOwnerOrAdminListing,
  updateListingSchema,
} from '../parking/parking.validators.js'

type CreateListingInput = z.infer<typeof createListingSchema>
type UpdateListingInput = z.infer<typeof updateListingSchema>
type OwnerListQuery = z.infer<typeof ownerListQuerySchema>

function buildUniqueSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
  const suffix = crypto.randomBytes(4).toString('hex')
  return `${base || 'parking'}-${suffix}`
}

const BUILTIN_AMENITY_CODES = new Set(PARKING_AMENITY_CATALOG.map((a) => a.code))

async function resolveAmenityIds(tx: Prisma.TransactionClient, codes: string[]): Promise<string[]> {
  if (codes.length === 0) return []
  const uniqueCodes = [...new Set(codes.map((c) => c.trim().toUpperCase()))]
  let found = await tx.parkingAmenity.findMany({
    where: { code: { in: uniqueCodes } },
    select: { id: true, code: true },
  })
  if (found.length !== uniqueCodes.length) {
    const foundSet = new Set(found.map((a) => a.code))
    const missing = uniqueCodes.filter((c) => !foundSet.has(c))
    if (missing.some((code) => BUILTIN_AMENITY_CODES.has(code))) {
      await seedParkingAmenities(tx)
      found = await tx.parkingAmenity.findMany({
        where: { code: { in: uniqueCodes } },
        select: { id: true, code: true },
      })
    }
  }
  if (found.length !== uniqueCodes.length) {
    const foundSet = new Set(found.map((a) => a.code))
    const missing = uniqueCodes.filter((c) => !foundSet.has(c))
    throw new AppError(400, 'INVALID_AMENITY', `Unknown amenity code(s): ${missing.join(', ')}`)
  }
  return found.map((a) => a.id)
}

async function syncPostgisLocations(
  tx: Prisma.TransactionClient,
  listingId: string,
  latitude: number,
  longitude: number,
  entranceLatitude: number | null,
  entranceLongitude: number | null,
): Promise<void> {
  const entLat = entranceLatitude ?? latitude
  const entLng = entranceLongitude ?? longitude

  await tx.$executeRaw(
    Prisma.sql`
      UPDATE "parking_listings"
      SET
        "location" = ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography,
        "entrance_location" = ST_SetSRID(ST_MakePoint(${entLng}, ${entLat}), 4326)::geography
      WHERE "id" = ${listingId}::uuid
    `,
  )
}

export class OwnerListingsService {
  private readonly prisma: PrismaClient
  private readonly storage: MediaStorageProvider
  private readonly maxImageSizeBytes: number
  private readonly maxImagesPerListing: number
  private subscriptionService?: SubscriptionService

  constructor(deps: {
    prisma: PrismaClient
    storage: MediaStorageProvider
    maxImageSizeBytes: number
    maxImagesPerListing: number
  }) {
    this.prisma = deps.prisma
    this.storage = deps.storage
    this.maxImageSizeBytes = deps.maxImageSizeBytes
    this.maxImagesPerListing = deps.maxImagesPerListing
  }

  setSubscriptionService(service: SubscriptionService) {
    this.subscriptionService = service
  }

  private assertValidListingId(id: string): void {
    if (!isUuid(id)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }
  }

  async createListing(ownerId: string, input: CreateListingInput) {
    const listing = await this.prisma.$transaction(async (tx) => {
      const amenityIds = await resolveAmenityIds(tx, input.amenityCodes)
      const slug = buildUniqueSlug(input.title)

      const created = await tx.parkingListing.create({
        data: {
          ownerId,
          title: input.title,
          slug,
          description: input.description,
          category: input.category,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2 ?? null,
          landmark: input.landmark ?? null,
          city: input.city,
          state: input.state,
          country: input.country,
          postalCode: input.postalCode,
          latitude: input.latitude,
          longitude: input.longitude,
          entranceLatitude: input.entranceLatitude ?? null,
          entranceLongitude: input.entranceLongitude ?? null,
          entranceInstructions: input.entranceInstructions ?? null,
          contactName: input.contactName ?? null,
          contactPhone: input.contactPhone ?? null,
          contactEmail: input.contactEmail ?? null,
          rules: input.rules ?? null,
          currency: input.currency,
          paymentPolicy: input.paymentPolicy,
          acceptingBookings: input.acceptingBookings,
          bufferMinutes: input.bufferMinutes,
          gracePeriodMinutes: input.gracePeriodMinutes,
          overtimeMultiplier: input.overtimeMultiplier,
          freeCancellationMinutes: input.freeCancellationMinutes,
          status: ListingStatus.DRAFT,
          capacities: {
            create: input.capacities.map((c) => ({
              vehicleType: c.vehicleType,
              totalCapacity: c.totalCapacity,
              maxHeightCm: c.maxHeightCm ?? null,
              notes: c.notes ?? null,
            })),
          },
          pricing: {
            create: input.pricing.map((p) => ({
              vehicleType: p.vehicleType ?? null,
              hourlyRate: p.hourlyRate,
              dailyRate: p.dailyRate ?? null,
              overnightRate: p.overnightRate ?? null,
              minDurationMinutes: p.minDurationMinutes,
              additionalCharges: p.additionalCharges ?? null,
              additionalChargesNote: p.additionalChargesNote ?? null,
              currency: p.currency ?? input.currency,
            })),
          },
          amenities: {
            create: amenityIds.map((amenityId) => ({ amenityId })),
          },
          operatingHours: {
            create: input.operatingHours.map((oh) => {
              const isOvernight =
                !oh.isClosed && !oh.is24Hours && oh.openTime && oh.closeTime
                  ? isOvernightRange(oh.openTime, oh.closeTime)
                  : false
              return {
                dayOfWeek: oh.dayOfWeek,
                isClosed: oh.isClosed,
                is24Hours: oh.is24Hours,
                openTime: oh.isClosed || oh.is24Hours ? null : (oh.openTime ?? null),
                closeTime: oh.isClosed || oh.is24Hours ? null : (oh.closeTime ?? null),
                isOvernight,
              }
            }),
          },
        },
      })

      await syncPostgisLocations(
        tx,
        created.id,
        input.latitude,
        input.longitude,
        input.entranceLatitude ?? null,
        input.entranceLongitude ?? null,
      )

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: created.id },
        include: LISTING_FULL_INCLUDE,
      })
    })

    return serializeOwnerOrAdminListing(listing)
  }

  async listOwnerListings(ownerId: string, query: OwnerListQuery) {
    const where: Prisma.ParkingListingWhereInput = {
      ownerId,
      ...(query.status ? { status: query.status } : {}),
    }

    const skip = (query.page - 1) * query.limit

    const statuses = Object.values(ListingStatus)
    const [items, total, ...statusCounts] = await Promise.all([
      this.prisma.parkingListing.findMany({
        where,
        include: LISTING_FULL_INCLUDE,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.parkingListing.count({ where }),
      ...statuses.map((status) =>
        this.prisma.parkingListing.count({ where: { ownerId, status } }),
      ),
    ])

    const counts: Record<ListingStatus, number> = {
      DRAFT: 0,
      PENDING_REVIEW: 0,
      APPROVED: 0,
      REJECTED: 0,
      SUSPENDED: 0,
    }
    statuses.forEach((status, idx) => {
      counts[status] = statusCounts[idx] ?? 0
    })

    return {
      listings: items.map((item) => serializeOwnerOrAdminListing(item)),
      summary: {
        total: Object.values(counts).reduce((a, b) => a + b, 0),
        byStatus: counts,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getOwnerListingById(ownerId: string, listingId: string) {
    this.assertValidListingId(listingId)

    const listing = await this.prisma.parkingListing.findFirst({
      where: { id: listingId, ownerId },
      include: LISTING_FULL_INCLUDE,
    })

    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    return serializeOwnerOrAdminListing(listing)
  }

  async updateListing(ownerId: string, listingId: string, input: UpdateListingInput) {
    this.assertValidListingId(listingId)

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parkingListing.findFirst({
        where: { id: listingId, ownerId },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (existing.status === ListingStatus.SUSPENDED) {
        throw new AppError(
          409,
          'LISTING_SUSPENDED',
          'Suspended listings cannot be edited by owners. Please contact an administrator.',
        )
      }

      const nextLat = input.latitude ?? Number(existing.latitude)
      const nextLng = input.longitude ?? Number(existing.longitude)
      const nextEntLat =
        input.entranceLatitude !== undefined
          ? input.entranceLatitude
          : existing.entranceLatitude !== null
            ? Number(existing.entranceLatitude)
            : null
      const nextEntLng =
        input.entranceLongitude !== undefined
          ? input.entranceLongitude
          : existing.entranceLongitude !== null
            ? Number(existing.entranceLongitude)
            : null

      // Controlled resubmission workflow: editing an APPROVED listing sends it back to PENDING_REVIEW
      const shouldTransitionToReview = existing.status === ListingStatus.APPROVED
      const nextStatus = shouldTransitionToReview ? ListingStatus.PENDING_REVIEW : existing.status

      const currencyToUse = input.currency ?? existing.currency

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.addressLine1 !== undefined ? { addressLine1: input.addressLine1 } : {}),
          ...(input.addressLine2 !== undefined ? { addressLine2: input.addressLine2 } : {}),
          ...(input.landmark !== undefined ? { landmark: input.landmark } : {}),
          ...(input.city !== undefined ? { city: input.city } : {}),
          ...(input.state !== undefined ? { state: input.state } : {}),
          ...(input.country !== undefined ? { country: input.country } : {}),
          ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
          ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
          ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
          ...(input.entranceLatitude !== undefined
            ? { entranceLatitude: input.entranceLatitude }
            : {}),
          ...(input.entranceLongitude !== undefined
            ? { entranceLongitude: input.entranceLongitude }
            : {}),
          ...(input.entranceInstructions !== undefined
            ? { entranceInstructions: input.entranceInstructions }
            : {}),
          ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
          ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
          ...(input.contactEmail !== undefined ? { contactEmail: input.contactEmail } : {}),
          ...(input.rules !== undefined ? { rules: input.rules } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.paymentPolicy !== undefined ? { paymentPolicy: input.paymentPolicy } : {}),
          ...(input.acceptingBookings !== undefined
            ? { acceptingBookings: input.acceptingBookings }
            : {}),
          ...(input.bufferMinutes !== undefined ? { bufferMinutes: input.bufferMinutes } : {}),
          ...(input.gracePeriodMinutes !== undefined
            ? { gracePeriodMinutes: input.gracePeriodMinutes }
            : {}),
          ...(input.overtimeMultiplier !== undefined
            ? { overtimeMultiplier: input.overtimeMultiplier }
            : {}),
          ...(input.freeCancellationMinutes !== undefined
            ? { freeCancellationMinutes: input.freeCancellationMinutes }
            : {}),
          status: nextStatus,
          ...(shouldTransitionToReview ? { submittedAt: new Date() } : {}),
        },
      })

      if (input.capacities !== undefined) {
        await tx.parkingCapacity.deleteMany({ where: { listingId } })
        if (input.capacities.length > 0) {
          await tx.parkingCapacity.createMany({
            data: input.capacities.map((c) => ({
              listingId,
              vehicleType: c.vehicleType,
              totalCapacity: c.totalCapacity,
              maxHeightCm: c.maxHeightCm ?? null,
              notes: c.notes ?? null,
            })),
          })
        }
      }

      if (input.pricing !== undefined) {
        const previousPricing = await tx.parkingPricing.findMany({ where: { listingId } })
        await tx.parkingPricing.deleteMany({ where: { listingId } })
        if (input.pricing.length > 0) {
          await tx.parkingPricing.createMany({
            data: input.pricing.map((p) => ({
              listingId,
              vehicleType: p.vehicleType ?? null,
              hourlyRate: p.hourlyRate,
              dailyRate: p.dailyRate ?? null,
              overnightRate: p.overnightRate ?? null,
              minDurationMinutes: p.minDurationMinutes,
              additionalCharges: p.additionalCharges ?? null,
              additionalChargesNote: p.additionalChargesNote ?? null,
              currency: p.currency ?? currencyToUse,
            })),
          })

          // Preserve immutable pricing history whenever an owner changes rates
          for (const nextRule of input.pricing) {
            const prevMatch = previousPricing.find(
              (pr) => (pr.vehicleType ?? null) === (nextRule.vehicleType ?? null),
            )
            const prevHourlyPaise = prevMatch ? decimalToPaise(prevMatch.hourlyRate) : null
            const nextHourlyPaise = decimalToPaise(nextRule.hourlyRate)
            const prevDailyPaise =
              prevMatch?.dailyRate != null ? decimalToPaise(prevMatch.dailyRate) : null
            const nextDailyPaise =
              nextRule.dailyRate != null ? decimalToPaise(nextRule.dailyRate) : null
            if (prevHourlyPaise !== nextHourlyPaise || prevDailyPaise !== nextDailyPaise) {
              await tx.listingPricingHistory.create({
                data: {
                  listingId,
                  vehicleType: nextRule.vehicleType ?? null,
                  previousHourlyRatePaise: prevHourlyPaise,
                  newHourlyRatePaise: nextHourlyPaise,
                  previousDailyRatePaise: prevDailyPaise,
                  newDailyRatePaise: nextDailyPaise,
                  changedByUserId: ownerId,
                  source: 'OWNER_MANUAL',
                  note: 'Updated via Owner Listing Management.',
                },
              })
            }
          }
        }
      }

      if (input.amenityCodes !== undefined) {
        const amenityIds = await resolveAmenityIds(tx, input.amenityCodes)
        await tx.listingAmenity.deleteMany({ where: { listingId } })
        if (amenityIds.length > 0) {
          await tx.listingAmenity.createMany({
            data: amenityIds.map((amenityId) => ({ listingId, amenityId })),
          })
        }
      }

      if (input.operatingHours !== undefined) {
        await tx.parkingOperatingHours.deleteMany({ where: { listingId } })
        if (input.operatingHours.length > 0) {
          await tx.parkingOperatingHours.createMany({
            data: input.operatingHours.map((oh) => {
              const isOvernight =
                !oh.isClosed && !oh.is24Hours && oh.openTime && oh.closeTime
                  ? isOvernightRange(oh.openTime, oh.closeTime)
                  : false
              return {
                listingId,
                dayOfWeek: oh.dayOfWeek,
                isClosed: oh.isClosed,
                is24Hours: oh.is24Hours,
                openTime: oh.isClosed || oh.is24Hours ? null : (oh.openTime ?? null),
                closeTime: oh.isClosed || oh.is24Hours ? null : (oh.closeTime ?? null),
                isOvernight,
              }
            }),
          })
        }
      }

      if (
        input.latitude !== undefined ||
        input.longitude !== undefined ||
        input.entranceLatitude !== undefined ||
        input.entranceLongitude !== undefined
      ) {
        await syncPostgisLocations(tx, listingId, nextLat, nextLng, nextEntLat, nextEntLng)
      }

      if (shouldTransitionToReview) {
        await tx.listingApprovalHistory.create({
          data: {
            listingId,
            actorUserId: ownerId,
            previousStatus: ListingStatus.APPROVED,
            newStatus: ListingStatus.PENDING_REVIEW,
            reason: 'Listing modified by owner after approval; queued for re-verification.',
          },
        })
      }

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    return serializeOwnerOrAdminListing(updated)
  }

  async deleteListing(ownerId: string, listingId: string): Promise<void> {
    this.assertValidListingId(listingId)

    const existing = await this.prisma.parkingListing.findFirst({
      where: { id: listingId, ownerId },
      include: { images: { select: { storageKey: true } } },
    })

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    if (
      existing.status !== ListingStatus.DRAFT &&
      existing.status !== ListingStatus.REJECTED
    ) {
      throw new AppError(
        409,
        'LISTING_NOT_DELETABLE',
        `Only DRAFT or REJECTED listings can be deleted (current status: ${existing.status}).`,
      )
    }

    await this.prisma.parkingListing.delete({
      where: { id: listingId },
    })

    // Best-effort cleanup of stored media files after DB deletion commits
    await Promise.allSettled(
      existing.images.map((img) => this.storage.deleteObject(img.storageKey)),
    )
  }

  async submitListing(ownerId: string, listingId: string) {
    this.assertValidListingId(listingId)

    // Phase 8: Enforce owner subscription maxActiveListings entitlement (non-destructive)
    if (this.subscriptionService) {
      await this.subscriptionService.assertOwnerCanSubmitListing(ownerId, listingId)
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.parkingListing.findFirst({
        where: { id: listingId, ownerId },
        include: {
          capacities: true,
          pricing: true,
          images: true,
        },
      })

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (
        existing.status !== ListingStatus.DRAFT &&
        existing.status !== ListingStatus.REJECTED
      ) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Cannot submit listing while status is ${existing.status}.`,
        )
      }

      const missingRequirements: string[] = []
      if (!existing.title.trim() || !existing.description.trim()) {
        missingRequirements.push('title and description')
      }
      if (!existing.addressLine1.trim() || !existing.city.trim()) {
        missingRequirements.push('street address and city')
      }
      if (existing.capacities.length === 0) {
        missingRequirements.push('at least one vehicle type capacity')
      }
      if (existing.pricing.length === 0) {
        missingRequirements.push('at least one pricing rule')
      }
      if (existing.images.length === 0) {
        missingRequirements.push('at least one parking image')
      }

      if (missingRequirements.length > 0) {
        throw new AppError(
          400,
          'INCOMPLETE_LISTING',
          `Please complete required listing details before submitting: ${missingRequirements.join(', ')}.`,
          { missingRequirements },
        )
      }

      await tx.parkingListing.update({
        where: { id: listingId },
        data: {
          status: ListingStatus.PENDING_REVIEW,
          submittedAt: new Date(),
          rejectionReason: null,
        },
      })

      await tx.listingApprovalHistory.create({
        data: {
          listingId,
          actorUserId: ownerId,
          previousStatus: existing.status,
          newStatus: ListingStatus.PENDING_REVIEW,
          reason:
            existing.status === ListingStatus.REJECTED
              ? 'Resubmitted by owner after addressing feedback.'
              : 'Submitted by owner for initial moderation review.',
        },
      })

      return tx.parkingListing.findUniqueOrThrow({
        where: { id: listingId },
        include: LISTING_FULL_INCLUDE,
      })
    })

    return serializeOwnerOrAdminListing(updated)
  }

  async uploadImage(
    ownerId: string,
    listingId: string,
    file: Express.Multer.File | undefined,
    altText?: string,
  ) {
    this.assertValidListingId(listingId)

    if (!file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Please attach an image file in the "image" field.')
    }

    const existing = await this.prisma.parkingListing.findFirst({
      where: { id: listingId, ownerId },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    })

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    if (existing.status === ListingStatus.SUSPENDED) {
      throw new AppError(409, 'LISTING_SUSPENDED', 'Cannot modify images of a suspended listing.')
    }

    if (existing.images.length >= this.maxImagesPerListing) {
      throw new AppError(
        400,
        'MAX_IMAGES_EXCEEDED',
        `Maximum of ${this.maxImagesPerListing} images allowed per parking listing.`,
      )
    }

    const validated = validateUploadedImageBuffer(
      file.buffer,
      file.mimetype,
      this.maxImageSizeBytes,
    )

    const stored = await this.storage.saveListingImage({
      listingId,
      buffer: file.buffer,
      mimeType: validated.mimeType,
      extension: validated.extension,
    })

    const isFirst = existing.images.length === 0
    const nextSortOrder =
      existing.images.length > 0
        ? Math.max(...existing.images.map((i) => i.sortOrder)) + 1
        : 0

    try {
      const created = await this.prisma.parkingImage.create({
        data: {
          listingId,
          storageKey: stored.storageKey,
          publicUrl: stored.publicUrl,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          altText: altText?.trim().slice(0, 240) || null,
          isPrimary: isFirst,
          sortOrder: nextSortOrder,
        },
      })

      return {
        id: created.id,
        publicUrl: created.publicUrl,
        mimeType: created.mimeType,
        fileSizeBytes: created.fileSizeBytes,
        altText: created.altText,
        isPrimary: created.isPrimary,
        sortOrder: created.sortOrder,
        createdAt: created.createdAt.toISOString(),
      }
    } catch (error) {
      await this.storage.deleteObject(stored.storageKey).catch(() => {})
      throw error
    }
  }

  async deleteImage(ownerId: string, listingId: string, imageId: string): Promise<void> {
    this.assertValidListingId(listingId)
    if (!isUuid(imageId)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking image not found.')
    }

    const storageKeyToDelete = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.parkingListing.findFirst({
        where: { id: listingId, ownerId },
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      })

      if (!listing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      if (listing.status === ListingStatus.SUSPENDED) {
        throw new AppError(409, 'LISTING_SUSPENDED', 'Cannot modify images of a suspended listing.')
      }

      const target = listing.images.find((img) => img.id === imageId)
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Parking image not found.')
      }

      await tx.parkingImage.delete({ where: { id: imageId } })

      // If primary image was deleted, promote the next image automatically
      if (target.isPrimary) {
        const replacement = listing.images.find((img) => img.id !== imageId)
        if (replacement) {
          await tx.parkingImage.update({
            where: { id: replacement.id },
            data: { isPrimary: true },
          })
        }
      }

      return target.storageKey
    })

    await this.storage.deleteObject(storageKeyToDelete).catch(() => {})
  }

  async setPrimaryImage(ownerId: string, listingId: string, imageId: string) {
    this.assertValidListingId(listingId)
    if (!isUuid(imageId)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking image not found.')
    }

    return this.prisma.$transaction(async (tx) => {
      const listing = await tx.parkingListing.findFirst({
        where: { id: listingId, ownerId },
        include: { images: true },
      })

      if (!listing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      const target = listing.images.find((img) => img.id === imageId)
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Parking image not found.')
      }

      await tx.parkingImage.updateMany({
        where: { listingId },
        data: { isPrimary: false },
      })

      const updated = await tx.parkingImage.update({
        where: { id: imageId },
        data: { isPrimary: true },
      })

      return {
        id: updated.id,
        publicUrl: updated.publicUrl,
        isPrimary: updated.isPrimary,
        sortOrder: updated.sortOrder,
      }
    })
  }

  async reorderImages(ownerId: string, listingId: string, imageIds: string[]) {
    this.assertValidListingId(listingId)

    return this.prisma.$transaction(async (tx) => {
      const listing = await tx.parkingListing.findFirst({
        where: { id: listingId, ownerId },
        include: { images: true },
      })

      if (!listing) {
        throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
      }

      const existingIds = new Set(listing.images.map((i) => i.id))
      if (imageIds.length !== existingIds.size || imageIds.some((id) => !existingIds.has(id))) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'imageIds must contain every image belonging to this listing exactly once.',
        )
      }

      for (let idx = 0; idx < imageIds.length; idx += 1) {
        await tx.parkingImage.update({
          where: { id: imageIds[idx] },
          data: { sortOrder: idx },
        })
      }

      const ordered = await tx.parkingImage.findMany({
        where: { listingId },
        orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
      })

      return ordered.map((img) => ({
        id: img.id,
        publicUrl: img.publicUrl,
        isPrimary: img.isPrimary,
        sortOrder: img.sortOrder,
      }))
    })
  }
}
