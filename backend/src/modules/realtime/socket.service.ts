import type { Server as HttpServer } from 'node:http'
import { Role, type PrismaClient } from '@prisma/client'
import { Server as SocketIOServer, type Socket } from 'socket.io'
import type { AppEnv } from '../../config/env.js'
import { logger } from '../../utils/logger.js'
import type { JwtService } from '../sessions/jwt.service.js'

export type BookingRealtimeEventName =
  | 'booking.created'
  | 'booking.confirmed'
  | 'booking.cancelled'
  | 'booking.expired'
  | 'booking.checked_in'
  | 'booking.checked_out'
  | 'parking_session.updated'

export type PaymentRealtimeEventName =
  | 'payment.initiated'
  | 'payment.authorized'
  | 'payment.captured'
  | 'payment.failed'
  | 'payment.refunded'
  | 'payment.obligation_paid'
  | 'owner.earnings.updated'
  | 'owner.transfer.updated'
  | 'owner.settlement.updated'

export type TrustOpsRealtimeEventName =
  | 'owner.verification.submitted'
  | 'owner.verification.approved'
  | 'owner.verification.rejected'
  | 'owner.verification.information_requested'
  | 'owner.account.suspended'
  | 'owner.account.reactivated'
  | 'listing.moderation.updated'
  | 'review.created'
  | 'review.moderation.updated'
  | 'report.created'
  | 'support.ticket.updated'
  | 'dispute.updated'

export interface BookingRealtimePayload {
  bookingId: string
  bookingReference: string
  listingId: string
  status: string
  paymentStatus: string
  occurredAt: string
}

export interface PaymentRealtimePayload {
  bookingId?: string
  bookingReference?: string
  paymentRecordId?: string
  refundId?: string
  settlementId?: string
  status: string
  amountPaise?: number
  currency?: string
  occurredAt: string
}

export interface TrustOpsRealtimePayload {
  entityType: string
  entityId: string
  status?: string
  reference?: string
  occurredAt: string
}

interface AuthenticatedSocketData {
  userId: string
  roles: Role[]
}

/**
 * Authenticated Socket.IO real-time notification service.
 * Events carry non-PII booking/payment identifiers and statuses so clients refresh authoritative state via RTK Query.
 * Socket messages are never treated as authoritative payment confirmation.
 * The backend continues operating seamlessly even if Socket.IO is not attached.
 */
export class RealtimeService {
  private io: SocketIOServer | null = null
  private readonly prisma: PrismaClient
  private readonly jwtService: JwtService
  private readonly config: AppEnv

  constructor(deps: { prisma: PrismaClient; jwtService: JwtService; config: AppEnv }) {
    this.prisma = deps.prisma
    this.jwtService = deps.jwtService
    this.config = deps.config
  }

  attach(httpServer: HttpServer): SocketIOServer {
    const allowedOrigins = this.config.CORS_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    const io = new SocketIOServer(httpServer, {
      cors: {
        origin: allowedOrigins,
        credentials: true,
      },
      path: '/socket.io',
    })

    // Authenticate every socket connection via Bearer JWT
    io.use((socket, next) => {
      try {
        const authToken =
          (typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : null) ??
          (typeof socket.handshake.headers.authorization === 'string' &&
          socket.handshake.headers.authorization.startsWith('Bearer ')
            ? socket.handshake.headers.authorization.slice('Bearer '.length).trim()
            : null)

        if (!authToken) {
          next(new Error('UNAUTHORIZED'))
          return
        }

        const verified = this.jwtService.verifyAccessToken(authToken)
        const data: AuthenticatedSocketData = {
          userId: verified.sub,
          roles: verified.roles,
        }
        socket.data.auth = data
        next()
      } catch {
        next(new Error('UNAUTHORIZED'))
      }
    })

    io.on('connection', (socket: Socket) => {
      const auth = socket.data.auth as AuthenticatedSocketData | undefined
      if (!auth) {
        socket.disconnect(true)
        return
      }

      // Automatically join the user's private notification room
      void socket.join(`user:${auth.userId}`)
      if (auth.roles.includes(Role.ADMIN)) {
        void socket.join('admin:bookings')
        void socket.join('admin:payments')
        void socket.join('admin:operations')
      }

      // Authorized subscription to listing-scoped booking updates (only listing owner or ADMIN)
      socket.on(
        'subscribe:listing',
        async (listingId: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
          if (typeof listingId !== 'string' || !listingId.trim()) {
            ack?.({ ok: false, error: 'INVALID_LISTING_ID' })
            return
          }
          try {
            if (auth.roles.includes(Role.ADMIN)) {
              await socket.join(`listing:${listingId}`)
              ack?.({ ok: true })
              return
            }

            const listing = await this.prisma.parkingListing.findFirst({
              where: { id: listingId, ownerId: auth.userId },
              select: { id: true },
            })
            if (!listing) {
              ack?.({ ok: false, error: 'FORBIDDEN' })
              return
            }

            await socket.join(`listing:${listingId}`)
            ack?.({ ok: true })
          } catch {
            ack?.({ ok: false, error: 'INTERNAL_ERROR' })
          }
        },
      )

      // Authorized subscription to a specific booking room (customer, listing owner, or ADMIN only)
      socket.on(
        'subscribe:booking',
        async (bookingId: unknown, ack?: (res: { ok: boolean; error?: string }) => void) => {
          if (typeof bookingId !== 'string' || !bookingId.trim()) {
            ack?.({ ok: false, error: 'INVALID_BOOKING_ID' })
            return
          }
          try {
            const booking = await this.prisma.booking.findUnique({
              where: { id: bookingId },
              select: {
                id: true,
                customerId: true,
                listing: { select: { ownerId: true } },
              },
            })
            if (!booking) {
              ack?.({ ok: false, error: 'NOT_FOUND' })
              return
            }

            const isAuthorized =
              auth.roles.includes(Role.ADMIN) ||
              booking.customerId === auth.userId ||
              booking.listing.ownerId === auth.userId

            if (!isAuthorized) {
              ack?.({ ok: false, error: 'FORBIDDEN' })
              return
            }

            await socket.join(`booking:${booking.id}`)
            ack?.({ ok: true })
          } catch {
            ack?.({ ok: false, error: 'INTERNAL_ERROR' })
          }
        },
      )
    })

    this.io = io
    logger.info('Parqorbit Socket.IO realtime server attached')
    return io
  }

  emitBookingEvent(params: {
    event: BookingRealtimeEventName
    customerId: string
    ownerId: string
    payload: BookingRealtimePayload
  }): void {
    if (!this.io) return

    this.io
      .to(`user:${params.customerId}`)
      .to(`user:${params.ownerId}`)
      .to(`listing:${params.payload.listingId}`)
      .to(`booking:${params.payload.bookingId}`)
      .to('admin:bookings')
      .emit(params.event, params.payload)
  }

  emitPaymentEvent(params: {
    event: PaymentRealtimeEventName
    customerId?: string | null
    ownerId?: string | null
    bookingId?: string | null
    payload: PaymentRealtimePayload
  }): void {
    if (!this.io) return

    let emitter = this.io.to('admin:payments')
    if (params.customerId) {
      emitter = emitter.to(`user:${params.customerId}`)
    }
    if (params.ownerId) {
      emitter = emitter.to(`user:${params.ownerId}`)
    }
    if (params.bookingId) {
      emitter = emitter.to(`booking:${params.bookingId}`)
    }
    emitter.emit(params.event, params.payload)
  }

  emitTrustOpsEvent(params: {
    event: TrustOpsRealtimeEventName
    userIds?: Array<string | null | undefined>
    notifyAdmins?: boolean
    payload: TrustOpsRealtimePayload
  }): void {
    if (!this.io) return

    const rooms = new Set<string>()
    if (params.notifyAdmins !== false) {
      rooms.add('admin:operations')
    }
    for (const userId of params.userIds ?? []) {
      if (userId) rooms.add(`user:${userId}`)
    }
    if (rooms.size === 0) return

    this.io.to([...rooms]).emit(params.event, params.payload)
  }

  emitGrowthEvent(params: {
    event:
      | 'growth:loyalty_earned'
      | 'growth:referral_rewarded'
      | 'growth:campaign_announced'
      | 'growth:subscription_activated'
      | 'growth:subscription_renewed'
      | 'growth:subscription_payment_failed'
      | 'growth:promotion_activated'
      | 'growth:admin_alert'
    userId?: string | null
    notifyAdmins?: boolean
    payload: Record<string, unknown>
  }): void {
    if (!this.io) return

    const rooms = new Set<string>()
    if (params.userId) {
      rooms.add(`user:${params.userId}`)
    }
    if (params.notifyAdmins) {
      rooms.add('admin:operations')
    }
    if (rooms.size === 0) return

    this.io.to([...rooms]).emit(params.event, {
      ...params.payload,
      timestamp: new Date().toISOString(),
    })
  }

  async close(): Promise<void> {
    if (!this.io) return
    await this.io.close()
    this.io = null
  }
}
