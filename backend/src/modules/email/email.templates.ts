import type { OwnerVerificationStatus, Role } from '@prisma/client'

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

export interface BookingEmailDetails {
  bookingReference: string
  listingTitle: string
  listingAddress: string
  vehicleType: string
  vehiclePlateNumber: string
  startTimeIso: string
  endTimeIso: string
  totalFormatted: string
  paymentStatus: string
  bookingStatus: string
  reason?: string | null
  finalAmountFormatted?: string | null
  overtimeMinutes?: number
  overtimeFormatted?: string | null
  dueAmountFormatted?: string | null
  holdExpiresAtIso?: string | null
}

function roleLabel(role: Role): string {
  switch (role) {
    case 'OWNER':
      return 'Parking Owner'
    case 'ADMIN':
      return 'Platform Administration'
    case 'CUSTOMER':
    default:
      return 'Driver'
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatReadableTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toUTCString().replace('GMT', 'UTC')
}

function wrapLayout(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F8FAFC;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0F172A;padding:24px 28px;">
                <span style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">Parq<span style="color:#0D9488;">orbit</span></span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;line-height:1.5;">
                Sent by Parqorbit. Access your booking QR pass exclusively inside your signed-in Parqorbit dashboard—QR credentials are never sent via email.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

function renderBookingSummaryBlock(details: BookingEmailDetails): string {
  const rows: Array<[string, string]> = [
    ['Booking Ref', details.bookingReference],
    ['Location', `${details.listingTitle} — ${details.listingAddress}`],
    ['Vehicle', `${details.vehicleType} (${details.vehiclePlateNumber})`],
    ['Start', formatReadableTime(details.startTimeIso)],
    ['End', formatReadableTime(details.endTimeIso)],
    ['Booking Status', details.bookingStatus],
    ['Payment Status', details.paymentStatus],
    ['Estimated Total', details.totalFormatted],
  ]

  if (details.finalAmountFormatted) {
    rows.push(['Final Amount', details.finalAmountFormatted])
  }
  if (details.overtimeMinutes && details.overtimeMinutes > 0 && details.overtimeFormatted) {
    rows.push(['Overtime', `${details.overtimeMinutes} mins (${details.overtimeFormatted})`])
  }
  if (details.dueAmountFormatted) {
    rows.push(['Amount Due', details.dueAmountFormatted])
  }
  if (details.holdExpiresAtIso) {
    rows.push(['Hold Expires At', formatReadableTime(details.holdExpiresAtIso)])
  }
  if (details.reason) {
    rows.push(['Note / Reason', details.reason])
  }

  const trs = rows
    .map(
      ([label, val]) => `
        <tr>
          <td style="padding:7px 0;font-size:12px;font-weight:700;color:#64748B;width:135px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:7px 0;font-size:13px;font-weight:600;color:#0F172A;vertical-align:top;">${escapeHtml(val)}</td>
        </tr>`,
    )
    .join('')

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;padding:16px 18px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;">
    ${trs}
  </table>`
}

function renderBookingSummaryText(details: BookingEmailDetails): string {
  const lines = [
    `Booking Reference: ${details.bookingReference}`,
    `Location: ${details.listingTitle} (${details.listingAddress})`,
    `Vehicle: ${details.vehicleType} (${details.vehiclePlateNumber})`,
    `Window: ${formatReadableTime(details.startTimeIso)} to ${formatReadableTime(details.endTimeIso)}`,
    `Booking Status: ${details.bookingStatus}`,
    `Payment Status: ${details.paymentStatus}`,
    `Estimated Total: ${details.totalFormatted}`,
  ]
  if (details.finalAmountFormatted) lines.push(`Final Amount: ${details.finalAmountFormatted}`)
  if (details.overtimeMinutes && details.overtimeMinutes > 0 && details.overtimeFormatted) {
    lines.push(`Overtime: ${details.overtimeMinutes} mins (${details.overtimeFormatted})`)
  }
  if (details.dueAmountFormatted) lines.push(`Amount Due: ${details.dueAmountFormatted}`)
  if (details.holdExpiresAtIso) {
    lines.push(`Hold Expires At: ${formatReadableTime(details.holdExpiresAtIso)}`)
  }
  if (details.reason) lines.push(`Note / Reason: ${details.reason}`)
  return lines.join('\n')
}

export function renderOtpEmail(params: {
  otp: string
  intendedRole: Role
  expiryMinutes: number
}): RenderedEmail {
  const portalName = roleLabel(params.intendedRole)
  const subject = `Your Parqorbit ${portalName} verification code`

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      ${escapeHtml(portalName)} Sign-In
    </p>
    <h1 style="margin:0 0 14px 0;font-size:22px;font-weight:800;color:#0F172A;line-height:1.25;">
      Verify your email address
    </h1>
    <p style="margin:0 0 22px 0;font-size:14px;color:#475569;line-height:1.6;">
      Enter the 6-digit single-use verification code below to complete your Parqorbit sign-in. This code expires in <strong>${params.expiryMinutes} minutes</strong>.
    </p>
    <div style="margin:0 0 22px 0;padding:18px;background:#F0FDFA;border:1px solid #99F6E4;border-radius:12px;text-align:center;">
      <span style="font-size:32px;font-weight:800;letter-spacing:0.28em;color:#0F172A;font-variant-numeric:tabular-nums;">
        ${escapeHtml(params.otp)}
      </span>
    </div>
    <p style="margin:0;font-size:13px;color:#64748B;line-height:1.6;">
      For your security, this code can only be used once and locks after 5 incorrect attempts.
    </p>
  `

  const text = [
    `Parqorbit ${portalName} Sign-In`,
    '',
    `Your 6-digit verification code is: ${params.otp}`,
    '',
    `This single-use code expires in ${params.expiryMinutes} minutes.`,
    'If you did not request this code, you can safely ignore this email.',
  ].join('\n')

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text,
  }
}

export function renderAccountNotificationEmail(params: {
  title: string
  message: string
}): RenderedEmail {
  const subject = `Parqorbit — ${params.title}`
  const bodyHtml = `
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;">
      ${escapeHtml(params.title)}
    </h1>
    <p style="margin:0;font-size:14px;color:#475569;line-height:1.6;">
      ${escapeHtml(params.message)}
    </p>
  `

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text: `${params.title}\n\n${params.message}`,
  }
}

export function renderOwnerVerificationUpdateEmail(params: {
  businessName?: string | null
  status: OwnerVerificationStatus
}): RenderedEmail {
  const label = params.businessName ? ` for ${params.businessName}` : ''
  const subject = `Parqorbit Owner Verification Update: ${params.status}`
  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      Owner Verification
    </p>
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;">
      Status updated to ${escapeHtml(params.status)}
    </h1>
    <p style="margin:0;font-size:14px;color:#475569;line-height:1.6;">
      Your Parqorbit owner profile${escapeHtml(label)} verification status is now <strong>${escapeHtml(params.status)}</strong>. Sign in to the Owner Portal to review next steps.
    </p>
  `

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text: `Parqorbit Owner Verification Update\n\nYour owner profile${label} verification status is now ${params.status}.`,
  }
}

export type BookingEmailEventType =
  | 'CUSTOMER_BOOKING_CONFIRMED'
  | 'CUSTOMER_BOOKING_HOLD_CREATED'
  | 'CUSTOMER_BOOKING_CANCELLED'
  | 'CUSTOMER_HOLD_EXPIRED'
  | 'CUSTOMER_UPCOMING_REMINDER'
  | 'CUSTOMER_CHECKED_IN'
  | 'CUSTOMER_CHECKED_OUT'
  | 'CUSTOMER_PAYMENT_DUE'
  | 'OWNER_NEW_BOOKING'
  | 'OWNER_BOOKING_CANCELLED'
  | 'OWNER_CUSTOMER_CHECKED_IN'
  | 'OWNER_CUSTOMER_CHECKED_OUT'
  | 'OWNER_PAYMENT_OBLIGATION'

const EVENT_COPY: Record<
  BookingEmailEventType,
  { eyebrow: string; heading: string; intro: string; subjectPrefix: string }
> = {
  CUSTOMER_BOOKING_CONFIRMED: {
    eyebrow: 'Reservation Confirmed',
    heading: 'Your parking reservation is confirmed',
    intro:
      'Your parking bay is reserved. Open your Parqorbit dashboard when arriving to display your single-use entry QR pass.',
    subjectPrefix: 'Parqorbit Booking Confirmed',
  },
  CUSTOMER_BOOKING_HOLD_CREATED: {
    eyebrow: 'Reservation Hold Active',
    heading: 'Your temporary parking hold is created',
    intro:
      'Your space is temporarily held pending upfront payment confirmation. The hold will expire automatically if payment is not confirmed in time.',
    subjectPrefix: 'Parqorbit Reservation Hold Created',
  },
  CUSTOMER_BOOKING_CANCELLED: {
    eyebrow: 'Reservation Cancelled',
    heading: 'Your parking booking has been cancelled',
    intro: 'Your reservation has been cancelled and the reserved capacity has been released.',
    subjectPrefix: 'Parqorbit Booking Cancelled',
  },
  CUSTOMER_HOLD_EXPIRED: {
    eyebrow: 'Reservation Hold Expired',
    heading: 'Your pending parking hold has expired',
    intro:
      'Because upfront payment was not confirmed before the hold deadline, this reservation expired and capacity was released.',
    subjectPrefix: 'Parqorbit Reservation Hold Expired',
  },
  CUSTOMER_UPCOMING_REMINDER: {
    eyebrow: 'Upcoming Parking Reminder',
    heading: 'Your parking session starts soon',
    intro:
      'Reminder for your upcoming Parqorbit reservation. Open your dashboard to access your entry QR code.',
    subjectPrefix: 'Parqorbit Upcoming Booking Reminder',
  },
  CUSTOMER_CHECKED_IN: {
    eyebrow: 'Check-In Confirmed',
    heading: 'You are checked in to your parking space',
    intro: 'Your active parking session has started and your entry timestamp has been recorded.',
    subjectPrefix: 'Parqorbit Check-In Confirmed',
  },
  CUSTOMER_CHECKED_OUT: {
    eyebrow: 'Check-Out Complete',
    heading: 'Your parking session is completed',
    intro:
      'Thank you for parking with Parqorbit. Review your final session duration and charges below.',
    subjectPrefix: 'Parqorbit Check-Out Receipt',
  },
  CUSTOMER_PAYMENT_DUE: {
    eyebrow: 'Payment Obligation',
    heading: 'Payment due for your parking session',
    intro:
      'A payment obligation has been recorded for your reservation under the facility payment policy.',
    subjectPrefix: 'Parqorbit Payment Due Notice',
  },
  OWNER_NEW_BOOKING: {
    eyebrow: 'Owner Operations',
    heading: 'New parking reservation received',
    intro: 'A driver has reserved space at your parking facility. Review details in your Owner Portal.',
    subjectPrefix: 'Parqorbit New Booking',
  },
  OWNER_BOOKING_CANCELLED: {
    eyebrow: 'Owner Operations',
    heading: 'A parking reservation was cancelled',
    intro: 'A reservation at your facility was cancelled and the vehicle capacity has been released.',
    subjectPrefix: 'Parqorbit Booking Cancelled',
  },
  OWNER_CUSTOMER_CHECKED_IN: {
    eyebrow: 'Owner Operations',
    heading: 'Customer check-in recorded',
    intro: 'An active parking session is now underway at your facility.',
    subjectPrefix: 'Parqorbit Check-In Recorded',
  },
  OWNER_CUSTOMER_CHECKED_OUT: {
    eyebrow: 'Owner Operations',
    heading: 'Customer check-out completed',
    intro: 'The parking session has been completed with server-calculated final charges.',
    subjectPrefix: 'Parqorbit Check-Out Completed',
  },
  OWNER_PAYMENT_OBLIGATION: {
    eyebrow: 'Owner Operations',
    heading: 'Payment obligation recorded for booking',
    intro: 'Review the recorded payment obligation for this completed parking session in your Owner Portal.',
    subjectPrefix: 'Parqorbit Payment Obligation Recorded',
  },
}

export function renderBookingNotificationEmail(
  eventType: BookingEmailEventType,
  details: BookingEmailDetails,
): RenderedEmail {
  const copy = EVENT_COPY[eventType]
  const subject = `${copy.subjectPrefix} (${details.bookingReference})`

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      ${escapeHtml(copy.eyebrow)}
    </p>
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;line-height:1.25;">
      ${escapeHtml(copy.heading)}
    </h1>
    <p style="margin:0 0 12px 0;font-size:14px;color:#475569;line-height:1.6;">
      ${escapeHtml(copy.intro)}
    </p>
    ${renderBookingSummaryBlock(details)}
  `

  const text = [
    `Parqorbit — ${copy.heading}`,
    '',
    copy.intro,
    '',
    renderBookingSummaryText(details),
  ].join('\n')

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text,
  }
}

export type PaymentEmailEventType =
  | 'CUSTOMER_PAYMENT_INITIATED'
  | 'CUSTOMER_PAYMENT_SUCCESS'
  | 'CUSTOMER_PAYMENT_FAILED'
  | 'CUSTOMER_PAYMENT_PENDING_VERIFICATION'
  | 'CUSTOMER_PAYMENT_RECEIPT'
  | 'CUSTOMER_REFUND_INITIATED'
  | 'CUSTOMER_REFUND_PROCESSED'
  | 'CUSTOMER_REFUND_FAILED'
  | 'OWNER_PAYMENT_RECEIVED'
  | 'OWNER_POST_PARKING_PAID'
  | 'OWNER_EARNINGS_UPDATED'
  | 'OWNER_TRANSFER_INITIATED'
  | 'OWNER_TRANSFER_COMPLETED'
  | 'OWNER_SETTLEMENT_COMPLETED'
  | 'OWNER_TRANSFER_FAILED'
  | 'ADMIN_PAYMENT_EXCEPTION'

export interface PaymentEmailDetails {
  bookingReference: string
  receiptReference?: string | null
  razorpayPaymentId?: string | null
  razorpayRefundId?: string | null
  razorpayTransferId?: string | null
  listingTitle?: string | null
  amountFormatted: string
  status: string
  paymentMethod?: string | null
  reason?: string | null
  netEarningsFormatted?: string | null
  commissionFormatted?: string | null
  occurredAtIso?: string | null
}

const PAYMENT_EVENT_COPY: Record<
  PaymentEmailEventType,
  { eyebrow: string; heading: string; intro: string; subjectPrefix: string }
> = {
  CUSTOMER_PAYMENT_INITIATED: {
    eyebrow: 'Payment Initiated',
    heading: 'Razorpay payment order created',
    intro:
      'Complete your Razorpay Checkout payment before the reservation hold expires. Your booking confirms once payment capture is verified.',
    subjectPrefix: 'Parqorbit Payment Initiated',
  },
  CUSTOMER_PAYMENT_SUCCESS: {
    eyebrow: 'Payment Confirmed',
    heading: 'Your parking payment succeeded',
    intro:
      'Razorpay confirmed payment capture for your Parqorbit reservation. Your receipt details are summarized below.',
    subjectPrefix: 'Parqorbit Payment Confirmed',
  },
  CUSTOMER_PAYMENT_FAILED: {
    eyebrow: 'Payment Failed',
    heading: 'Your payment attempt was not completed',
    intro:
      'Your Razorpay payment attempt failed. You can retry payment from your Parqorbit Bookings or Payments portal while the booking remains eligible.',
    subjectPrefix: 'Parqorbit Payment Failed',
  },
  CUSTOMER_PAYMENT_PENDING_VERIFICATION: {
    eyebrow: 'Verification Pending',
    heading: 'Payment authorized — awaiting capture confirmation',
    intro:
      'Your payment was authorized and is awaiting final capture verification from Razorpay. No duplicate payment is needed right now.',
    subjectPrefix: 'Parqorbit Payment Verification Pending',
  },
  CUSTOMER_PAYMENT_RECEIPT: {
    eyebrow: 'Payment Receipt',
    heading: 'Official Parqorbit payment receipt',
    intro:
      'Thank you for parking with Parqorbit. Retain this payment receipt for your records.',
    subjectPrefix: 'Parqorbit Payment Receipt',
  },
  CUSTOMER_REFUND_INITIATED: {
    eyebrow: 'Refund Initiated',
    heading: 'Your refund request has been submitted to Razorpay',
    intro:
      'We have initiated a refund with Razorpay. We will notify you once Razorpay confirms the refund is processed.',
    subjectPrefix: 'Parqorbit Refund Initiated',
  },
  CUSTOMER_REFUND_PROCESSED: {
    eyebrow: 'Refund Processed',
    heading: 'Your refund has been processed',
    intro:
      'Razorpay confirmed that your refund has been processed to your original payment method.',
    subjectPrefix: 'Parqorbit Refund Processed',
  },
  CUSTOMER_REFUND_FAILED: {
    eyebrow: 'Refund Attention Needed',
    heading: 'Your refund could not be completed automatically',
    intro:
      'Razorpay reported a failure processing this refund. Our operations team has been notified for manual resolution.',
    subjectPrefix: 'Parqorbit Refund Failed',
  },
  OWNER_PAYMENT_RECEIVED: {
    eyebrow: 'Owner Payment Update',
    heading: 'Customer payment captured for booking',
    intro:
      'Verified customer payment has been captured via Razorpay and recorded in your Parqorbit earnings ledger.',
    subjectPrefix: 'Parqorbit Payment Received',
  },
  OWNER_POST_PARKING_PAID: {
    eyebrow: 'Owner Payment Update',
    heading: 'Post-parking balance paid by customer',
    intro:
      'The customer has settled their post-parking payment obligation via Razorpay. Your earnings ledger has been updated.',
    subjectPrefix: 'Parqorbit Post-Parking Payment Collected',
  },
  OWNER_EARNINGS_UPDATED: {
    eyebrow: 'Owner Earnings Ledger',
    heading: 'Your Parqorbit earnings ledger has been updated',
    intro:
      'Review the latest captured payment, commission breakdown, and net owner earnings in your Owner Portal.',
    subjectPrefix: 'Parqorbit Earnings Updated',
  },
  OWNER_TRANSFER_INITIATED: {
    eyebrow: 'Owner Settlement',
    heading: 'Marketplace transfer initiated via Razorpay Route',
    intro:
      'A Razorpay Route transfer has been created for your linked account. Settlement completes once Razorpay settles the transfer.',
    subjectPrefix: 'Parqorbit Transfer Initiated',
  },
  OWNER_TRANSFER_COMPLETED: {
    eyebrow: 'Owner Settlement',
    heading: 'Marketplace transfer processed',
    intro:
      'Razorpay confirmed your Route transfer has been processed and is queued for bank settlement.',
    subjectPrefix: 'Parqorbit Transfer Processed',
  },
  OWNER_SETTLEMENT_COMPLETED: {
    eyebrow: 'Owner Settlement',
    heading: 'Owner settlement completed',
    intro:
      'Razorpay confirmed settlement completion for your earnings transfer.',
    subjectPrefix: 'Parqorbit Settlement Completed',
  },
  OWNER_TRANSFER_FAILED: {
    eyebrow: 'Owner Settlement Exception',
    heading: 'Marketplace transfer failed',
    intro:
      'Razorpay reported a failure on your earnings transfer. Parqorbit administration has been alerted to resolve this.',
    subjectPrefix: 'Parqorbit Transfer Failed',
  },
  ADMIN_PAYMENT_EXCEPTION: {
    eyebrow: 'Admin Payment Alert',
    heading: 'Payment reconciliation or settlement exception requires review',
    intro:
      'An automated payment safeguard detected an exception that requires administrative review in the Parqorbit Admin Reconciliation console.',
    subjectPrefix: 'Parqorbit Admin Payment Exception',
  },
}

export function renderPaymentNotificationEmail(
  eventType: PaymentEmailEventType,
  details: PaymentEmailDetails,
): RenderedEmail {
  const copy = PAYMENT_EVENT_COPY[eventType]
  const subject = `${copy.subjectPrefix} (${details.bookingReference})`

  const rows: Array<[string, string]> = [
    ['Booking Ref', details.bookingReference],
    ['Amount', details.amountFormatted],
    ['Status', details.status],
  ]
  if (details.listingTitle) rows.push(['Facility', details.listingTitle])
  if (details.receiptReference) rows.push(['Receipt Ref', details.receiptReference])
  if (details.razorpayPaymentId) rows.push(['Razorpay Payment ID', details.razorpayPaymentId])
  if (details.razorpayRefundId) rows.push(['Razorpay Refund ID', details.razorpayRefundId])
  if (details.razorpayTransferId) rows.push(['Razorpay Transfer ID', details.razorpayTransferId])
  if (details.paymentMethod) rows.push(['Method', details.paymentMethod])
  if (details.commissionFormatted) rows.push(['Platform Commission', details.commissionFormatted])
  if (details.netEarningsFormatted) rows.push(['Net Owner Earnings', details.netEarningsFormatted])
  if (details.reason) rows.push(['Details', details.reason])
  if (details.occurredAtIso) rows.push(['Timestamp (UTC)', details.occurredAtIso])

  const tableHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      ${rows
        .map(
          ([label, value]) => `
        <tr>
          <td style="padding:4px 0;font-size:13px;color:#64748B;width:165px;">${escapeHtml(label)}</td>
          <td style="padding:4px 0;font-size:13px;font-weight:700;color:#0F172A;">${escapeHtml(value)}</td>
        </tr>`,
        )
        .join('')}
    </table>
    <p style="margin:12px 0 0 0;font-size:12px;color:#64748B;">
      For your security, Parqorbit emails never include card numbers, bank credentials, secrets, or QR access tokens.
    </p>
  `

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      ${escapeHtml(copy.eyebrow)}
    </p>
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;line-height:1.25;">
      ${escapeHtml(copy.heading)}
    </h1>
    <p style="margin:0 0 12px 0;font-size:14px;color:#475569;line-height:1.6;">
      ${escapeHtml(copy.intro)}
    </p>
    ${tableHtml}
  `

  const text = [
    `Parqorbit — ${copy.heading}`,
    '',
    copy.intro,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'For your security, Parqorbit emails never include card details, secrets, or QR access tokens.',
  ].join('\n')

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text,
  }
}


// ============================================================================
// PHASE 6 – MARKETPLACE TRUST & OPERATIONS EMAIL TEMPLATES
// ============================================================================

export type TrustOpsEmailEventType =
  | 'OWNER_VERIFICATION_SUBMITTED'
  | 'OWNER_VERIFICATION_APPROVED'
  | 'OWNER_VERIFICATION_REJECTED'
  | 'OWNER_VERIFICATION_INFO_REQUESTED'
  | 'OWNER_DOCUMENT_REJECTED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_REACTIVATED'
  | 'LISTING_MODERATION_DECISION'
  | 'OWNER_NEW_REVIEW'
  | 'CUSTOMER_REVIEW_MODERATED'
  | 'SUPPORT_TICKET_CREATED'
  | 'SUPPORT_TICKET_REPLY'
  | 'SUPPORT_TICKET_RESOLVED'
  | 'DISPUTE_CREATED'
  | 'DISPUTE_UPDATED'
  | 'DISPUTE_RESOLVED'
  | 'ADMIN_NEW_OWNER_SUBMISSION'
  | 'ADMIN_NEW_REPORT'
  | 'ADMIN_NEW_SUPPORT_TICKET'
  | 'ADMIN_NEW_DISPUTE'
  | 'ADMIN_RISK_FLAG_ELEVATED'
  | 'GROWTH_CAMPAIGN_ANNOUNCEMENT'
  | 'GROWTH_LOYALTY_EARNED'
  | 'GROWTH_REFERRAL_REWARDED'
  | 'GROWTH_SUBSCRIPTION_UPDATED'
  | 'GROWTH_SUBSCRIPTION_PAYMENT_FAILED'

export interface TrustOpsEmailDetails {
  subject: string
  heading: string
  summary: string
  reference?: string
  status?: string
  reason?: string
}

export function renderTrustOpsNotificationEmail(
  eventType: TrustOpsEmailEventType,
  details: TrustOpsEmailDetails,
): RenderedEmail {
  const subject = details.subject.startsWith('Parqorbit')
    ? details.subject
    : `Parqorbit — ${details.subject}`

  const rows: Array<[string, string]> = []
  if (details.reference) rows.push(['Reference', details.reference])
  if (details.status) rows.push(['Status', details.status])
  if (details.reason) rows.push(['Details', details.reason])
  rows.push(['Event', eventType])

  const tableHtml =
    rows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px;">
      ${rows
        .map(
          ([label, value]) => `
        <tr>
          <td style="padding:4px 0;font-size:13px;color:#64748B;width:140px;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:4px 0;font-size:13px;font-weight:700;color:#0F172A;vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`,
        )
        .join('')}
    </table>`
      : ''

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      Parqorbit Trust &amp; Operations
    </p>
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;line-height:1.25;">
      ${escapeHtml(details.heading)}
    </h1>
    <p style="margin:0 0 12px 0;font-size:14px;color:#475569;line-height:1.6;">
      ${escapeHtml(details.summary)}
    </p>
    ${tableHtml}
    <p style="margin:12px 0 0 0;font-size:12px;color:#64748B;">
      Sign in to your Parqorbit portal to view full details. For security, Parqorbit emails never include private verification documents, internal notes, or credentials.
    </p>
  `

  const text = [
    `Parqorbit — ${details.heading}`,
    '',
    details.summary,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    'Sign in to your Parqorbit portal for full details.',
  ].join('\n')

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text,
  }
}
