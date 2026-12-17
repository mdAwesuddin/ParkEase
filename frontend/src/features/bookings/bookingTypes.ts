import type { ListingVehicleType } from '@/features/parking/parkingTypes'

export type PaymentPolicy = 'UPFRONT' | 'AFTER_PARKING' | 'BOTH'
export type PaymentMethodChoice = 'UPFRONT' | 'AFTER_PARKING'

export type BookingStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'NO_SHOW'

export type PaymentStatus =
  | 'NOT_REQUIRED'
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'PAYMENT_DUE'
  | 'PARTIALLY_PAID'

export interface AvailabilityDto {
  available: boolean
  listingId: string
  vehicleType: ListingVehicleType
  totalCapacity: number
  occupiedCapacity: number
  remainingCapacity: number
  bufferMinutes: number
  operatingHoursOk: boolean
  reason?: string
}

export interface BookingQuoteDto {
  currency: string
  vehicleType: ListingVehicleType
  requestedDurationMinutes: number
  billableDurationMinutes: number
  minDurationMinutes: number
  pricingStrategy: 'HOURLY' | 'DAILY' | 'OVERNIGHT'
  hourlyRatePaise: number
  dailyRatePaise: number | null
  overnightRatePaise: number | null
  baseAmountPaise: number
  additionalChargesPaise: number
  additionalChargesNote: string | null
  discountPaise: number
  totalAmountPaise: number
  paymentPolicy: PaymentPolicy
  selectedPaymentMode: PaymentMethodChoice
  amountPayableNowPaise: number
  amountPayableLaterPaise: number
  gracePeriodMinutes: number
  overtimeMultiplier: number
  freeCancellationMinutes: number
  bufferMinutes: number
  formattedBase: string
  formattedAdditional: string
  formattedDiscount: string
  formattedTotal: string
  formattedPayableNow: string
  formattedPayableLater: string
  discountBreakdown?: Array<{
    source: 'COUPON' | 'OWNER_PROMOTION' | 'LOYALTY_POINTS'
    label: string
    discountPaise: number
    code?: string
    points?: number
  }>
}

export interface BookingDto {
  id: string
  bookingReference: string
  listingId: string
  customerId: string
  vehicleType: ListingVehicleType
  vehiclePlateNumber: string
  vehicleMakeModel: string | null
  startTime: string
  endTime: string
  durationMinutes: number
  status: BookingStatus
  paymentPolicy: PaymentPolicy
  selectedPaymentMode: PaymentMethodChoice
  paymentStatus: PaymentStatus
  currency: string
  pricing: {
    baseAmountPaise: number
    additionalChargesPaise: number
    discountPaise: number
    totalAmountPaise: number
    amountPayableNowPaise: number
    amountPayableLaterPaise: number
    overtimeMinutes: number
    overtimeAmountPaise: number
    finalAmountPaise: number | null
    formattedTotal: string
    formattedFinal: string
    snapshot: Record<string, unknown>
  }
  cancellationReason: string | null
  cancelledAt: string | null
  rescheduleCount: number
  holdExpiresAt: string | null
  createdAt: string
  updatedAt: string
  listing: {
    id: string
    title: string
    slug: string
    addressLine1: string
    city: string
    state: string
    postalCode: string
    latitude: number
    longitude: number
    entranceInstructions: string | null
    businessName: string
    ownerId?: string
    ownerEmail?: string
  }
  customer: {
    id: string
    displayName: string | null
    email?: string
  }
  reservationHold: {
    id: string
    status: string
    expiresAt: string
    releasedAt: string | null
  } | null
  accessCredential: {
    id: string
    status: 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED'
    validFrom: string
    validUntil: string
    usedAt: string | null
    revokedAt: string | null
  } | null
  parkingSession: {
    id: string
    status: 'ACTIVE' | 'COMPLETED'
    checkedInAt: string
    checkedOutAt: string | null
    actualDurationMinutes: number | null
    gracePeriodAppliedMinutes: number | null
    overtimeMinutes: number
    overtimeAmountPaise: number
    finalAmountPaise: number | null
    verificationMethod: string
    notes: string | null
  } | null
  paymentObligation: {
    id: string
    currency: string
    estimatedAmountPaise: number
    finalAmountPaise: number | null
    paidAmountPaise: number
    dueAmountPaise: number
    formattedDue: string
    status: PaymentStatus
    dueAt: string | null
    notes: string | null
  } | null
  paymentRecords: Array<{
    id: string
    provider: string
    amountPaise: number
    currency: string
    status: PaymentStatus
    failureReason: string | null
    createdAt: string
  }>
  statusHistory: Array<{
    id: string
    previousStatus: BookingStatus | null
    newStatus: BookingStatus
    reason: string | null
    actorEmail?: string
    createdAt: string
  }>
}

export interface ParkingSessionListItemDto {
  id: string
  bookingId: string
  bookingReference: string
  listingId: string
  listingTitle: string
  vehicleType: ListingVehicleType
  vehiclePlateNumber: string
  status: 'ACTIVE' | 'COMPLETED'
  verificationMethod: string
  checkedInAt: string
  checkedOutAt: string | null
  actualDurationMinutes: number | null
  gracePeriodAppliedMinutes: number | null
  overtimeMinutes: number
  overtimeAmountPaise: number
  finalAmountPaise: number | null
  formattedFinal: string | null
  notes: string | null
}

export interface BookingQrCredentialDto {
  bookingId: string
  bookingReference: string
  qrToken: string
  status: string
  validFrom: string
  validUntil: string
}

export interface EntryVerificationDto {
  valid: boolean
  canCheckIn: boolean
  canCheckOut: boolean
  verificationMethod: 'QR' | 'MANUAL_REFERENCE'
  message: string
  booking: BookingDto
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; badgeVariant: 'neutral' | 'amber' | 'teal' | 'outline' | 'default' }
> = {
  PENDING_PAYMENT: { label: 'Pending Payment', badgeVariant: 'amber' },
  CONFIRMED: { label: 'Confirmed', badgeVariant: 'teal' },
  ACTIVE: { label: 'Active Session', badgeVariant: 'default' },
  COMPLETED: { label: 'Completed', badgeVariant: 'neutral' },
  CANCELLED: { label: 'Cancelled', badgeVariant: 'outline' },
  EXPIRED: { label: 'Expired', badgeVariant: 'outline' },
  NO_SHOW: { label: 'No Show', badgeVariant: 'outline' },
}

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeVariant: 'neutral' | 'amber' | 'teal' | 'outline' | 'default' }
> = {
  NOT_REQUIRED: { label: 'Not Required', badgeVariant: 'neutral' },
  PENDING: { label: 'Payment Pending', badgeVariant: 'amber' },
  PAID: { label: 'Paid', badgeVariant: 'teal' },
  FAILED: { label: 'Failed', badgeVariant: 'outline' },
  REFUND_PENDING: { label: 'Refund Pending', badgeVariant: 'amber' },
  REFUNDED: { label: 'Refunded', badgeVariant: 'neutral' },
  PAYMENT_DUE: { label: 'Payment Due', badgeVariant: 'amber' },
  PARTIALLY_PAID: { label: 'Partially Paid', badgeVariant: 'amber' },
}

export const PAYMENT_POLICY_LABELS: Record<PaymentPolicy, string> = {
  AFTER_PARKING: 'Pay After Parking (at check-out)',
  UPFRONT: 'Upfront Payment Required (Hold)',
  BOTH: 'Flexible (Upfront Hold or Pay After Parking)',
}

export function formatPaise(paise: number | null | undefined, currency = 'INR'): string {
  if (paise === null || paise === undefined || Number.isNaN(paise)) return '—'
  const symbol =
    currency === 'INR' ? '₹' : currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : `${currency} `
  const abs = Math.abs(paise)
  const major = Math.floor(abs / 100)
  const minor = abs % 100
  const sign = paise < 0 ? '-' : ''
  return `${sign}${symbol}${major}.${String(minor).padStart(2, '0')}`
}

export function formatBookingDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDurationMinutes(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '—'
  const hrs = Math.floor(minutes / 60)
  const mins = minutes % 60
  if (hrs === 0) return `${mins}m`
  if (mins === 0) return `${hrs}h`
  return `${hrs}h ${mins}m`
}
