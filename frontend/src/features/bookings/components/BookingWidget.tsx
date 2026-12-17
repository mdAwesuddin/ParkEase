import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { CouponInput } from '@/features/growth/components/CouponComponents'
import { useGetMyLoyaltyQuery } from '@/features/growth/growthApi'
import {
  formatPrice,
  formatVehicleTypeLabel,
  type ListingVehicleType,
  type PublicListingDto,
} from '@/features/parking/parkingTypes'
import {
  useCreateBookingMutation,
  useGetBookingQuoteMutation,
} from '../bookingApi'
import {
  PAYMENT_POLICY_LABELS,
  type AvailabilityDto,
  type BookingQuoteDto,
  type PaymentMethodChoice,
} from '../bookingTypes'
import { PricingBreakdownCard } from './PricingBreakdownCard'

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function makeDefaultLocalTime(offsetMinutes: number): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000)
  d.setSeconds(0, 0)
  return toLocalDateTimeInputValue(d)
}

interface BookingWidgetProps {
  listing: PublicListingDto
}

export function BookingWidget({ listing }: BookingWidgetProps) {
  const navigate = useNavigate()
  const auth = useAppSelector((state) => state.auth)

  const firstVehicle: ListingVehicleType = listing.capacities[0]?.vehicleType ?? 'SEDAN'
  const [vehicleType, setVehicleType] = useState<ListingVehicleType>(firstVehicle)
  const [startLocal, setStartLocal] = useState(() => makeDefaultLocalTime(15))
  const [endLocal, setEndLocal] = useState(() => makeDefaultLocalTime(135))
  const [plateNumber, setPlateNumber] = useState('')
  const [vehicleMakeModel, setVehicleMakeModel] = useState('')
  const [paymentMode, setPaymentMode] = useState<PaymentMethodChoice>(
    listing.paymentPolicy === 'UPFRONT' ? 'UPFRONT' : 'AFTER_PARKING',
  )

  const [quoteData, setQuoteData] = useState<{
    availability: AvailabilityDto
    quote: BookingQuoteDto
  } | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [couponDraft, setCouponDraft] = useState('')
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null)
  const [couponError, setCouponError] = useState<string | null>(null)
  const [loyaltyPointsInput, setLoyaltyPointsInput] = useState('')

  const [getQuote, { isLoading: isQuoting }] = useGetBookingQuoteMutation()
  const [createBooking, { isLoading: isCreating }] = useCreateBookingMutation()

  const isCustomerLoggedIn = Boolean(auth.user?.roles.includes('CUSTOMER'))
  const { data: loyaltySummary } = useGetMyLoyaltyQuery(undefined, { skip: !isCustomerLoggedIn })

  const parsedLoyaltyPoints =
    loyaltyPointsInput.trim() && Number(loyaltyPointsInput) > 0
      ? Math.floor(Number(loyaltyPointsInput))
      : undefined

  const handleCheckAvailabilityAndQuote = async (overrideCouponCode?: string | null) => {
    setErrorMessage(null)
    setCouponError(null)
    setQuoteData(null)
    const startDate = new Date(startLocal)
    const endDate = new Date(endLocal)
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      setErrorMessage('Please enter valid start and end dates.')
      return
    }
    const effectiveCoupon =
      overrideCouponCode !== undefined ? overrideCouponCode : appliedCouponCode
    try {
      const res = await getQuote({
        listingId: listing.id,
        vehicleType,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        paymentMode: listing.paymentPolicy === 'BOTH' ? paymentMode : undefined,
        ...(effectiveCoupon ? { couponCode: effectiveCoupon } : {}),
        ...(parsedLoyaltyPoints ? { loyaltyPointsToRedeem: parsedLoyaltyPoints } : {}),
      }).unwrap()
      setQuoteData(res)
      if (effectiveCoupon) {
        setAppliedCouponCode(effectiveCoupon)
      }
    } catch (err) {
      const apiErr = extractApiError(err)
      if (apiErr.code.startsWith('COUPON_')) {
        setCouponError(apiErr.message)
        if (overrideCouponCode) setAppliedCouponCode(null)
      } else {
        setErrorMessage(apiErr.message)
      }
    }
  }

  const handleConfirmBooking = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!isCustomerLoggedIn) {
      navigate('/user/login', { state: { from: `/parking/${listing.id}` } })
      return
    }

    if (plateNumber.trim().length < 3) {
      setErrorMessage('Please enter your vehicle registration plate number.')
      return
    }

    const startDate = new Date(startLocal)
    const endDate = new Date(endLocal)
    const idempotencyKey =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `pq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

    try {
      const res = await createBooking({
        listingId: listing.id,
        vehicleType,
        vehiclePlateNumber: plateNumber.trim().toUpperCase(),
        vehicleMakeModel: vehicleMakeModel.trim() || null,
        startTime: startDate.toISOString(),
        endTime: endDate.toISOString(),
        paymentMode: listing.paymentPolicy === 'BOTH' ? paymentMode : undefined,
        idempotencyKey,
        ...(appliedCouponCode ? { couponCode: appliedCouponCode } : {}),
        ...(parsedLoyaltyPoints ? { loyaltyPointsToRedeem: parsedLoyaltyPoints } : {}),
      }).unwrap()
      navigate(`/bookings/${res.booking.id}`)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="p-5 sm:p-6 space-y-5">
        <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Starting Rate
            </p>
            <p className="font-heading text-3xl font-extrabold text-brand-navy tabular-nums">
              {formatPrice(listing.startingHourlyRate, listing.currency)}
              <span className="text-sm font-medium text-slate-500"> / hour</span>
            </p>
          </div>
          <Badge variant="teal">{listing.totalCapacity} bays</Badge>
        </div>

        <div className="rounded-xl border border-slate-200 bg-surface-soft px-3.5 py-2.5 text-xs space-y-1">
          <p className="font-bold text-brand-navy flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-teal" />
            {PAYMENT_POLICY_LABELS[listing.paymentPolicy]}
          </p>
          <p className="text-[11px] text-slate-600">
            Free cancellation up to {listing.freeCancellationMinutes}m before start ·{' '}
            {listing.gracePeriodMinutes}m checkout grace period.
          </p>
        </div>

        {!listing.acceptingBookings ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            This parking facility is temporarily not accepting new online reservations.
          </div>
        ) : (
          <form onSubmit={handleConfirmBooking} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="booking-vehicle-type">Vehicle Type *</Label>
              <select
                id="booking-vehicle-type"
                value={vehicleType}
                onChange={(e) => {
                  setVehicleType(e.target.value as ListingVehicleType)
                  setQuoteData(null)
                }}
                className="flex h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand-navy"
              >
                {listing.capacities.map((c) => (
                  <option key={c.vehicleType} value={c.vehicleType}>
                    {formatVehicleTypeLabel(c.vehicleType)} ({c.totalCapacity} bays)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="booking-start-time">Start Date &amp; Time *</Label>
                <Input
                  id="booking-start-time"
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => {
                    setStartLocal(e.target.value)
                    setQuoteData(null)
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="booking-end-time">End Date &amp; Time *</Label>
                <Input
                  id="booking-end-time"
                  type="datetime-local"
                  value={endLocal}
                  min={startLocal}
                  onChange={(e) => {
                    setEndLocal(e.target.value)
                    setQuoteData(null)
                  }}
                  required
                />
              </div>
            </div>

            {listing.paymentPolicy === 'BOTH' && (
              <div className="space-y-1.5">
                <Label htmlFor="booking-payment-mode">Payment Preference</Label>
                <select
                  id="booking-payment-mode"
                  value={paymentMode}
                  onChange={(e) => {
                    setPaymentMode(e.target.value as PaymentMethodChoice)
                    setQuoteData(null)
                  }}
                  className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-brand-navy"
                >
                  <option value="AFTER_PARKING">Pay After Parking (Instant Confirmation)</option>
                  <option value="UPFRONT">Upfront Payment (Temporary Hold)</option>
                </select>
              </div>
            )}

            {isCustomerLoggedIn && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-surface-soft/70 p-3.5">
                <CouponInput
                  value={couponDraft}
                  appliedCode={appliedCouponCode}
                  appliedDiscountPaise={
                    quoteData?.quote.discountBreakdown?.find((d) => d.source === 'COUPON')
                      ?.discountPaise ?? 0
                  }
                  isValidating={isQuoting}
                  errorMessage={couponError}
                  onChange={setCouponDraft}
                  onApply={(code) => void handleCheckAvailabilityAndQuote(code)}
                  onRemove={() => {
                    setAppliedCouponCode(null)
                    setCouponDraft('')
                    setCouponError(null)
                    void handleCheckAvailabilityAndQuote(null)
                  }}
                />

                {loyaltySummary?.account.canRedeem && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                    <Label htmlFor="booking-loyalty-pts" className="text-xs">
                      Redeem Loyalty Points (Available: {loyaltySummary.account.pointsBalance} pts)
                    </Label>
                    <Input
                      id="booking-loyalty-pts"
                      type="number"
                      min={0}
                      max={loyaltySummary.account.pointsBalance}
                      placeholder={`Min ${loyaltySummary.program.minPointsToRedeem} pts`}
                      value={loyaltyPointsInput}
                      onChange={(e) => {
                        setLoyaltyPointsInput(e.target.value)
                        setQuoteData(null)
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isQuoting}
              onClick={() => void handleCheckAvailabilityAndQuote()}
            >
              {isQuoting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Checking Live Availability…
                </>
              ) : (
                <>
                  <CalendarClock className="h-4 w-4 text-brand-teal" />
                  Check Availability &amp; Price Quote
                </>
              )}
            </Button>

            {quoteData && (
              <div className="space-y-3">
                {quoteData.availability.available ? (
                  <div className="flex items-center gap-2 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3 py-2 text-xs font-semibold text-brand-navy">
                    <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                    Available! {quoteData.availability.remainingCapacity} of{' '}
                    {quoteData.availability.totalCapacity} bays open for this window.
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {quoteData.availability.reason ?? 'Unavailable for selected time window.'}
                  </div>
                )}

                <PricingBreakdownCard
                  currency={quoteData.quote.currency}
                  durationMinutes={quoteData.quote.billableDurationMinutes}
                  baseAmountPaise={quoteData.quote.baseAmountPaise}
                  additionalChargesPaise={quoteData.quote.additionalChargesPaise}
                  additionalChargesNote={quoteData.quote.additionalChargesNote}
                  discountPaise={quoteData.quote.discountPaise}
                  discountBreakdown={quoteData.quote.discountBreakdown}
                  totalAmountPaise={quoteData.quote.totalAmountPaise}
                  paymentPolicy={quoteData.quote.paymentPolicy}
                  selectedPaymentMode={quoteData.quote.selectedPaymentMode}
                  amountPayableNowPaise={quoteData.quote.amountPayableNowPaise}
                  amountPayableLaterPaise={quoteData.quote.amountPayableLaterPaise}
                />
              </div>
            )}

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <Label htmlFor="booking-plate">Vehicle Registration Number *</Label>
                <Input
                  id="booking-plate"
                  placeholder="e.g. KA01AB1234"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="booking-make-model">Vehicle Make / Model (Optional)</Label>
                <Input
                  id="booking-make-model"
                  placeholder="e.g. Tata Nexon EV"
                  value={vehicleMakeModel}
                  onChange={(e) => setVehicleMakeModel(e.target.value)}
                />
              </div>
            </div>

            {(listing.paymentPolicy === 'UPFRONT' ||
              (listing.paymentPolicy === 'BOTH' && paymentMode === 'UPFRONT')) && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                Upfront bookings create a temporary reservation hold in{' '}
                <strong>PENDING_PAYMENT</strong> status. Online payment gateway collection launches
                in Phase 5.
              </p>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {errorMessage}
              </p>
            )}

            {isCustomerLoggedIn ? (
              <Button
                type="submit"
                className="w-full h-12"
                disabled={isCreating || (quoteData !== null && !quoteData.availability.available)}
              >
                {isCreating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Confirming Reservation…
                  </>
                ) : listing.paymentPolicy === 'UPFRONT' ||
                  (listing.paymentPolicy === 'BOTH' && paymentMode === 'UPFRONT') ? (
                  'Create Temporary Hold'
                ) : (
                  'Confirm Parking Reservation'
                )}
              </Button>
            ) : (
              <Button type="button" className="w-full h-12" asChild>
                <Link to="/user/login">Sign In as Driver to Reserve</Link>
              </Button>
            )}
          </form>
        )}
      </CardContent>
    </Card>
  )
}
