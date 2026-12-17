export type ListingStatus = 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'

export type ParkingCategory =
  | 'COVERED_GARAGE'
  | 'OPEN_LOT'
  | 'BASEMENT'
  | 'VALET_HUB'
  | 'EV_HUB'
  | 'MULTI_LEVEL'
  | 'RESIDENTIAL_DRIVEWAY'
  | 'COMMERCIAL_PLAZA'

export type ListingVehicleType =
  | 'TWO_WHEELER'
  | 'HATCHBACK'
  | 'SEDAN'
  | 'SUV'
  | 'EV'
  | 'COMMERCIAL'

export interface AmenityItem {
  id?: string
  code: string
  name: string
  description?: string | null
  category: string
  iconKey?: string | null
}

export interface ListingCapacityDto {
  id?: string
  vehicleType: ListingVehicleType
  totalCapacity: number
  maxHeightCm?: number | null
  notes?: string | null
}

export interface ListingPricingDto {
  id?: string
  vehicleType: ListingVehicleType | null
  hourlyRate: number
  dailyRate?: number | null
  overnightRate?: number | null
  minDurationMinutes: number
  additionalCharges?: number | null
  additionalChargesNote?: string | null
  currency: string
}

export interface ListingOperatingHoursDto {
  id?: string
  dayOfWeek: number
  isClosed: boolean
  is24Hours: boolean
  openTime?: string | null
  closeTime?: string | null
  isOvernight?: boolean
}

export interface ListingImageDto {
  id: string
  publicUrl: string
  mimeType?: string
  fileSizeBytes?: number
  altText?: string | null
  isPrimary: boolean
  sortOrder: number
  createdAt?: string
}

export interface ListingApprovalHistoryDto {
  id: string
  actorUserId: string
  actorEmail?: string
  previousStatus: ListingStatus
  newStatus: ListingStatus
  reason: string | null
  createdAt: string
}

export interface OwnerListingDto {
  id: string
  ownerId: string
  title: string
  slug: string
  description: string
  category: ParkingCategory
  addressLine1: string
  addressLine2: string | null
  landmark: string | null
  city: string
  state: string
  country: string
  postalCode: string
  latitude: number
  longitude: number
  entranceLatitude: number | null
  entranceLongitude: number | null
  entranceInstructions: string | null
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  rules: string | null
  currency: string
  paymentPolicy: 'UPFRONT' | 'AFTER_PARKING' | 'BOTH'
  acceptingBookings: boolean
  bufferMinutes: number
  gracePeriodMinutes: number
  overtimeMultiplier: number
  freeCancellationMinutes: number
  status: ListingStatus
  rejectionReason: string | null
  submittedAt: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  totalCapacity: number
  startingHourlyRate: number | null
  capacities: ListingCapacityDto[]
  images: ListingImageDto[]
  amenities: AmenityItem[]
  operatingHours: ListingOperatingHoursDto[]
  pricing: ListingPricingDto[]
  approvalHistory: ListingApprovalHistoryDto[]
  owner?: {
    id: string
    email: string
    accountStatus: string
    displayName: string | null
    businessName: string | null
    ownerVerificationStatus: string
  }
}

export interface PublicListingDto {
  id: string
  title: string
  slug: string
  description: string
  category: ParkingCategory
  addressLine1: string
  addressLine2: string | null
  landmark: string | null
  city: string
  state: string
  country: string
  postalCode: string
  latitude: number
  longitude: number
  entranceLatitude: number
  entranceLongitude: number
  entranceInstructions: string | null
  rules: string | null
  currency: string
  paymentPolicy: 'UPFRONT' | 'AFTER_PARKING' | 'BOTH'
  acceptingBookings: boolean
  bufferMinutes: number
  gracePeriodMinutes: number
  overtimeMultiplier: number
  freeCancellationMinutes: number
  publishedAt: string | null
  distanceMeters: number | null
  capacityNotice: 'OWNER_CONFIGURED_CAPACITY'
  totalCapacity: number
  startingHourlyRate: number | null
  primaryImageUrl: string | null
  operator: {
    businessName: string
    verifiedOwner: boolean
  }
  capacities: ListingCapacityDto[]
  images: ListingImageDto[]
  amenities: AmenityItem[]
  operatingHours: ListingOperatingHoursDto[]
  pricing: ListingPricingDto[]
  sponsorship?: {
    isSponsored: boolean
    badgeLabel: string | null
    placementType: string | null
    featuredListingId: string | null
  }
}

export interface PaginationMeta {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface StatusSummary {
  total: number
  byStatus: Record<ListingStatus, number>
}

export interface CreateOrUpdateListingPayload {
  title: string
  description: string
  category: ParkingCategory
  addressLine1: string
  addressLine2?: string | null
  landmark?: string | null
  city: string
  state: string
  country: string
  postalCode: string
  latitude: number
  longitude: number
  entranceLatitude?: number | null
  entranceLongitude?: number | null
  entranceInstructions?: string | null
  contactName?: string | null
  contactPhone?: string | null
  contactEmail?: string | null
  rules?: string | null
  currency: string
  paymentPolicy?: 'UPFRONT' | 'AFTER_PARKING' | 'BOTH'
  acceptingBookings?: boolean
  bufferMinutes?: number
  gracePeriodMinutes?: number
  overtimeMultiplier?: number
  freeCancellationMinutes?: number
  capacities: Array<{
    vehicleType: ListingVehicleType
    totalCapacity: number
    maxHeightCm?: number | null
    notes?: string | null
  }>
  pricing: Array<{
    vehicleType?: ListingVehicleType | null
    hourlyRate: number
    dailyRate?: number | null
    overnightRate?: number | null
    minDurationMinutes: number
    additionalCharges?: number | null
    additionalChargesNote?: string | null
    currency: string
  }>
  amenityCodes: string[]
  operatingHours: Array<{
    dayOfWeek: number
    isClosed: boolean
    is24Hours: boolean
    openTime?: string | null
    closeTime?: string | null
  }>
}

export interface PublicSearchParams {
  lat?: number
  lng?: number
  radiusKm?: number
  destination?: string
  city?: string
  vehicleType?: ListingVehicleType
  minPrice?: number
  maxPrice?: number
  category?: ParkingCategory
  amenities?: string
  covered?: boolean
  openParking?: boolean
  evCharging?: boolean
  cctv?: boolean
  security?: boolean
  access247?: boolean
  sortBy?: 'nearest' | 'price_asc' | 'price_desc'
  page?: number
  limit?: number
}

export const PARKING_CATEGORY_OPTIONS: Array<{ value: ParkingCategory; label: string }> = [
  { value: 'COVERED_GARAGE', label: 'Covered Garage' },
  { value: 'OPEN_LOT', label: 'Open Surface Lot' },
  { value: 'MULTI_LEVEL', label: 'Multi-Level Deck' },
  { value: 'BASEMENT', label: 'Basement Parking' },
  { value: 'EV_HUB', label: 'EV Charging Hub' },
  { value: 'VALET_HUB', label: 'Valet Parking Hub' },
  { value: 'COMMERCIAL_PLAZA', label: 'Commercial Plaza' },
  { value: 'RESIDENTIAL_DRIVEWAY', label: 'Residential Driveway' },
]

export const LISTING_VEHICLE_TYPE_OPTIONS: Array<{ value: ListingVehicleType; label: string }> = [
  { value: 'TWO_WHEELER', label: 'Two-Wheeler' },
  { value: 'HATCHBACK', label: 'Hatchback' },
  { value: 'SEDAN', label: 'Sedan' },
  { value: 'SUV', label: 'SUV' },
  { value: 'EV', label: 'Electric Vehicle (EV)' },
  { value: 'COMMERCIAL', label: 'Commercial / Van' },
]

export const DAYS_OF_WEEK = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export const LISTING_STATUS_META: Record<
  ListingStatus,
  { label: string; badgeVariant: 'neutral' | 'amber' | 'teal' | 'outline' | 'default' }
> = {
  DRAFT: { label: 'Draft', badgeVariant: 'neutral' },
  PENDING_REVIEW: { label: 'Pending Review', badgeVariant: 'amber' },
  APPROVED: { label: 'Approved', badgeVariant: 'teal' },
  REJECTED: { label: 'Rejected', badgeVariant: 'outline' },
  SUSPENDED: { label: 'Suspended', badgeVariant: 'default' },
}

export function formatCategoryLabel(category: ParkingCategory): string {
  return PARKING_CATEGORY_OPTIONS.find((item) => item.value === category)?.label ?? category
}

export function formatVehicleTypeLabel(vt: ListingVehicleType | null): string {
  if (!vt) return 'All Vehicles (Default)'
  return LISTING_VEHICLE_TYPE_OPTIONS.find((item) => item.value === vt)?.label ?? vt
}

export function formatPrice(amount: number | null | undefined, currency = 'USD'): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—'
  const symbol = currency === 'INR' ? '₹' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$'
  return `${symbol}${amount.toFixed(amount % 1 === 0 ? 0 : 2)}`
}

export function formatDistanceMeters(meters: number | null | undefined): string | null {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return null
  if (meters < 1000) return `${Math.round(meters)} m away`
  return `${(meters / 1000).toFixed(1)} km away`
}
