import type { OwnerVerificationStatus, Role } from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import { logger } from '../../utils/logger.js'
import type { EmailProvider } from './email.provider.js'
import {
  renderAccountNotificationEmail,
  renderOtpEmail,
  renderOwnerVerificationUpdateEmail,
} from './email.templates.js'

export class EmailService {
  private readonly provider: EmailProvider

  constructor(provider: EmailProvider) {
    this.provider = provider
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
}
