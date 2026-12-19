import { Link } from 'react-router-dom'
import { AuthShell } from './AuthShell'

export function UserLoginPage() {
  return (
    <AuthShell
      intendedRole="CUSTOMER"
      portalTag="Driver Account"
      heading="Sign in with your email"
      subheading="Enter your email address to receive a 6-digit verification code. New driver accounts are created automatically upon verification."
      emailPlaceholder="you@domain.com"
      submitLabel="Send Verification Code"
      redirectPath="/account"
      sideTitle="Urban parking planned before you turn the key."
      sideDescription="Parqorbit uses passwordless email OTP authentication so drivers can sign in quickly without managing extra passwords."
      sideBullets={[
        'Automatic driver profile setup on first verified email sign-in',
        'Use the same email later if you also list spaces as a Parking Owner',
        'Protected by single-use 6-digit codes and HttpOnly refresh sessions',
      ]}
      sideImage="/images/garage-downtown.jpg"
      infoNote={
        import.meta.env.DEV
          ? 'Development notice: OTP emails are routed to the local Mailpit inbox (http://localhost:8025). Never share verification codes.'
          : 'Enter the 6-digit verification code sent to your email address. Never share verification codes with anyone.'
      }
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
