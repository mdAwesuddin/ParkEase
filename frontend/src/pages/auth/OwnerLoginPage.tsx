import { Link } from 'react-router-dom'
import { AuthShell } from './AuthShell'

export function OwnerLoginPage() {
  return (
    <AuthShell
      portalTag="Space Owner Portal"
      heading="Sign in as a parking owner"
      subheading="Manage published parking bays, availability schedules, and facility details from your dedicated owner workspace."
      emailPlaceholder="partner@propertygroup.com"
      submitLabel="Continue to Owner Portal (Preview)"
      sideTitle="Put underutilized urban parking capacity to structured use."
      sideDescription="Designed for commercial garages, office buildings, and mixed-use properties seeking organized scheduling and clear driver instructions."
      sideBullets={[
        'Publish spaces with structured clearances, EV tags, and access methods',
        'Configure daytime, evening, or weekend operating windows',
        'Keep property operations cleanly separated from driver accounts',
      ]}
      sideImage="/images/waterfront-courtyard.jpg"
      phaseNote="Phase 1 UI Preview: The Owner Dashboard and backend authentication will be built in upcoming phases. Form submission runs local client validation only."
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
