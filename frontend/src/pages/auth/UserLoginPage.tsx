import { Link } from 'react-router-dom'
import { AuthShell } from './AuthShell'

export function UserLoginPage() {
  return (
    <AuthShell
      portalTag="Driver Account"
      heading="Sign in to your driver account"
      subheading="Access upcoming parking bookings, saved vehicle profiles, and digital gate passes once booking launches."
      emailPlaceholder="driver@example.com"
      submitLabel="Continue to User Portal (Preview)"
      sideTitle="Urban parking planned before you turn the key."
      sideDescription="ParkEase brings transparent hourly comparisons, EV charging tags, and vehicle clearance filters into one calm booking experience."
      sideBullets={[
        'Save multiple vehicle profiles including SUVs and electric vehicles',
        'Review clear arrival directions and structure clearance notes',
        'Manage upcoming parking windows from a dedicated driver view',
      ]}
      sideImage="/images/garage-downtown.jpg"
      phaseNote="Phase 1 UI Preview: Backend driver authentication and account registration are scheduled for Phase 2. Submitting this form validates inputs locally only."
      footerExtra={
        <p className="text-center text-sm text-slate-600">
          Managing a parking facility or private space?{' '}
          <Link to="/owner/login" className="font-semibold text-brand-teal hover:underline">
            Go to Owner Login
          </Link>
        </p>
      }
    />
  )
}
