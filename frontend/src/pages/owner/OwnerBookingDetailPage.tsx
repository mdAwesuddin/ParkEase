import { useState } from 'react'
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
  LogIn,
  LogOut,
  Receipt,
} from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { extractApiError } from '@/features/auth/authApi'
import {
  useCheckInBookingMutation,
  useCheckOutBookingMutation,
  useGetOwnerBookingByIdQuery,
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
import { formatVehicleTypeLabel } from '@/features/parking/parkingTypes'

export function OwnerBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, isLoading, isError } = useGetOwnerBookingByIdQuery(id ?? '', { skip: !id })
  const [checkIn, { isLoading: isCheckingIn }] = useCheckInBookingMutation()
  const [checkOut, { isLoading: isCheckingOut }] = useCheckOutBookingMutation()

  const [notes, setNotes] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const booking = data?.booking

  const handleCheckIn = async () => {
    if (!booking) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await checkIn({
        id: booking.id,
        bookingReference: booking.bookingReference,
        notes: notes.trim() || undefined,
      }).unwrap()
      setNotes('')
      setFeedback('Customer checked in! Parking session is now ACTIVE.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleCheckOut = async () => {
    if (!booking) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      const res = await checkOut({
        id: booking.id,
        notes: notes.trim() || undefined,
      }).unwrap()
      setNotes('')
      setFeedback(
        `Check-out completed. Server-calculated final charge: ${res.checkoutSummary.formattedFinal} (Overtime: ${res.checkoutSummary.overtimeMinutes}m).`,
      )
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-5xl space-y-6">
        <Link
          to="/owner/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Owner Bookings
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading booking details…
          </div>
        ) : isError || !booking ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Booking not found or belongs to another facility owner.
              </p>
              <Button variant="outline" asChild>
                <Link to="/owner/bookings">Return to Owner Bookings</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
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

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <CalendarClock className="h-4 w-4 text-brand-teal" />
                    Vehicle &amp; Window
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-slate-500">Driver Name</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {booking.customer.displayName ?? 'Verified Parqorbit Driver'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Vehicle</p>
                    <p className="font-bold text-brand-navy mt-0.5 flex items-center gap-1.5">
                      <Car className="h-3.5 w-3.5 text-brand-teal" />
                      {formatVehicleTypeLabel(booking.vehicleType)} · {booking.vehiclePlateNumber}
                    </p>
                  </div>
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
                </CardContent>
              </Card>

              {booking.parkingSession && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Clock className="h-4 w-4 text-brand-teal" />
                      Parking Session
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
                          : 'Active'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Actual Duration</p>
                      <p className="font-bold text-brand-navy mt-0.5">
                        {formatDurationMinutes(booking.parkingSession.actualDurationMinutes)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Verification Method</p>
                      <p className="font-bold text-brand-navy mt-0.5">
                        {booking.parkingSession.verificationMethod}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Receipt className="h-4 w-4 text-brand-teal" />
                    Authoritative Charges &amp; Payment Obligation
                  </CardTitle>
                  <CardDescription>
                    Charges are calculated strictly on the server. Payment status cannot be manually
                    overridden by owners.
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
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-brand-navy">
                          Obligation Due: {booking.paymentObligation.formattedDue}
                        </p>
                        {booking.paymentObligation.notes && (
                          <p className="text-slate-500">{booking.paymentObligation.notes}</p>
                        )}
                      </div>
                      <PaymentStatusBadge status={booking.paymentObligation.status} />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-[92px]">
              {(booking.status === 'CONFIRMED' || booking.status === 'ACTIVE') && (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Gate Check-In / Check-Out</CardTitle>
                    <CardDescription>
                      Perform manual reference check-in or finalize active session check-out.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Input
                      aria-label="Gate operation notes"
                      placeholder="Optional bay or exit notes…"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="text-xs"
                    />
                    {booking.status === 'CONFIRMED' && (
                      <Button
                        type="button"
                        className="w-full"
                        disabled={isCheckingIn}
                        onClick={() => void handleCheckIn()}
                      >
                        {isCheckingIn ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <LogIn className="h-4 w-4" />
                        )}
                        Check Customer In (Manual Ref)
                      </Button>
                    )}
                    {booking.status === 'ACTIVE' && (
                      <Button
                        type="button"
                        variant="navy"
                        className="w-full"
                        disabled={isCheckingOut}
                        onClick={() => void handleCheckOut()}
                      >
                        {isCheckingOut ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <LogOut className="h-4 w-4" />
                        )}
                        Check Customer Out &amp; Finalize Charges
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <History className="h-4 w-4 text-brand-teal" />
                    Status History
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {booking.statusHistory.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-slate-200 bg-surface-soft px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="flex justify-between gap-2">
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
          </div>
        )}
      </main>
    </div>
  )
}
