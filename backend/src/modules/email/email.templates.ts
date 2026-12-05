import type { OwnerVerificationStatus, Role } from '@prisma/client'

export interface RenderedEmail {
  subject: string
  html: string
  text: string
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
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0F172A;padding:24px 28px;">
                <span style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">Park<span style="color:#0D9488;">Ease</span></span>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;line-height:1.5;">
                If you did not request this email, you can safely ignore it. Never share verification codes with anyone.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

export function renderOtpEmail(params: {
  otp: string
  intendedRole: Role
  expiryMinutes: number
}): RenderedEmail {
  const portalName = roleLabel(params.intendedRole)
  const subject = `Your ParkEase ${portalName} verification code`

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      ${escapeHtml(portalName)} Sign-In
    </p>
    <h1 style="margin:0 0 14px 0;font-size:22px;font-weight:800;color:#0F172A;line-height:1.25;">
      Verify your email address
    </h1>
    <p style="margin:0 0 22px 0;font-size:14px;color:#475569;line-height:1.6;">
      Enter the 6-digit single-use verification code below to complete your ParkEase sign-in. This code expires in <strong>${params.expiryMinutes} minutes</strong>.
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
    `ParkEase ${portalName} Sign-In`,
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
  const subject = `ParkEase — ${params.title}`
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
  const subject = `ParkEase Owner Verification Update: ${params.status}`
  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#0D9488;">
      Owner Verification
    </p>
    <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:800;color:#0F172A;">
      Status updated to ${escapeHtml(params.status)}
    </h1>
    <p style="margin:0;font-size:14px;color:#475569;line-height:1.6;">
      Your ParkEase owner profile${escapeHtml(label)} verification status is now <strong>${escapeHtml(params.status)}</strong>. Sign in to the Owner Portal to review next steps.
    </p>
  `

  return {
    subject,
    html: wrapLayout(subject, bodyHtml),
    text: `ParkEase Owner Verification Update\n\nYour owner profile${label} verification status is now ${params.status}.`,
  }
}
