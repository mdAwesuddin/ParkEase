import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Car,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  MapPin,
  Receipt,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import {
  useCancelCustomerBookingMutation,
  useGetCustomerBookingByIdQuery,
  useGetCustomerBookingQrQuery,
  useRescheduleCustomerBookingMutation,
} from '@/features/bookings/bookingApi'
import {
  formatBookingDateTime,
  formatDurationMinutes,
} from '@/features/bookings/bookingTypes'
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from '@/features/bookings/components/BookingStatusBadge'
import { PricingBreakdownCard } from '@/features/bookings/components/PricingBreakdownCard'
import { QrCodeDisplay } from '@/features/bookings/components/QrCodeDisplay'
import { formatVehicleTypeLabel } from '@/features/parking/parkingTypes'
import { RazorpayPayButton } from '@/features/payments/components/RazorpayPayButton'
import { BookingTrustActions } from '@/features/trustOps/components/BookingTrustActions'

function toLocalInput(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function CustomerBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading, isError } = useGetCustomerBookingByIdQuery(id ?? '', { skip: !id })
  const booking = data?.booking

  const { data: qrData } = useGetCustomerBookingQrQuery(id ?? '', {
    skip: !id || booking?.status !== 'CONFIRMED',
  })

  const [cancelBooking, { isLoading: isCancelling }] = useCancelCustomerBookingMutation()
  const [rescheduleBooking, { isLoading: isRescheduling }] = useRescheduleCustomerBookingMutation()

  const [showCancelBox, setShowCancelBox] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [showRescheduleBox, setShowRescheduleBox] = useState(false)
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [rescheduleReason, setRescheduleReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const canModify =
    booking?.status === 'CONFIRMED' || booking?.status === 'PENDING_PAYMENT'

  const handleCancel = async (e: FormEvent) => {
    e.preventDefault()
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await cancelBooking({ id, reason: cancelReason.trim() || undefined }).unwrap()
      setShowCancelBox(false)
      setCancelReason('')
      setFeedback('Booking cancelled and parking capacity released.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleReschedule = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !newStart || !newEnd) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await rescheduleBooking({
        id,
        startTime: new Date(newStart).toISOString(),
        endTime: new Date(newEnd).toISOString(),
        reason: rescheduleReason.trim() || undefined,
      }).unwrap()
      setShowRescheduleBox(false)
      setRescheduleReason('')
      setFeedback('Booking rescheduled with updated availability and pricing.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-5xl space-y-6">
        <Link
          to="/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to My Bookings
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading booking details…
          </div>
        ) : isError || !booking ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">Booking not found.</p>
              <Button variant="outline" asChild>
                <Link to="/bookings">Return to My Bookings</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Details */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-extrabold text-brand-navy bg-white border border-slate-200 px-3 py-1 rounded-xl">
                    {booking.bookingReference}
                  </span>
                  <BookingStatusBadge status={booking.status} />
                  <PaymentStatusBadge status={booking.paymentStatus} />
                </div>
                <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
                  {booking.listing.title}
                </h1>
                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-brand-teal shrink-0" />
                  {booking.listing.addressLine1}, {booking.listing.city}, {booking.listing.state}{' '}
                  {booking.listing.postalCode}
                </p>
                <p className="text-xs text-slate-500">
                  Operator: <strong className="text-brand-navy">{booking.listing.businessName}</strong>
                </p>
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

              {booking.status === 'PENDING_PAYMENT' && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-3">
                  <div className="space-y-1">
                    <p className="font-bold">Temporary Reservation Hold Active</p>
                    <p>
                      {booking.holdExpiresAt ? (
                        <>
                          Your parking bay is held until{' '}
                          <strong>{formatBookingDateTime(booking.holdExpiresAt)}</strong> pending
                          verified Razorpay payment capture. Unconfirmed holds expire automatically.
                        </>
                      ) : (
                        'Complete verified Razorpay Checkout below to confirm your reservation and unlock your entry QR pass.'
                      )}
                    </p>
                  </div>
                  <RazorpayPayButton
                    mode="booking"
                    targetId={booking.id}
                    bookingId={booking.id}
                    amountFormatted={booking.pricing.formattedTotal}
                    label={`Pay ${booking.pricing.formattedTotal} to Confirm Booking`}
                  />
                </div>
              )}

              {/* Reservation Schedule & Vehicle Info */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-brand-teal" />
                    Reservation &amp; Vehicle Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-slate-500">Scheduled Start</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {formatBookingDateTime(booking.startTime)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Scheduled End</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {formatBookingDateTime(booking.endTime)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Booked Duration</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {formatDurationMinutes(booking.durationMinutes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Vehicle</p>
                    <p className="font-bold text-brand-navy mt-0.5 flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-brand-teal" />
                      {formatVehicleTypeLabel(booking.vehicleType)} · {booking.vehiclePlateNumber}
                      {booking.vehicleMakeModel ? ` (${booking.vehicleMakeModel})` : ''}
                    </p>
                  </div>
                  {booking.listing.entranceInstructions && (
                    <div className="sm:col-span-2 rounded-xl bg-surface-soft border border-slate-200 p-3">
                      <p className="font-bold text-brand-navy">Entrance Instructions</p>
                      <p className="text-slate-600 mt-0.5">{booking.listing.entranceInstructions}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Parking Session Details (when Checked In / Completed) */}
              {booking.parkingSession && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Clock className="h-4 w-4 text-brand-teal" />
                      Parking Session Record
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500">Checked In At</p>
                      <p className="font-bold text-brand-navy mt-0.5">
                        {formatBookingDateTime(booking.parkingSession.checkedInAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Checked Out At</p>
                      <p className="font-bold text-brand-navy mt-0.5">
                        {booking.parkingSession.checkedOutAt
                          ? formatBookingDateTime(booking.parkingSession.checkedOutAt)
                          : 'Currently parked (ACTIVE)'}
                      </p>
                    </div>
                    {booking.parkingSession.actualDurationMinutes !== null && (
                      <div>
                        <p className="text-slate-500">Actual Duration</p>
                        <p className="font-bold text-brand-navy mt-0.5">
                          {formatDurationMinutes(booking.parkingSession.actualDurationMinutes)}
                        </p>
                      </div>
                    )}
                    <div>
                      <p className="text-slate-500">Verification Method</p>
                      <p className="font-bold text-brand-navy mt-0.5">
                        {booking.parkingSession.verificationMethod}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Pricing Breakdown & Payment Obligation */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-brand-teal" />
                    Pricing &amp; Payment Obligation
                  </CardTitle>
                  <CardDescription>
                    Price snapshot locked at reservation time; final overtime is calculated on the
                    server at check-out.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <PricingBreakdownCard
                    currency={booking.currency}
                    durationMinutes={booking.durationMinutes}
                    baseAmountPaise={booking.pricing.baseAmountPaise}
                    additionalChargesPaise={booking.pricing.additionalChargesPaise}
                    discountPaise={booking.pricing.discountPaise}
                    overtimeMinutes={booking.pricing.overtimeMinutes}
                    overtimeAmountPaise={booking.pricing.overtimeAmountPaise}
                    totalAmountPaise={booking.pricing.totalAmountPaise}
                    finalAmountPaise={booking.pricing.finalAmountPaise}
                    paymentPolicy={booking.paymentPolicy}
                    selectedPaymentMode={booking.selectedPaymentMode}
                    amountPayableNowPaise={booking.pricing.amountPayableNowPaise}
                    amountPayableLaterPaise={booking.pricing.amountPayableLaterPaise}
                  />
                  {booking.paymentObligation && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-brand-navy">
                            Payment Obligation: {booking.paymentObligation.formattedDue}
                          </p>
                          {booking.paymentObligation.notes && (
                            <p className="text-slate-500 mt-0.5">{booking.paymentObligation.notes}</p>
                          )}
                        </div>
                        <PaymentStatusBadge status={booking.paymentObligation.status} />
                      </div>
                      {booking.paymentObligation.dueAmountPaise > 0 &&
                        booking.status !== 'PENDING_PAYMENT' &&
                        booking.status !== 'CANCELLED' &&
                        booking.status !== 'EXPIRED' && (
                          <RazorpayPayButton
                            mode="obligation"
                            targetId={booking.paymentObligation.id}
                            bookingId={booking.id}
                            amountFormatted={booking.paymentObligation.formattedDue}
                            label={`Pay Now (${booking.paymentObligation.formattedDue})`}
                          />
                        )}
                      <div className="flex justify-end">
                        <Link
                          to="/payments"
                          className="text-[11px] font-semibold text-brand-teal hover:underline"
                        >
                          View Receipts &amp; Refund History →
                        </Link>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Status History */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <History className="h-4 w-4 text-brand-teal" />
                    Booking Activity History
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {booking.statusHistory.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-slate-200 bg-surface-soft px-3.5 py-2.5 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-brand-navy">
                          {h.previousStatus ? `${h.previousStatus} → ` : ''}
                          {h.newStatus}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatBookingDateTime(h.createdAt)}
                        </span>
                      </div>
                      {h.reason && <p className="text-slate-600">{h.reason}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: QR Pass + Cancel / Reschedule Actions */}
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-[92px]">
              {booking.status === 'CONFIRMED' && qrData?.credential && (
                <QrCodeDisplay
                  qrToken={qrData.credential.qrToken}
                  bookingReference={booking.bookingReference}
                  validFrom={qrData.credential.validFrom}
                  validUntil={qrData.credential.validUntil}
                />
              )}

              {canModify && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Manage Reservation</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setNewStart(toLocalInput(booking.startTime))
                          setNewEnd(toLocalInput(booking.endTime))
                          setShowRescheduleBox((prev) => !prev)
                          setShowCancelBox(false)
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Reschedule
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-red-200 text-red-700 hover:bg-red-50"
                        onClick={() => {
                          setShowCancelBox((prev) => !prev)
                          setShowRescheduleBox(false)
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel Booking
                      </Button>
                    </div>

                    {showRescheduleBox && (
                      <form
                        onSubmit={handleReschedule}
                        className="rounded-xl border border-slate-200 bg-surface-soft p-3.5 space-y-3"
                      >
                        <div className="space-y-1">
                          <Label htmlFor="reschedule-start">New Start Time</Label>
                          <Input
                            id="reschedule-start"
                            type="datetime-local"
                            value={newStart}
                            onChange={(e) => setNewStart(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="reschedule-end">New End Time</Label>
                          <Input
                            id="reschedule-end"
                            type="datetime-local"
                            value={newEnd}
                            onChange={(e) => setNewEnd(e.target.value)}
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="reschedule-reason">Reason (Optional)</Label>
                          <Input
                            id="reschedule-reason"
                            placeholder="e.g. Updated arrival time"
                            value={rescheduleReason}
                            onChange={(e) => setRescheduleReason(e.target.value)}
                          />
                        </div>
                        <Button type="submit" size="sm" disabled={isRescheduling}>
                          {isRescheduling ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            'Confirm Reschedule'
                          )}
                        </Button>
                      </form>
                    )}

                    {showCancelBox && (
                      <form
                        onSubmit={handleCancel}
                        className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 space-y-3"
                      >
                        <p className="text-xs font-semibold text-red-800">
                          Confirm cancellation? Your entry QR pass will be revoked immediately and
                          reserved capacity will be released.
                        </p>
                        <Input
                          aria-label="Cancellation reason"
                          placeholder="Reason for cancellation (optional)"
                          value={cancelReason}
                          onChange={(e) => setCancelReason(e.target.value)}
                          className="bg-white text-xs"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="bg-red-600 hover:bg-red-700 text-white"
                          disabled={isCancelling}
                        >
                          {isCancelling ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            'Confirm Cancellation'
                          )}
                        </Button>
                      </form>
                    )}
                  </CardContent>
                </Card>
              )}

              {booking.cancellationReason && (
                <Card className="border-red-200 bg-red-50/40">
                  <CardContent className="p-4 text-xs text-red-800 space-y-1">
                    <p className="font-bold">Cancellation Details</p>
                    <p>{booking.cancellationReason}</p>
                    {booking.cancelledAt && (
                      <p className="text-[11px] text-red-600">
                        Cancelled on {formatBookingDateTime(booking.cancelledAt)}
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              <BookingTrustActions bookingId={booking.id} bookingStatus={booking.status} />
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
