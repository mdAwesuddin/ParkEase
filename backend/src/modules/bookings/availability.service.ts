import {
  AccountStatus,
  BookingStatus,
  ListingStatus,
  Prisma,
  type ParkingOperatingHours,
  type PrismaClient,
  type VehicleType,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { isUuid, parseTimeToMinutes } from '../parking/parking.validators.js'

export interface AvailabilityResult {
  available: boolean
  listingId: string
  vehicleType: VehicleType
  totalCapacity: number
  occupiedCapacity: number
  remainingCapacity: number
  bufferMinutes: number
  operatingHoursOk: boolean
  reason?: string
}

interface LockedCapacityRow {
  id: string
  total_capacity: number
}

interface CountRow {
  count: bigint
}

/**
 * Checks whether a single UTC timestamp falls within the facility's operating hours.
 * Supports 24/7 days, closed days, standard ranges, and overnight ranges (e.g. 20:00 -> 06:00).
 * If a listing has no operatingHours rows configured at all, treats the facility as open 24/7.
 */
export function isInstantWithinOperatingHours(
  instant: Date,
  hours: ParkingOperatingHours[],
): boolean {
  if (hours.length === 0) return true

  const byDay = new Map<number, ParkingOperatingHours>(hours.map((h) => [h.dayOfWeek, h]))
  const day = instant.getUTCDay()
  const mins = instant.getUTCHours() * 60 + instant.getUTCMinutes()

  const today = byDay.get(day)
  if (today) {
    if (today.is24Hours) return true
    if (!today.isClosed && today.openTime && today.closeTime) {
      const openMin = parseTimeToMinutes(today.openTime)
      const closeMin = parseTimeToMinutes(today.closeTime)
      if (!today.isOvernight && closeMin > openMin) {
        if (mins >= openMin && mins <= closeMin) return true
      } else {
        // Overnight shift starting today (openMin..1440)
        if (mins >= openMin) return true
      }
    }
  } else {
    // Unspecified day defaults to open unless explicitly closed
    return true
  }

  // Also check yesterday's overnight spillover (00:00..closeMin)
  const prevDay = (day + 6) % 7
  const yesterday = byDay.get(prevDay)
  if (
    yesterday &&
    !yesterday.isClosed &&
    !yesterday.is24Hours &&
    yesterday.isOvernight &&
    yesterday.closeTime
  ) {
    const closeMin = parseTimeToMinutes(yesterday.closeTime)
    if (mins <= closeMin) return true
  }

  return false
}

export function isWindowWithinOperatingHours(
  startTime: Date,
  endTime: Date,
  hours: ParkingOperatingHours[],
): boolean {
  if (hours.length === 0) return true

  // Check start, end (1 minute prior to end boundary), and every 60-minute sample across the interval
  if (!isInstantWithinOperatingHours(startTime, hours)) return false
  const endProbe = new Date(Math.max(startTime.getTime(), endTime.getTime() - 60_000))
  if (!isInstantWithinOperatingHours(endProbe, hours)) return false

  const stepMs = 60 * 60 * 1000
  for (let ts = startTime.getTime() + stepMs; ts < endTime.getTime(); ts += stepMs) {
    if (!isInstantWithinOperatingHours(new Date(ts), hours)) {
      return false
    }
  }
  return true
}

export class AvailabilityService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv

  constructor(deps: { prisma: PrismaClient; config: AppEnv }) {
    this.prisma = deps.prisma
    this.config = deps.config
  }

  validateTimeWindow(startTime: Date, endTime: Date, now: Date = new Date()): number {
    if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
      throw new AppError(400, 'INVALID_BOOKING_WINDOW', 'Invalid start or end timestamp.')
    }
    if (endTime.getTime() <= startTime.getTime()) {
      throw new AppError(400, 'INVALID_BOOKING_WINDOW', 'End time must be after start time.')
    }
    // Allow 5-minute clock skew for "book starting now"
    if (startTime.getTime() < now.getTime() - 5 * 60_000) {
      throw new AppError(
        400,
        'INVALID_BOOKING_WINDOW',
        'Start time cannot be in the past.',
      )
    }

    const durationMinutes = Math.ceil((endTime.getTime() - startTime.getTime()) / 60_000)
    if (durationMinutes < 15) {
      throw new AppError(
        400,
        'INVALID_BOOKING_WINDOW',
        'Minimum booking duration is 15 minutes.',
      )
    }
    const maxMinutes = this.config.BOOKING_MAX_DURATION_HOURS * 60
    if (durationMinutes > maxMinutes) {
      throw new AppError(
        400,
        'INVALID_BOOKING_WINDOW',
        `Booking duration cannot exceed ${this.config.BOOKING_MAX_DURATION_HOURS} hours.`,
      )
    }
    return durationMinutes
  }

  async countOverlappingOccupied(
    tx: Prisma.TransactionClient | PrismaClient,
    params: {
      listingId: string
      vehicleType: VehicleType
      startTime: Date
      endTime: Date
      bufferMinutes: number
      excludeBookingId?: string
      now?: Date
    },
  ): Promise<number> {
    const now = params.now ?? new Date()
    const bufferMs = Math.max(0, params.bufferMinutes) * 60_000
    const bufferedStart = new Date(params.startTime.getTime() - bufferMs)
    const bufferedEnd = new Date(params.endTime.getTime() + bufferMs)

    // Capacity is consumed ONLY by CONFIRMED, ACTIVE, or non-expired PENDING_PAYMENT bookings.
    // Expired holds (hold_expires_at <= now), CANCELLED, EXPIRED, COMPLETED, and NO_SHOW never block capacity.
    const excludeClause = params.excludeBookingId
      ? Prisma.sql`AND b.id <> ${params.excludeBookingId}::uuid`
      : Prisma.empty

    const rows = await tx.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::bigint AS count
      FROM "bookings" b
      WHERE b.listing_id = ${params.listingId}::uuid
        AND b.vehicle_type = ${params.vehicleType}::"VehicleType"
        AND (
          b.status IN (${BookingStatus.CONFIRMED}::"BookingStatus", ${BookingStatus.ACTIVE}::"BookingStatus")
          OR (
            b.status = ${BookingStatus.PENDING_PAYMENT}::"BookingStatus"
            AND b.hold_expires_at IS NOT NULL
            AND b.hold_expires_at > ${now}
          )
        )
        AND b.start_time < ${bufferedEnd}
        AND b.end_time > ${bufferedStart}
        ${excludeClause}
    `)

    return Number(rows[0]?.count ?? 0)
  }

  /**
   * Acquires a PostgreSQL row-level FOR UPDATE lock on the (listing_id, vehicle_type)
   * parking_capacities record inside an active transaction, then verifies capacity.
   * Serializes concurrent bookings for the exact same (listing, vehicleType) with zero overbooking.
   */
  async lockAndVerifyCapacityInTx(
    tx: Prisma.TransactionClient,
    params: {
      listingId: string
      vehicleType: VehicleType
      startTime: Date
      endTime: Date
      bufferMinutes: number
      operatingHours: ParkingOperatingHours[]
      excludeBookingId?: string
      now?: Date
    },
  ): Promise<AvailabilityResult> {
    const operatingHoursOk = isWindowWithinOperatingHours(
      params.startTime,
      params.endTime,
      params.operatingHours,
    )
    if (!operatingHoursOk) {
      throw new AppError(
        400,
        'OUTSIDE_OPERATING_HOURS',
        'Requested booking window falls outside the facility operating hours.',
      )
    }

    const lockedRows = await tx.$queryRaw<LockedCapacityRow[]>(Prisma.sql`
      SELECT id, total_capacity
      FROM "parking_capacities"
      WHERE listing_id = ${params.listingId}::uuid
        AND vehicle_type = ${params.vehicleType}::"VehicleType"
      FOR UPDATE
    `)

    const capRow = lockedRows[0]
    if (!capRow || capRow.total_capacity <= 0) {
      throw new AppError(
        400,
        'UNSUPPORTED_VEHICLE_TYPE',
        `This parking facility does not support ${params.vehicleType} vehicles.`,
      )
    }

    const occupied = await this.countOverlappingOccupied(tx, {
      listingId: params.listingId,
      vehicleType: params.vehicleType,
      startTime: params.startTime,
      endTime: params.endTime,
      bufferMinutes: params.bufferMinutes,
      excludeBookingId: params.excludeBookingId,
      now: params.now,
    })

    const remaining = Math.max(0, capRow.total_capacity - occupied)
    if (remaining <= 0) {
      throw new AppError(
        409,
        'CAPACITY_EXHAUSTED',
        `No ${params.vehicleType} parking spaces remain available for the selected time window.`,
      )
    }

    return {
      available: true,
      listingId: params.listingId,
      vehicleType: params.vehicleType,
      totalCapacity: capRow.total_capacity,
      occupiedCapacity: occupied,
      remainingCapacity: remaining,
      bufferMinutes: params.bufferMinutes,
      operatingHoursOk: true,
    }
  }

  async checkPublicAvailability(params: {
    listingId: string
    vehicleType: VehicleType
    startTime: Date
    endTime: Date
    excludeBookingId?: string
  }): Promise<AvailabilityResult> {
    if (!isUuid(params.listingId)) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    this.validateTimeWindow(params.startTime, params.endTime)

    const listing = await this.prisma.parkingListing.findUnique({
      where: { id: params.listingId },
      include: {
        owner: { select: { accountStatus: true } },
        capacities: true,
        operatingHours: true,
      },
    })

    if (!listing) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found.')
    }

    if (
      listing.status !== ListingStatus.APPROVED ||
      !listing.acceptingBookings ||
      listing.owner.accountStatus !== AccountStatus.ACTIVE
    ) {
      return {
        available: false,
        listingId: listing.id,
        vehicleType: params.vehicleType,
        totalCapacity: 0,
        occupiedCapacity: 0,
        remainingCapacity: 0,
        bufferMinutes: listing.bufferMinutes,
        operatingHoursOk: false,
        reason: 'This parking facility is not currently accepting bookings.',
      }
    }

    const capacityRow = listing.capacities.find((c) => c.vehicleType === params.vehicleType)
    if (!capacityRow || capacityRow.totalCapacity <= 0) {
      return {
        available: false,
        listingId: listing.id,
        vehicleType: params.vehicleType,
        totalCapacity: 0,
        occupiedCapacity: 0,
        remainingCapacity: 0,
        bufferMinutes: listing.bufferMinutes,
        operatingHoursOk: true,
        reason: `Vehicle type ${params.vehicleType} is not supported at this facility.`,
      }
    }

    const operatingHoursOk = isWindowWithinOperatingHours(
      params.startTime,
      params.endTime,
      listing.operatingHours,
    )
    if (!operatingHoursOk) {
      return {
        available: false,
        listingId: listing.id,
        vehicleType: params.vehicleType,
        totalCapacity: capacityRow.totalCapacity,
        occupiedCapacity: 0,
        remainingCapacity: 0,
        bufferMinutes: listing.bufferMinutes,
        operatingHoursOk: false,
        reason: 'Requested booking window falls outside facility operating hours.',
      }
    }

    const occupied = await this.countOverlappingOccupied(this.prisma, {
      listingId: listing.id,
      vehicleType: params.vehicleType,
      startTime: params.startTime,
      endTime: params.endTime,
      bufferMinutes: listing.bufferMinutes,
      excludeBookingId: params.excludeBookingId,
    })

    const remaining = Math.max(0, capacityRow.totalCapacity - occupied)
    return {
      available: remaining > 0,
      listingId: listing.id,
      vehicleType: params.vehicleType,
      totalCapacity: capacityRow.totalCapacity,
      occupiedCapacity: occupied,
      remainingCapacity: remaining,
      bufferMinutes: listing.bufferMinutes,
      operatingHoursOk: true,
      ...(remaining <= 0
        ? { reason: 'All spaces for this vehicle type are currently booked for this window.' }
        : {}),
    }
  }
}
