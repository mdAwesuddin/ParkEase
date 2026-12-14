import { AuthShell } from './AuthShell'

/**
 * Direct-access entry route for pre-provisioned platform administrators.
 * Intentionally unlinked from all public navigation, landing sections, and footers.
 * Backend endpoints (/api/v1/auth/admin/email/* and /api/v1/admin/*) enforce strict
 * pre-provisioned ADMIN role verification on every request.
 */
export function AdminLoginPage() {
  return (
    <AuthShell
      intendedRole="ADMIN"
      portalTag="Platform Administration"
      heading="Administrator sign in"
      subheading="Enter your pre-provisioned administrator email to receive a 6-digit verification code."
      emailPlaceholder="admin@Parqorbit.local"
      submitLabel="Request Admin Verification Code"
      redirectPath="/admin/portal"
      sideTitle="Restricted internal operations gateway."
      sideDescription="Authentication succeeds exclusively for pre-provisioned ADMIN accounts. Public users cannot self-register or escalate privileges here."
      sideBullets={[
        'Dedicated backend admin OTP endpoints with anti-enumeration responses',
        'Live database role and account status checks on every admin API request',
        'No public links to this route anywhere in the marketplace UI',
      ]}
      sideImage="/images/hero-pavilion.jpg"
      infoNote="Security Notice: Only previously provisioned ADMIN accounts receive verification codes. All admin endpoints require backend ADMIN authorization."
    />
  )
}
