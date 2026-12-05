import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Clock, History, Loader2, LogOut, Receipt, ShieldCheck } from 'lucide-react'
import { useAppDispatch } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'
import { useGetAdminBookingByIdQuery } from '@/features/bookings/bookingApi'
import {
  formatBookingDateTime,
  formatDurationMinutes,
  formatPaise,
} from '@/features/bookings/bookingTypes'
import {
  BookingStatusBadge,
  PaymentStatusBadge,
} from '@/features/bookings/components/BookingStatusBadge'
import { PricingBreakdownCard } from '@/features/bookings/components/PricingBreakdownCard'
import { formatVehicleTypeLabel } from '@/features/parking/parkingTypes'

export function AdminBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const { data, isLoading, isError } = useGetAdminBookingByIdQuery(id ?? '', { skip: !id })
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const booking = data?.booking

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container h-[70px] flex items-center justify-between">
          <Link to="/admin/portal" aria-label="Parqorbit Admin Portal">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-3">
            <Badge variant="default">ADMIN AUDIT</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="container py-8 lg:py-10 max-w-5xl space-y-6">
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Bookings
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading booking audit details…
          </div>
        ) : isError || !booking ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">Booking not found.</p>
              <Button variant="outline" asChild>
                <Link to="/admin/bookings">Return to Bookings</Link>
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

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-brand-teal" />
                    Parties &amp; Vehicle Audit
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <p className="text-slate-500">Customer Email</p>
                    <p className="font-bold text-brand-navy mt-0.5">{booking.customer.email}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Owner Email</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {booking.listing.ownerEmail ?? booking.listing.businessName}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Vehicle</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {formatVehicleTypeLabel(booking.vehicleType)} · {booking.vehiclePlateNumber}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Scheduled Window</p>
                    <p className="font-bold text-brand-navy mt-0.5">
                      {formatBookingDateTime(booking.startTime)} →{' '}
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
                      Parking Session Audit
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <p className="text-slate-500">Check-In</p>
                      <p className="font-bold text-brand-navy">
                        {formatBookingDateTime(booking.parkingSession.checkedInAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Check-Out</p>
                      <p className="font-bold text-brand-navy">
                        {booking.parkingSession.checkedOutAt
                          ? formatBookingDateTime(booking.parkingSession.checkedOutAt)
                          : 'Active'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Actual Duration</p>
                      <p className="font-bold text-brand-navy">
                        {formatDurationMinutes(booking.parkingSession.actualDurationMinutes)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Verification Method</p>
                      <p className="font-bold text-brand-navy">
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
                    Financial &amp; Payment Ledger (Read-Only Audit)
                  </CardTitle>
                  <CardDescription>
                    Payment records are immutable from the admin UI to preserve financial integrity.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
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

                  {booking.paymentRecords.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Payment Records
                      </p>
                      {booking.paymentRecords.map((pr) => (
                        <div
                          key={pr.id}
                          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs flex flex-wrap justify-between gap-2"
                        >
                          <div>
                            <span className="font-bold text-brand-navy">{pr.provider}</span> ·{' '}
                            <span>{formatPaise(pr.amountPaise, pr.currency)}</span>
                            {pr.failureReason && (
                              <p className="text-red-600 mt-0.5">{pr.failureReason}</p>
                            )}
                          </div>
                          <PaymentStatusBadge status={pr.status} />
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="lg:col-span-5 space-y-5">
              {booking.cancellationReason && (
                <Card className="border-red-200 bg-red-50/40">
                  <CardContent className="p-4 text-xs text-red-800 space-y-1">
                    <p className="font-bold">Cancellation Record</p>
                    <p>{booking.cancellationReason}</p>
                    {booking.cancelledAt && (
                      <p className="text-[11px] text-red-600">
                        {formatBookingDateTime(booking.cancelledAt)}
                      </p>
                    )}
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <History className="h-4 w-4 text-brand-teal" />
                    Immutable Status History
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {booking.statusHistory.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-slate-200 bg-surface-soft px-3.5 py-2.5 text-xs space-y-1"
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
                      {h.actorEmail && (
                        <p className="text-[11px] text-slate-500">Actor: {h.actorEmail}</p>
                      )}
                      {h.reason && <p className="text-slate-700">{h.reason}</p>}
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
