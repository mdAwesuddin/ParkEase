import { useState, type ChangeEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Save,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { ListingAIWriter } from '@/features/ai/components/ListingAIWriter'
import { CoordinatePickerMap } from '@/features/parking/components/CoordinatePickerMap'
import {
  useCreateOwnerListingMutation,
  useDeleteListingImageMutation,
  useGetAmenitiesQuery,
  useGetOwnerListingByIdQuery,
  useReorderListingImagesMutation,
  useSetPrimaryListingImageMutation,
  useSubmitOwnerListingMutation,
  useUpdateOwnerListingMutation,
  useUploadListingImageMutation,
} from '@/features/parking/parkingApi'
import {
  DAYS_OF_WEEK,
  LISTING_STATUS_META,
  LISTING_VEHICLE_TYPE_OPTIONS,
  PARKING_CATEGORY_OPTIONS,
  type CreateOrUpdateListingPayload,
  type ListingImageDto,
  type ListingVehicleType,
  type OwnerListingDto,
  type ParkingCategory,
} from '@/features/parking/parkingTypes'

const WIZARD_STEPS = [
  '1. Basics',
  '2. Location & Entrance',
  '3. Capacities',
  '4. Pricing',
  '5. Amenities & Hours',
  '6. Photos & Submit',
] as const

interface CapacityRow {
  vehicleType: ListingVehicleType
  enabled: boolean
  totalCapacity: string
  maxHeightCm: string
  notes: string
}

interface PricingRow {
  vehicleType: ListingVehicleType | ''
  hourlyRate: string
  dailyRate: string
  overnightRate: string
  minDurationMinutes: string
  additionalCharges: string
  additionalChargesNote: string
}

interface HoursRow {
  dayOfWeek: number
  isClosed: boolean
  is24Hours: boolean
  openTime: string
  closeTime: string
}

function buildInitialCapacities(existing?: OwnerListingDto): CapacityRow[] {
  const byType = new Map(existing?.capacities.map((c) => [c.vehicleType, c]) ?? [])
  return LISTING_VEHICLE_TYPE_OPTIONS.map((opt) => {
    const found = byType.get(opt.value)
    return {
      vehicleType: opt.value,
      enabled: Boolean(found) || (!existing && opt.value === 'SEDAN'),
      totalCapacity: found ? String(found.totalCapacity) : opt.value === 'SEDAN' ? '25' : '10',
      maxHeightCm: found?.maxHeightCm ? String(found.maxHeightCm) : '',
      notes: found?.notes ?? '',
    }
  })
}

function buildInitialPricing(existing?: OwnerListingDto): PricingRow[] {
  if (existing && existing.pricing.length > 0) {
    return existing.pricing.map((p) => ({
      vehicleType: p.vehicleType ?? '',
      hourlyRate: String(p.hourlyRate),
      dailyRate: p.dailyRate !== null && p.dailyRate !== undefined ? String(p.dailyRate) : '',
      overnightRate:
        p.overnightRate !== null && p.overnightRate !== undefined ? String(p.overnightRate) : '',
      minDurationMinutes: String(p.minDurationMinutes),
      additionalCharges:
        p.additionalCharges !== null && p.additionalCharges !== undefined
          ? String(p.additionalCharges)
          : '',
      additionalChargesNote: p.additionalChargesNote ?? '',
    }))
  }
  return [
    {
      vehicleType: '',
      hourlyRate: '6',
      dailyRate: '24',
      overnightRate: '16',
      minDurationMinutes: '60',
      additionalCharges: '',
      additionalChargesNote: '',
    },
  ]
}

function buildInitialHours(existing?: OwnerListingDto): HoursRow[] {
  const byDay = new Map(existing?.operatingHours.map((h) => [h.dayOfWeek, h]) ?? [])
  return DAYS_OF_WEEK.map((_label, idx) => {
    const found = byDay.get(idx)
    if (found) {
      return {
        dayOfWeek: idx,
        isClosed: found.isClosed,
        is24Hours: found.is24Hours,
        openTime: found.openTime ?? '07:00',
        closeTime: found.closeTime ?? '22:00',
      }
    }
    return {
      dayOfWeek: idx,
      isClosed: false,
      is24Hours: true,
      openTime: '07:00',
      closeTime: '22:00',
    }
  })
}

interface WizardFormProps {
  initialListing?: OwnerListingDto
}

function ListingWizardForm({ initialListing }: WizardFormProps) {
  const navigate = useNavigate()
  const {
    data: amenitiesData,
    isLoading: isLoadingAmenities,
    isError: isAmenitiesError,
    refetch: refetchAmenities,
  } = useGetAmenitiesQuery()
  const availableAmenities = amenitiesData?.amenities ?? []

  const [savedListingId, setSavedListingId] = useState<string | null>(initialListing?.id ?? null)
  const [step, setStep] = useState(0)

  // Step 1: Basics
  const [title, setTitle] = useState(initialListing?.title ?? '')
  const [description, setDescription] = useState(initialListing?.description ?? '')
  const [category, setCategory] = useState<ParkingCategory>(
    initialListing?.category ?? 'COVERED_GARAGE',
  )
  const [currency, setCurrency] = useState(initialListing?.currency ?? 'INR')
  const [paymentPolicy, setPaymentPolicy] = useState<'UPFRONT' | 'AFTER_PARKING' | 'BOTH'>(
    initialListing?.paymentPolicy ?? 'AFTER_PARKING',
  )
  const [acceptingBookings, setAcceptingBookings] = useState<boolean>(
    initialListing?.acceptingBookings ?? true,
  )
  const [bufferMinutes, setBufferMinutes] = useState(
    String(initialListing?.bufferMinutes ?? 15),
  )
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState(
    String(initialListing?.gracePeriodMinutes ?? 15),
  )
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(
    String(initialListing?.overtimeMultiplier ?? 1.5),
  )
  const [freeCancellationMinutes, setFreeCancellationMinutes] = useState(
    String(initialListing?.freeCancellationMinutes ?? 60),
  )
  const [rules, setRules] = useState(initialListing?.rules ?? '')
  const [contactName, setContactName] = useState(initialListing?.contactName ?? '')
  const [contactPhone, setContactPhone] = useState(initialListing?.contactPhone ?? '')
  const [contactEmail, setContactEmail] = useState(initialListing?.contactEmail ?? '')

  // Step 2: Location & Entrance
  const [addressLine1, setAddressLine1] = useState(initialListing?.addressLine1 ?? '')
  const [addressLine2, setAddressLine2] = useState(initialListing?.addressLine2 ?? '')
  const [landmark, setLandmark] = useState(initialListing?.landmark ?? '')
  const [city, setCity] = useState(initialListing?.city ?? '')
  const [stateProvince, setStateProvince] = useState(initialListing?.state ?? '')
  const [country, setCountry] = useState(initialListing?.country ?? 'United States')
  const [postalCode, setPostalCode] = useState(initialListing?.postalCode ?? '')
  const [latitude, setLatitude] = useState(
    initialListing ? String(initialListing.latitude) : '47.6062',
  )
  const [longitude, setLongitude] = useState(
    initialListing ? String(initialListing.longitude) : '-122.3321',
  )
  const [entranceLatitude, setEntranceLatitude] = useState(
    initialListing?.entranceLatitude !== null && initialListing?.entranceLatitude !== undefined
      ? String(initialListing.entranceLatitude)
      : '',
  )
  const [entranceLongitude, setEntranceLongitude] = useState(
    initialListing?.entranceLongitude !== null && initialListing?.entranceLongitude !== undefined
      ? String(initialListing.entranceLongitude)
      : '',
  )
  const [entranceInstructions, setEntranceInstructions] = useState(
    initialListing?.entranceInstructions ?? '',
  )
  const [activePinMode, setActivePinMode] = useState<'main' | 'entrance'>('main')

  // Step 3: Capacities
  const [capacities, setCapacities] = useState<CapacityRow[]>(() =>
    buildInitialCapacities(initialListing),
  )

  // Step 4: Pricing
  const [pricingRows, setPricingRows] = useState<PricingRow[]>(() =>
    buildInitialPricing(initialListing),
  )

  // Step 5: Amenities & Hours
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    () => initialListing?.amenities.map((a) => a.code) ?? ['COVERED_PARKING', 'CCTV'],
  )
  const [hours, setHours] = useState<HoursRow[]>(() => buildInitialHours(initialListing))

  // Step 6: Photos
  const [images, setImages] = useState<ListingImageDto[]>(() => initialListing?.images ?? [])
  const [imageAltText, setImageAltText] = useState('')

  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [createListing, { isLoading: isCreating }] = useCreateOwnerListingMutation()
  const [updateListing, { isLoading: isUpdating }] = useUpdateOwnerListingMutation()
  const [submitListing, { isLoading: isSubmitting }] = useSubmitOwnerListingMutation()
  const [uploadImage, { isLoading: isUploading }] = useUploadListingImageMutation()
  const [deleteImage] = useDeleteListingImageMutation()
  const [setPrimaryImage] = useSetPrimaryListingImageMutation()
  const [reorderImages] = useReorderListingImagesMutation()

  const isSaving = isCreating || isUpdating

  const buildPayload = (): CreateOrUpdateListingPayload | null => {
    const parsedLat = Number(latitude)
    const parsedLng = Number(longitude)
    if (!title.trim() || title.trim().length < 3) {
      setErrorMessage('Parking name must be at least 3 characters.')
      return null
    }
    if (!description.trim() || description.trim().length < 10) {
      setErrorMessage('Description must be at least 10 characters.')
      return null
    }
    if (!addressLine1.trim() || !city.trim() || !stateProvince.trim() || !postalCode.trim()) {
      setErrorMessage('Street address, city, state, and postal code are required.')
      return null
    }
    if (!Number.isFinite(parsedLat)) {
      setErrorMessage('Latitude must be a valid number.')
      return null
    }
    if (!Number.isFinite(parsedLng)) {
      setErrorMessage('Longitude must be a valid number.')
      return null
    }

    const enabledCapacities = capacities
      .filter((c) => c.enabled)
      .map((c) => ({
        vehicleType: c.vehicleType,
        totalCapacity: Number(c.totalCapacity),
        maxHeightCm: c.maxHeightCm.trim() ? Number(c.maxHeightCm) : null,
        notes: c.notes.trim() || null,
      }))

    if (enabledCapacities.length === 0) {
      setErrorMessage('Enable at least one supported vehicle type with capacity > 0.')
      return null
    }

    if (enabledCapacities.some((c) => !Number.isInteger(c.totalCapacity) || c.totalCapacity < 1)) {
      setErrorMessage('Each enabled vehicle type must have a whole-number capacity of at least 1.')
      return null
    }

    if (pricingRows.length === 0) {
      setErrorMessage('Add at least one pricing rule.')
      return null
    }

    const mappedPricing = pricingRows.map((p) => ({
      vehicleType: p.vehicleType ? (p.vehicleType as ListingVehicleType) : null,
      hourlyRate: Number(p.hourlyRate),
      dailyRate: p.dailyRate.trim() ? Number(p.dailyRate) : null,
      overnightRate: p.overnightRate.trim() ? Number(p.overnightRate) : null,
      minDurationMinutes: Number(p.minDurationMinutes) || 60,
      additionalCharges: p.additionalCharges.trim() ? Number(p.additionalCharges) : null,
      additionalChargesNote: p.additionalChargesNote.trim() || null,
      currency,
    }))

    if (mappedPricing.some((p) => !Number.isFinite(p.hourlyRate) || p.hourlyRate < 0)) {
      setErrorMessage('Hourly rate must be a valid non-negative number.')
      return null
    }

    const entLat = entranceLatitude.trim() ? Number(entranceLatitude) : null
    const entLng = entranceLongitude.trim() ? Number(entranceLongitude) : null
    if ((entLat !== null) !== (entLng !== null)) {
      setErrorMessage('Provide both entrance latitude and entrance longitude, or leave both blank.')
      return null
    }

    return {
      title: title.trim(),
      description: description.trim(),
      category,
      addressLine1: addressLine1.trim(),
      addressLine2: addressLine2.trim() || null,
      landmark: landmark.trim() || null,
      city: city.trim(),
      state: stateProvince.trim(),
      country: country.trim() || 'United States',
      postalCode: postalCode.trim(),
      latitude: parsedLat,
      longitude: parsedLng,
      entranceLatitude: entLat,
      entranceLongitude: entLng,
      entranceInstructions: entranceInstructions.trim() || null,
      contactName: contactName.trim() || null,
      contactPhone: contactPhone.trim() || null,
      contactEmail: contactEmail.trim() || null,
      rules: rules.trim() || null,
      currency,
      paymentPolicy,
      acceptingBookings,
      bufferMinutes: Math.max(0, Number(bufferMinutes) || 0),
      gracePeriodMinutes: Math.max(0, Number(gracePeriodMinutes) || 0),
      overtimeMultiplier: Math.max(1, Number(overtimeMultiplier) || 1.5),
      freeCancellationMinutes: Math.max(0, Number(freeCancellationMinutes) || 0),
      capacities: enabledCapacities,
      pricing: mappedPricing,
      amenityCodes: selectedAmenities,
      operatingHours: hours.map((h) => ({
        dayOfWeek: h.dayOfWeek,
        isClosed: h.isClosed,
        is24Hours: h.is24Hours,
        openTime: h.isClosed || h.is24Hours ? null : h.openTime,
        closeTime: h.isClosed || h.is24Hours ? null : h.closeTime,
      })),
    }
  }

  const persistDraft = async (): Promise<string | null> => {
    setErrorMessage(null)
    setFeedback(null)
    const payload = buildPayload()
    if (!payload) return null

    try {
      if (savedListingId) {
        const res = await updateListing({ id: savedListingId, body: payload }).unwrap()
        setImages(res.listing.images)
        setFeedback('Listing changes saved.')
        return res.listing.id
      }
      const res = await createListing(payload).unwrap()
      setSavedListingId(res.listing.id)
      setImages(res.listing.images)
      setFeedback('Parking listing draft created! You can now upload photos and submit for review.')
      return res.listing.id
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
      return null
    }
  }

  const handleImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setErrorMessage(null)
    setFeedback(null)

    let targetId = savedListingId
    if (!targetId) {
      targetId = await persistDraft()
      if (!targetId) return
    }

    try {
      const res = await uploadImage({
        listingId: targetId,
        file,
        altText: imageAltText.trim() || undefined,
      }).unwrap()
      setImages((prev) => [...prev, res.image])
      setImageAltText('')
      setFeedback('Photo uploaded successfully.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleSetPrimary = async (imageId: string) => {
    if (!savedListingId) return
    setErrorMessage(null)
    try {
      await setPrimaryImage({ listingId: savedListingId, imageId }).unwrap()
      setImages((prev) => prev.map((img) => ({ ...img, isPrimary: img.id === imageId })))
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleDeleteImage = async (imageId: string) => {
    if (!savedListingId) return
    setErrorMessage(null)
    try {
      await deleteImage({ listingId: savedListingId, imageId }).unwrap()
      setImages((prev) => {
        const remaining = prev.filter((img) => img.id !== imageId)
        if (remaining.length > 0 && !remaining.some((img) => img.isPrimary)) {
          remaining[0] = { ...remaining[0]!, isPrimary: true }
        }
        return remaining
      })
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleMoveImage = async (index: number, direction: -1 | 1) => {
    if (!savedListingId) return
    const nextIdx = index + direction
    if (nextIdx < 0 || nextIdx >= images.length) return
    const copy = [...images]
    const [moved] = copy.splice(index, 1)
    if (!moved) return
    copy.splice(nextIdx, 0, moved)
    setImages(copy)
    try {
      await reorderImages({
        listingId: savedListingId,
        imageIds: copy.map((i) => i.id),
      }).unwrap()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleSubmitForReview = async () => {
    setErrorMessage(null)
    setFeedback(null)
    const targetId = await persistDraft()
    if (!targetId) return

    if (images.length === 0) {
      setErrorMessage('Please upload at least one parking image before submitting for review.')
      return
    }

    try {
      await submitListing(targetId).unwrap()
      navigate('/owner/listings')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const toggleAmenity = (code: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    )
  }

  const parsedLatForMap = Number.isFinite(Number(latitude)) ? Number(latitude) : 47.6062
  const parsedLngForMap = Number.isFinite(Number(longitude)) ? Number(longitude) : -122.3321
  const parsedEntLatForMap =
    entranceLatitude.trim() && Number.isFinite(Number(entranceLatitude))
      ? Number(entranceLatitude)
      : null
  const parsedEntLngForMap =
    entranceLongitude.trim() && Number.isFinite(Number(entranceLongitude))
      ? Number(entranceLongitude)
      : null

  return (
    <div className="space-y-6">
      {/* Status & Feedback Banners */}
      {initialListing?.status === 'REJECTED' && initialListing.rejectionReason && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <ShieldAlert className="h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-bold">Previous Submission Rejected</p>
            <p className="mt-0.5">{initialListing.rejectionReason}</p>
            <p className="mt-1 text-red-700">
              Update the requested details below and click <strong>Submit for Review</strong> to
              resubmit.
            </p>
          </div>
        </div>
      )}

      {initialListing?.status === 'APPROVED' && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Controlled Resubmission Notice</p>
            <p className="mt-0.5">
              Saving edits to an approved listing automatically returns it to{' '}
              <strong>PENDING_REVIEW</strong> until an administrator re-verifies the updated
              information.
            </p>
          </div>
        </div>
      )}

      {/* Stepper Tabs */}
      <div className="flex flex-wrap gap-2">
        {WIZARD_STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              step === idx
                ? 'bg-brand-navy text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-teal hover:text-brand-navy'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-brand-teal/25 bg-brand-teal-soft px-4 py-3 text-xs font-semibold text-brand-navy">
          <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
          {feedback}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      {/* Step 1: Basics */}
      {step === 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Basic Parking Information</CardTitle>
            <CardDescription>
              Describe your facility clearly. Private contact details are used for operations and
              admin verification only and are never exposed publicly to drivers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="listing-title">Parking Facility Name *</Label>
                <Input
                  id="listing-title"
                  placeholder="e.g. Pioneer Square Covered Garage"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="listing-category">Parking Category *</Label>
                <select
                  id="listing-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ParkingCategory)}
                  className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-brand-navy focus:border-brand-teal focus:outline-none"
                >
                  {PARKING_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="listing-description">Description *</Label>
              <textarea
                id="listing-description"
                rows={4}
                placeholder="Describe access convenience, security, clearance, nearby landmarks, and lighting..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-brand-navy focus:border-brand-teal focus:outline-none"
              />
            </div>

            <ListingAIWriter
              title={title}
              category={category}
              city={city}
              addressLine1={addressLine1}
              landmark={landmark}
              capacities={capacities
                .filter((entry) => entry.enabled)
                .map((entry) => ({
                  vehicleType: entry.vehicleType,
                  totalCapacity: Math.max(1, Number(entry.totalCapacity) || 1),
                  maxHeightCm: entry.maxHeightCm ? Number(entry.maxHeightCm) : null,
                }))}
              amenityCodes={selectedAmenities}
              operatingHoursSummary={
                hours.every((h) => h.is24Hours)
                  ? 'Open 24/7 all days'
                  : hours.some((h) => h.is24Hours)
                    ? '24-hour access on selected days'
                    : 'Scheduled daily operating hours'
              }
              hourlyRateInr={Number(pricingRows[0]?.hourlyRate) || undefined}
              dailyRateInr={Number(pricingRows[0]?.dailyRate) || undefined}
              currency={currency}
              paymentPolicy={paymentPolicy}
              rules={rules}
              entranceInstructions={entranceInstructions}
              existingDescription={description}
              onApplyTitle={(nextTitle) => setTitle(nextTitle)}
              onApplyDescription={(nextDesc) => setDescription(nextDesc)}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="listing-rules">Parking Rules &amp; Driver Notes</Label>
                <textarea
                  id="listing-rules"
                  rows={3}
                  placeholder="e.g. Max clearance 210cm. Keep gate ticket visible."
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-brand-navy focus:border-brand-teal focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="listing-currency">Pricing Currency</Label>
                <select
                  id="listing-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-brand-navy focus:border-brand-teal focus:outline-none"
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Private Operator Contact (Admin Review Only — Hidden from Customers)
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="contact-name">Site Contact Name</Label>
                  <Input
                    id="contact-name"
                    placeholder="e.g. Jordan Lee"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contact-phone">Site Contact Phone</Label>
                  <Input
                    id="contact-phone"
                    placeholder="+1-206-555-0199"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="contact-email">Site Contact Email</Label>
                  <Input
                    id="contact-email"
                    type="email"
                    placeholder="ops@garage.example"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Location & Entrance */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle>Address, Map Pin &amp; Vehicle Entrance</CardTitle>
            <CardDescription>
              Set the exact facility coordinates and optional separate vehicle entrance coordinates
              for accurate PostGIS proximity search.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="address-line1">Street Address *</Label>
                <Input
                  id="address-line1"
                  placeholder="210 First Ave S"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="landmark">Nearby Landmark</Label>
                <Input
                  id="landmark"
                  placeholder="Near Pike Place Market"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="city">City *</Label>
                <Input
                  id="city"
                  placeholder="Seattle"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="state">State / Region *</Label>
                  <Input
                    id="state"
                    placeholder="WA"
                    value={stateProvince}
                    onChange={(e) => setStateProvince(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="postal-code">Postal Code *</Label>
                  <Input
                    id="postal-code"
                    placeholder="98104"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="country">Country *</Label>
                <Input
                  id="country"
                  placeholder="United States"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="address-line2">Suite / Gate / Block (Optional)</Label>
                <Input
                  id="address-line2"
                  placeholder="South Tower Ramp"
                  value={addressLine2}
                  onChange={(e) => setAddressLine2(e.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant={activePinMode === 'main' ? 'navy' : 'outline'}
                onClick={() => setActivePinMode('main')}
              >
                Drop Facility Pin
              </Button>
              <Button
                type="button"
                size="sm"
                variant={activePinMode === 'entrance' ? 'default' : 'outline'}
                onClick={() => setActivePinMode('entrance')}
              >
                Drop Entrance Pin
              </Button>
            </div>

            <CoordinatePickerMap
              latitude={parsedLatForMap}
              longitude={parsedLngForMap}
              entranceLatitude={parsedEntLatForMap}
              entranceLongitude={parsedEntLngForMap}
              activePinMode={activePinMode}
              onSelectCoordinate={(lat, lng) => {
                if (activePinMode === 'main') {
                  setLatitude(String(lat))
                  setLongitude(String(lng))
                } else {
                  setEntranceLatitude(String(lat))
                  setEntranceLongitude(String(lng))
                }
              }}
            />

            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label htmlFor="latitude">Facility Latitude *</Label>
                <Input
                  id="latitude"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="longitude">Facility Longitude *</Label>
                <Input
                  id="longitude"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="entrance-lat">Entrance Lat (Optional)</Label>
                <Input
                  id="entrance-lat"
                  placeholder="Optional"
                  value={entranceLatitude}
                  onChange={(e) => setEntranceLatitude(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="entrance-lng">Entrance Lng (Optional)</Label>
                <Input
                  id="entrance-lng"
                  placeholder="Optional"
                  value={entranceLongitude}
                  onChange={(e) => setEntranceLongitude(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="entrance-instructions">Entrance Directions</Label>
              <Input
                id="entrance-instructions"
                placeholder="e.g. Enter via the south ramp off 1st Ave; clearance 2.1m."
                value={entranceInstructions}
                onChange={(e) => setEntranceInstructions(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Vehicle Types & Capacities */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Supported Vehicle Types &amp; Capacity</CardTitle>
            <CardDescription>
              Configure total parking capacity per vehicle category. Individual slot reservations
              will be introduced in Phase 4.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {capacities.map((row, idx) => {
              const label =
                LISTING_VEHICLE_TYPE_OPTIONS.find((o) => o.value === row.vehicleType)?.label ??
                row.vehicleType
              return (
                <div
                  key={row.vehicleType}
                  className={`rounded-2xl border p-4 transition-colors ${
                    row.enabled
                      ? 'border-brand-teal/40 bg-brand-teal-soft/30'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <label className="flex items-center gap-2.5 min-w-[200px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setCapacities((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, enabled: checked } : item,
                            ),
                          )
                        }}
                        className="h-4 w-4 accent-teal-600"
                      />
                      <span className="text-sm font-bold text-brand-navy">{label}</span>
                    </label>

                    {row.enabled && (
                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label htmlFor={`cap-${row.vehicleType}`}>Total Capacity *</Label>
                          <Input
                            id={`cap-${row.vehicleType}`}
                            type="number"
                            min={1}
                            value={row.totalCapacity}
                            onChange={(e) => {
                              const val = e.target.value
                              setCapacities((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, totalCapacity: val } : item,
                                ),
                              )
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`height-${row.vehicleType}`}>Max Height (cm)</Label>
                          <Input
                            id={`height-${row.vehicleType}`}
                            type="number"
                            placeholder="e.g. 210"
                            value={row.maxHeightCm}
                            onChange={(e) => {
                              const val = e.target.value
                              setCapacities((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, maxHeightCm: val } : item,
                                ),
                              )
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor={`notes-${row.vehicleType}`}>Notes</Label>
                          <Input
                            id={`notes-${row.vehicleType}`}
                            placeholder="Optional"
                            value={row.notes}
                            onChange={(e) => {
                              const val = e.target.value
                              setCapacities((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, notes: val } : item)),
                              )
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      )}

      {/* Step 4: Pricing Configuration */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>Pricing Configuration</CardTitle>
            <CardDescription>
              Set hourly, daily, and overnight rates, minimum duration, and optional vehicle-specific
              overrides.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pricingRows.map((row, idx) => (
              <div
                key={`pricing-${idx}`}
                className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                    Pricing Tier #{idx + 1}
                  </span>
                  {pricingRows.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600"
                      onClick={() =>
                        setPricingRows((prev) => prev.filter((_item, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`price-vt-${idx}`}>Vehicle Scope</Label>
                    <select
                      id={`price-vt-${idx}`}
                      value={row.vehicleType}
                      onChange={(e) => {
                        const val = e.target.value as ListingVehicleType | ''
                        setPricingRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, vehicleType: val } : item)),
                        )
                      }}
                      className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand-navy"
                    >
                      <option value="">All Vehicles (Default)</option>
                      {LISTING_VEHICLE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`hourly-${idx}`}>Hourly Rate ({currency}) *</Label>
                    <Input
                      id={`hourly-${idx}`}
                      type="number"
                      step="0.5"
                      min={0}
                      value={row.hourlyRate}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, hourlyRate: val } : item)),
                        )
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`daily-${idx}`}>Daily Rate ({currency})</Label>
                    <Input
                      id={`daily-${idx}`}
                      type="number"
                      step="0.5"
                      min={0}
                      placeholder="Optional"
                      value={row.dailyRate}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, dailyRate: val } : item)),
                        )
                      }}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor={`overnight-${idx}`}>Overnight Rate ({currency})</Label>
                    <Input
                      id={`overnight-${idx}`}
                      type="number"
                      step="0.5"
                      min={0}
                      placeholder="Optional"
                      value={row.overnightRate}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, overnightRate: val } : item,
                          ),
                        )
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`min-dur-${idx}`}>Minimum Duration (mins)</Label>
                    <Input
                      id={`min-dur-${idx}`}
                      type="number"
                      min={15}
                      step={15}
                      value={row.minDurationMinutes}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, minDurationMinutes: val } : item,
                          ),
                        )
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`add-chg-${idx}`}>Additional Charge ({currency})</Label>
                    <Input
                      id={`add-chg-${idx}`}
                      type="number"
                      min={0}
                      step="0.5"
                      placeholder="Optional"
                      value={row.additionalCharges}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, additionalCharges: val } : item,
                          ),
                        )
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`add-note-${idx}`}>Additional Charge Note</Label>
                    <Input
                      id={`add-note-${idx}`}
                      placeholder="e.g. Late gate fee"
                      value={row.additionalChargesNote}
                      onChange={(e) => {
                        const val = e.target.value
                        setPricingRows((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, additionalChargesNote: val } : item,
                          ),
                        )
                      }}
                    />
                  </div>
                </div>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setPricingRows((prev) => [
                  ...prev,
                  {
                    vehicleType: 'EV',
                    hourlyRate: '80',
                    dailyRate: '400',
                    overnightRate: '',
                    minDurationMinutes: '60',
                    additionalCharges: '',
                    additionalChargesNote: '',
                  },
                ])
              }
            >
              + Add Vehicle-Specific Pricing Rule
            </Button>

            <div className="pt-4 border-t border-slate-200 space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-navy">
                Payment Policy &amp; Reservation Rules
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="listing-payment-policy">Owner Payment Policy</Label>
                  <select
                    id="listing-payment-policy"
                    value={paymentPolicy}
                    onChange={(e) =>
                      setPaymentPolicy(e.target.value as 'UPFRONT' | 'AFTER_PARKING' | 'BOTH')
                    }
                    className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand-navy"
                  >
                    <option value="AFTER_PARKING">After Parking (Pay at Check-Out)</option>
                    <option value="UPFRONT">Upfront Payment (Temporary Hold)</option>
                    <option value="BOTH">Both (Customer Choice)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="listing-buffer-mins">Turnaround Buffer (mins)</Label>
                  <Input
                    id="listing-buffer-mins"
                    type="number"
                    min={0}
                    max={120}
                    value={bufferMinutes}
                    onChange={(e) => setBufferMinutes(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="listing-grace-mins">Checkout Grace Period (mins)</Label>
                  <Input
                    id="listing-grace-mins"
                    type="number"
                    min={0}
                    max={120}
                    value={gracePeriodMinutes}
                    onChange={(e) => setGracePeriodMinutes(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="listing-overtime-mult">Overtime Rate Multiplier</Label>
                  <Input
                    id="listing-overtime-mult"
                    type="number"
                    step="0.1"
                    min={1}
                    max={5}
                    value={overtimeMultiplier}
                    onChange={(e) => setOvertimeMultiplier(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="listing-cancel-cutoff">Free Cancellation Cutoff (mins)</Label>
                  <Input
                    id="listing-cancel-cutoff"
                    type="number"
                    min={0}
                    max={10080}
                    value={freeCancellationMinutes}
                    onChange={(e) => setFreeCancellationMinutes(e.target.value)}
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-brand-navy cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acceptingBookings}
                      onChange={(e) => setAcceptingBookings(e.target.checked)}
                      className="h-4 w-4 accent-teal-600"
                    />
                    Accepting Online Bookings
                  </label>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5: Amenities & Operating Hours */}
      {step === 4 && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Amenities &amp; Facilities</CardTitle>
              <CardDescription>
                Select all structured facilities available at this parking location.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingAmenities ? (
                <p className="text-sm text-slate-500">Loading available amenities...</p>
              ) : isAmenitiesError ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <span>Could not load amenities from the server.</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void refetchAmenities()}
                  >
                    Retry
                  </Button>
                </div>
              ) : availableAmenities.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No amenities found yet. Restart the backend or run database seeding to populate
                  default amenities.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {availableAmenities.map((amenity) => {
                    const selected = selectedAmenities.includes(amenity.code)
                    return (
                      <button
                        key={amenity.code}
                        type="button"
                        onClick={() => toggleAmenity(amenity.code)}
                        className={`rounded-2xl border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-brand-teal bg-brand-teal-soft/50 text-brand-navy'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <p className="text-sm font-bold">{amenity.name}</p>
                        {amenity.description && (
                          <p className="mt-0.5 text-xs text-slate-500">{amenity.description}</p>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Operating Hours</CardTitle>
                  <CardDescription>
                    Supports 24/7 operation, closed days, and overnight schedules (closing time
                    earlier than opening time).
                  </CardDescription>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setHours((prev) =>
                      prev.map((h) => ({ ...h, isClosed: false, is24Hours: true })),
                    )
                  }
                >
                  Set All Days 24/7
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {hours.map((row, idx) => (
                <div
                  key={row.dayOfWeek}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                >
                  <span className="w-24 text-sm font-bold text-brand-navy">
                    {DAYS_OF_WEEK[row.dayOfWeek]}
                  </span>
                  <div className="flex items-center gap-4 text-xs font-semibold text-slate-600">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.is24Hours}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setHours((prev) =>
                            prev.map((h, i) =>
                              i === idx
                                ? { ...h, is24Hours: checked, isClosed: checked ? false : h.isClosed }
                                : h,
                            ),
                          )
                        }}
                      />
                      24 Hours
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={row.isClosed}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setHours((prev) =>
                            prev.map((h, i) =>
                              i === idx
                                ? { ...h, isClosed: checked, is24Hours: checked ? false : h.is24Hours }
                                : h,
                            ),
                          )
                        }}
                      />
                      Closed
                    </label>
                  </div>

                  {!row.isClosed && !row.is24Hours && (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        aria-label={`${DAYS_OF_WEEK[row.dayOfWeek]} open time`}
                        value={row.openTime}
                        onChange={(e) => {
                          const val = e.target.value
                          setHours((prev) =>
                            prev.map((h, i) => (i === idx ? { ...h, openTime: val } : h)),
                          )
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      />
                      <span className="text-xs text-slate-400">to</span>
                      <input
                        type="time"
                        aria-label={`${DAYS_OF_WEEK[row.dayOfWeek]} close time`}
                        value={row.closeTime}
                        onChange={(e) => {
                          const val = e.target.value
                          setHours((prev) =>
                            prev.map((h, i) => (i === idx ? { ...h, closeTime: val } : h)),
                          )
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      />
                      {row.closeTime < row.openTime && (
                        <Badge variant="amber">Overnight</Badge>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Step 6: Photos & Submit */}
      {step === 5 && (
        <Card>
          <CardHeader>
            <CardTitle>Parking Photos &amp; Submission</CardTitle>
            <CardDescription>
              Upload up to 8 JPEG, PNG, or WebP photos (max 5 MB each). At least one photo is
              required before submitting for administrator review.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-2xl border border-dashed border-slate-300 bg-surface-soft p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="image-alt-text">Photo Caption / Alt Text (Optional)</Label>
                  <Input
                    id="image-alt-text"
                    placeholder="e.g. Main entrance ramp and height clearance sign"
                    value={imageAltText}
                    onChange={(e) => setImageAltText(e.target.value)}
                  />
                </div>
                <div>
                  <Label
                    htmlFor="listing-photo-upload"
                    className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 text-sm font-semibold text-white hover:bg-brand-navy/90 transition-colors"
                  >
                    {isUploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Uploading Photo…
                      </>
                    ) : (
                      <>
                        <ImagePlus className="h-4 w-4 text-brand-teal" />
                        Upload Parking Photo
                      </>
                    )}
                  </Label>
                  <input
                    id="listing-photo-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={isUploading}
                    onChange={(e) => void handleImageFileChange(e)}
                  />
                </div>
              </div>
              {!savedListingId && (
                <p className="text-xs text-slate-500">
                  Selecting a photo will automatically save your draft first, then upload the image.
                </p>
              )}
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {images.map((img, idx) => (
                  <div
                    key={img.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white flex flex-col"
                  >
                    <div className="relative h-40 bg-slate-100">
                      <img
                        src={img.publicUrl}
                        alt={img.altText ?? `Listing photo ${idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      {img.isPrimary && (
                        <div className="absolute top-2 left-2">
                          <Badge variant="teal">Primary Photo</Badge>
                        </div>
                      )}
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {!img.isPrimary && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2.5 text-xs"
                            onClick={() => void handleSetPrimary(img.id)}
                          >
                            <Star className="h-3.5 w-3.5 text-brand-amber" />
                            Set Primary
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          aria-label="Move photo earlier"
                          disabled={idx === 0}
                          onClick={() => void handleMoveImage(idx, -1)}
                        >
                          <ChevronUp className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0"
                          aria-label="Move photo later"
                          disabled={idx === images.length - 1}
                          onClick={() => void handleMoveImage(idx, 1)}
                        >
                          <ChevronDown className="h-4 w-4" />
                        </Button>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 px-2 text-red-600 hover:bg-red-50"
                        aria-label="Delete photo"
                        onClick={() => void handleDeleteImage(img.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Footer Wizard Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ArrowLeft className="h-4 w-4" />
            Previous
          </Button>
          {step < WIZARD_STEPS.length - 1 && (
            <Button
              type="button"
              variant="navy"
              onClick={() => setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1))}
            >
              Next Step
              <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={isSaving || isSubmitting}
            onClick={() => void persistDraft()}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save Draft
              </>
            )}
          </Button>

          {(!initialListing ||
            initialListing.status === 'DRAFT' ||
            initialListing.status === 'REJECTED') && (
            <Button
              type="button"
              disabled={isSaving || isSubmitting}
              onClick={() => void handleSubmitForReview()}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit for Review
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export function OwnerListingWizardPage() {
  const { id } = useParams<{ id: string }>()
  const isEditing = Boolean(id)

  const { data, isLoading, isError } = useGetOwnerListingByIdQuery(id ?? '', {
    skip: !isEditing,
  })

  const listing = data?.listing

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-12 max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/owner/listings"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to My Parking Spaces
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
                {isEditing ? 'Edit Parking Listing' : 'Create Parking Listing'}
              </h1>
              {listing && (
                <Badge variant={LISTING_STATUS_META[listing.status].badgeVariant}>
                  {LISTING_STATUS_META[listing.status].label}
                </Badge>
              )}
            </div>
          </div>
        </div>

        {isEditing && isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading listing details…
          </div>
        ) : isEditing && (isError || !listing) ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Parking listing not found or you do not have access to edit it.
              </p>
              <Button variant="outline" asChild>
                <Link to="/owner/listings">Return to My Listings</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <ListingWizardForm key={listing?.id ?? 'new'} initialListing={listing} />
        )}
      </main>
    </div>
  )
}
