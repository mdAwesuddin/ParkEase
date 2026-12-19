import type { OwnerVerificationStatus, Role } from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import { logger } from '../../utils/logger.js'
import type { RedisService } from '../infra/redis.service.js'
import type { EmailProvider } from './email.provider.js'
import {
  renderAccountNotificationEmail,
  renderBookingNotificationEmail,
  renderOtpEmail,
  renderOwnerVerificationUpdateEmail,
  renderPaymentNotificationEmail,
  renderTrustOpsNotificationEmail,
  type BookingEmailDetails,
  type BookingEmailEventType,
  type PaymentEmailDetails,
  type PaymentEmailEventType,
  type TrustOpsEmailDetails,
  type TrustOpsEmailEventType,
} from './email.templates.js'

export class EmailService {
  private readonly provider: EmailProvider
  private readonly redis?: RedisService
  private readonly recentNotificationKeys = new Map<string, number>()

  constructor(provider: EmailProvider, redis?: RedisService) {
    this.provider = provider
    this.redis = redis
  }

  async sendOtpEmail(params: {
    to: string
    otp: string
    intendedRole: Role
    expiryMinutes: number
  }): Promise<void> {
    const rendered = renderOtpEmail({
      otp: params.otp,
      intendedRole: params.intendedRole,
      expiryMinutes: params.expiryMinutes,
    })

    try {
      const result = await this.provider.sendMail({
        to: params.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      })
      logger.info('OTP email dispatched', {
        messageId: result.messageId,
        intendedRole: params.intendedRole,
      })
    } catch (error) {
      logger.error('Failed to deliver OTP email via SMTP transport', {
        errorMessage: error instanceof Error ? error.message : 'Unknown transport error',
      })
      throw new AppError(
        503,
        'EMAIL_DELIVERY_FAILED',
        'Unable to send verification email right now. Please try again shortly.',
      )
    }
  }

  async sendAccountNotification(params: {
    to: string
    title: string
    message: string
  }): Promise<void> {
    const rendered = renderAccountNotificationEmail({
      title: params.title,
      message: params.message,
    })

    await this.provider.sendMail({
      to: params.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    })
  }

  async sendOwnerVerificationUpdate(params: {
    to: string
    businessName?: string | null
    status: OwnerVerificationStatus
  }): Promise<void> {
    const rendered = renderOwnerVerificationUpdateEmail({
      businessName: params.businessName,
      status: params.status,
    })

    await this.provider.sendMail({
      to: params.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    })
  }

  /**
   * Dispatches booking/session notification emails safely without throwing into
   * committed booking transactions, and deduplicates identical dispatches within 60s.
   */
  async sendBookingNotificationSafe(params: {
    to: string
    eventType: BookingEmailEventType
    details: BookingEmailDetails
    dedupeKey?: string
  }): Promise<boolean> {
    const now = Date.now()
    const key =
      params.dedupeKey ?? `${params.eventType}:${params.details.bookingReference}:${params.to.toLowerCase()}`
    const prevSent = this.recentNotificationKeys.get(key)
    if (prevSent && now - prevSent < 60_000) {
      return false
    }

    if (this.recentNotificationKeys.size > 500) {
      for (const [k, ts] of this.recentNotificationKeys.entries()) {
        if (now - ts >= 60_000) {
          this.recentNotificationKeys.delete(k)
        }
      }
    }

    const rendered = renderBookingNotificationEmail(params.eventType, params.details)

    try {
      const result = await this.provider.sendMail({
        to: params.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      })
      this.recentNotificationKeys.set(key, now)
      logger.info('Booking notification email dispatched', {
        messageId: result.messageId,
        eventType: params.eventType,
        bookingReference: params.details.bookingReference,
      })
      return true
    } catch (error) {
      logger.error('Non-fatal booking notification email failure', {
        eventType: params.eventType,
        bookingReference: params.details.bookingReference,
        errorMessage: error instanceof Error ? error.message : 'Unknown SMTP error',
      })
      return false
    }
  }

  /**
   * Dispatches payment, refund, earnings, settlement, and admin exception emails safely
   * without corrupting committed financial transactions, with 60s deduplication.
   */
  async sendPaymentNotificationSafe(params: {
    to: string
    eventType: PaymentEmailEventType
    details: PaymentEmailDetails
    dedupeKey?: string
  }): Promise<boolean> {
    if (!params.to || !params.to.trim()) return false

    const now = Date.now()
    const key =
      params.dedupeKey ??
      `${params.eventType}:${params.details.bookingReference}:${params.details.razorpayPaymentId ?? params.details.razorpayRefundId ?? params.details.razorpayTransferId ?? 'none'}:${params.to.toLowerCase()}`
    const prevSent = this.recentNotificationKeys.get(key)
    if (prevSent && now - prevSent < 60_000) {
      return false
    }

    if (this.recentNotificationKeys.size > 500) {
      for (const [k, ts] of this.recentNotificationKeys.entries()) {
        if (now - ts >= 60_000) {
          this.recentNotificationKeys.delete(k)
        }
      }
    }

    const rendered = renderPaymentNotificationEmail(params.eventType, params.details)

    try {
      const result = await this.provider.sendMail({
        to: params.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      })
      this.recentNotificationKeys.set(key, now)
      logger.info('Payment notification email dispatched', {
        messageId: result.messageId,
        eventType: params.eventType,
        bookingReference: params.details.bookingReference,
      })
      return true
    } catch (error) {
      logger.error('Non-fatal payment notification email failure', {
        eventType: params.eventType,
        bookingReference: params.details.bookingReference,
        errorMessage: error instanceof Error ? error.message : 'Unknown SMTP error',
      })
      return false
    }
  }

  /**
   * Dispatches Phase 6 Trust & Operations notifications safely without breaking
   * primary DB transactions, with 60-second deduplication and no sensitive leakage.
   */
  async sendTrustOpsNotificationSafe(params: {
    to: string
    eventType: TrustOpsEmailEventType
    details: TrustOpsEmailDetails
    dedupeKey?: string
  }): Promise<boolean> {
    if (!params.to || !params.to.trim()) return false

    const now = Date.now()
    const key =
      params.dedupeKey ??
      `${params.eventType}:${params.details.reference ?? 'none'}:${params.to.toLowerCase()}`

    if (this.redis?.isConnected()) {
      const acquired = await this.redis.setNxWithTtl(`email-dedupe:${key}`, '1', 60_000)
      if (acquired === false) {
        return false
      }
    } else {
      const prevSent = this.recentNotificationKeys.get(key)
      if (prevSent && now - prevSent < 60_000) {
        return false
      }
    }

    if (this.recentNotificationKeys.size > 500) {
      for (const [k, ts] of this.recentNotificationKeys.entries()) {
        if (now - ts >= 60_000) {
          this.recentNotificationKeys.delete(k)
        }
      }
    }

    const rendered = renderTrustOpsNotificationEmail(params.eventType, params.details)

    try {
      const result = await this.provider.sendMail({
        to: params.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      })
      this.recentNotificationKeys.set(key, now)
      logger.info('Trust & operations notification email dispatched', {
        messageId: result.messageId,
        eventType: params.eventType,
        reference: params.details.reference,
      })
      return true
    } catch (error) {
      logger.error('Non-fatal trust & operations notification email failure', {
        eventType: params.eventType,
        reference: params.details.reference,
        errorMessage: error instanceof Error ? error.message : 'Unknown SMTP error',
      })
      return false
    }
  }
}
