import { Link } from 'react-router-dom'
import { CalendarClock, Car, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatVehicleTypeLabel } from '@/features/parking/parkingTypes'
import {
  formatBookingDateTime,
  formatDurationMinutes,
  type BookingDto,
} from '../bookingTypes'
import { BookingStatusBadge, PaymentStatusBadge } from './BookingStatusBadge'

interface BookingCardProps {
  booking: BookingDto
  detailHref: string
  audience: 'CUSTOMER' | 'OWNER' | 'ADMIN'
}

export function BookingCard({ booking, detailHref, audience }: BookingCardProps) {
  return (
    <Card className="border-slate-200/90 hover:border-slate-300 transition-colors">
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-brand-navy bg-slate-100 px-2.5 py-0.5 rounded-lg">
              {booking.bookingReference}
            </span>
            <BookingStatusBadge status={booking.status} />
            <PaymentStatusBadge status={booking.paymentStatus} />
          </div>

          <div>
            <h3 className="font-heading text-base font-bold text-brand-navy truncate">
              {booking.listing.title}
            </h3>
            <p className="flex items-center gap-1.5 text-xs text-slate-600 mt-0.5">
              <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0" />
              {booking.listing.addressLine1}, {booking.listing.city}, {booking.listing.state}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5 text-brand-teal" />
              {formatBookingDateTime(booking.startTime)} → {formatBookingDateTime(booking.endTime)} (
              {formatDurationMinutes(booking.durationMinutes)})
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-brand-navy">
              <Car className="h-3.5 w-3.5 text-slate-500" />
              {formatVehicleTypeLabel(booking.vehicleType)} · {booking.vehiclePlateNumber}
            </span>
          </div>

          {audience === 'ADMIN' && (
            <p className="text-[11px] text-slate-500">
              Customer: <strong>{booking.customer.email ?? booking.customer.displayName ?? booking.customerId}</strong> ·
              Owner: <strong>{booking.listing.ownerEmail ?? booking.listing.businessName}</strong>
            </p>
          )}
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <div className="text-left sm:text-right">
            <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
              {booking.pricing.formattedFinal}
            </p>
            <p className="text-[11px] text-slate-500">{booking.selectedPaymentMode}</p>
          </div>
          <Button size="sm" asChild>
            <Link to={detailHref}>View Details</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
