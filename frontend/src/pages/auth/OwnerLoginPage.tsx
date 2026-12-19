import { Link } from 'react-router-dom'
import { AuthShell } from './AuthShell'

export function OwnerLoginPage() {
  return (
    <AuthShell
      intendedRole="OWNER"
      portalTag="Space Owner Portal"
      heading="Sign in as a parking owner"
      subheading="Verify your email with a 6-digit code to access owner onboarding. Existing Parqorbit customers can use their same email to add owner access."
      emailPlaceholder="partner@yourcompany.com"
      submitLabel="Send Owner Verification Code"
      redirectPath="/owner/onboarding"
      sideTitle="Put underutilized urban parking capacity to structured use."
      sideDescription="Designed for commercial garages, office buildings, and mixed-use properties seeking organized scheduling and clear driver instructions."
      sideBullets={[
        'Creates your Owner Profile with INCOMPLETE status ready for onboarding',
        'Seamlessly adds OWNER access to an existing CUSTOMER email without duplicates',
        'Switch cleanly between Driver and Owner roles from your account menu',
      ]}
      sideImage="/images/waterfront-courtyard.jpg"
      infoNote={
        import.meta.env.DEV
          ? 'Development notice: Owner verification emails are routed to the local Mailpit inbox (http://localhost:8025). New owner profiles begin onboarding before review.'
          : 'Enter the 6-digit verification code sent to your email. New owner accounts can submit verification details right after signing in.'
      }
      footerExtra={
        <p className="text-center text-sm text-slate-600">
          Looking to find a parking space instead?{' '}
          <Link to="/user/login" className="font-semibold text-brand-teal hover:underline">
            Go to User Login
          </Link>
        </p>
      }
    />
  )
}
