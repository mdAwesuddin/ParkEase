import { useEffect } from 'react'
import { io } from 'socket.io-client'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { authApi } from '@/features/auth/authApi'

const REALTIME_EVENTS = [
  'booking.created',
  'booking.confirmed',
  'booking.cancelled',
  'booking.expired',
  'booking.checked_in',
  'booking.checked_out',
  'parking_session.updated',
  'payment.initiated',
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'payment.refunded',
  'payment.obligation_paid',
  'owner.earnings.updated',
  'owner.transfer.updated',
  'owner.settlement.updated',
  'owner.verification.submitted',
  'owner.verification.approved',
  'owner.verification.rejected',
  'owner.verification.information_requested',
  'owner.account.suspended',
  'owner.account.reactivated',
  'listing.moderation.updated',
  'review.created',
  'review.moderation.updated',
  'report.created',
  'support.ticket.updated',
  'dispute.updated',
] as const

/**
 * Authenticated Socket.IO bridge that invalidates RTK Query booking, payment, & trust-ops caches
 * whenever real-time events arrive. Silently degrades if sockets are unavailable.
 */
export function BookingRealtimeBridge() {
  const dispatch = useAppDispatch()
  const accessToken = useAppSelector((state) => state.auth.accessToken)

  useEffect(() => {
    if (!accessToken || typeof window === 'undefined') return
    if (import.meta.env.MODE === 'test') return

    const socket = io('/', {
      path: '/socket.io',
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      timeout: 5000,
    })

    const handleRefresh = () => {
      dispatch(
        authApi.util.invalidateTags([
          'CustomerBookings',
          'OwnerBookings',
          'OwnerSessions',
          'AdminBookings',
          'CustomerPayments',
          'PaymentObligations',
          'CustomerRefunds',
          'OwnerEarnings',
          'OwnerSettlements',
          'AdminPayments',
          'AdminRefunds',
          'AdminSettlements',
          'AdminReconciliation',
          'OwnerProfile',
          'AdminOverview',
          'AdminOwners',
          'AdminListings',
          'Reviews',
          'AdminReviews',
          'AdminReports',
          'SupportTickets',
          'AdminSupportTickets',
          'Disputes',
          'AdminDisputes',
          'AdminRiskFlags',
        ]),
      )
    }

    for (const eventName of REALTIME_EVENTS) {
      socket.on(eventName, handleRefresh)
    }

    return () => {
      for (const eventName of REALTIME_EVENTS) {
        socket.off(eventName, handleRefresh)
      }
      socket.disconnect()
    }
  }, [accessToken, dispatch])

  return null
}
