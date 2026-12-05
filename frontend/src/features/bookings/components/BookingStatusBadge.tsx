import { Badge } from '@/components/ui/badge'
import {
  BOOKING_STATUS_META,
  PAYMENT_STATUS_META,
  type BookingStatus,
  type PaymentStatus,
} from '../bookingTypes'

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const meta = BOOKING_STATUS_META[status]
  return <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status]
  return <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
}
