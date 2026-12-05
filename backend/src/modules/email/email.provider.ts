import nodemailer, { type Transporter } from 'nodemailer'
import type { AppEnv } from '../../config/env.js'

export interface EmailMessage {
  to: string
  subject: string
  html: string
  text: string
}

export interface EmailProvider {
  sendMail(message: EmailMessage): Promise<{ messageId: string }>
}

export class NodemailerSmtpProvider implements EmailProvider {
  private readonly transporter: Transporter
  private readonly fromAddress: string

  constructor(config: AppEnv) {
    this.fromAddress = config.MAIL_FROM
    this.transporter = nodemailer.createTransport({
      host: config.MAIL_HOST,
      port: config.MAIL_PORT,
      secure: config.MAIL_SECURE,
      ...(config.MAIL_USER
        ? {
            auth: {
              user: config.MAIL_USER,
              pass: config.MAIL_PASSWORD,
            },
          }
        : {}),
    })
  }

  async sendMail(message: EmailMessage): Promise<{ messageId: string }> {
    const info = await this.transporter.sendMail({
      from: this.fromAddress,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    })

    return { messageId: info.messageId }
  }
}
