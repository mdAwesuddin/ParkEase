import { AuthShell } from './AuthShell'

/**
 * Prepared entry route for future platform administration.
 * Intentionally unlinked from all public navigation, landing sections, and footers.
 * Note: An unlinked route does not provide security; strict server-side authentication
 * and role-based access control (RBAC) will be enforced in the Phase 2 backend.
 */
export function AdminLoginPage() {
  return (
    <AuthShell
      portalTag="Operations Entry"
      heading="Platform administration sign in"
      subheading="Reserved entry interface for future internal platform operations and listing moderation workflows."
      emailPlaceholder="admin@parkease.internal"
      submitLabel="Verify Form Layout (Preview)"
      sideTitle="Prepared internal operations gateway."
      sideDescription="This route is scaffolded ahead of backend role-based access control so routing architecture remains consistent across phases."
      sideBullets={[
        'Route prepared separately from public driver and owner navigation',
        'Server-side authentication and RBAC authorization will govern all admin APIs',
        'No administrative dashboard or privileged actions exist in Phase 1',
      ]}
      sideImage="/images/hero-pavilion.jpg"
      phaseNote="Architecture Notice: Keeping this route unlinked from public UI is a navigation decision, not a security boundary. Full backend authentication and role-based authorization will be implemented in Phase 2."
    />
  )
}
