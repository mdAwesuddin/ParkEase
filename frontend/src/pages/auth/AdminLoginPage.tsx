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
      emailPlaceholder="Enter administrator email"
      submitLabel="Request Admin Verification Code"
      redirectPath="/admin/portal"
      sideTitle="Restricted internal operations gateway."
      sideDescription="Access is restricted exclusively to authorized Parqorbit platform administrators. Public self-registration is not permitted."
      sideBullets={[
        'One-time verification codes issued strictly to authorized administrator accounts',
        'Continuous account status and permission verification on every action',
        'All administrative changes are recorded in the platform audit trail',
      ]}
      sideImage="/images/hero-pavilion.jpg"
      infoNote="Authorized personnel only: Verification codes are sent only to provisioned administrator accounts."
    />
  )
}
