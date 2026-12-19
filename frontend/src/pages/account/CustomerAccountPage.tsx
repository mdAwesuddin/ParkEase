import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  extractApiError,
  useLogoutMutation,
  useUpdateCustomerProfileMutation,
} from '@/features/auth/authApi'
import { clearAuth, setActiveRole, setAuthUser } from '@/features/auth/authSlice'
import {
  useGetNotificationPreferencesQuery,
  useUpdateNotificationPreferencesMutation,
} from '@/features/growth/growthApi'

export function CustomerAccountPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)

  const [displayName, setDisplayName] = useState(user?.customerProfile?.displayName ?? '')
  const [savedNotice, setSavedNotice] = useState<string | null>(null)
  const [errorNotice, setErrorNotice] = useState<string | null>(null)

  const [updateCustomerProfile, { isLoading: isSaving }] = useUpdateCustomerProfileMutation()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()
  const { data: notifData } = useGetNotificationPreferencesQuery()
  const [updateNotifPrefs, { isLoading: savingNotif }] = useUpdateNotificationPreferencesMutation()

  if (!user) return null

  const hasOwnerRole = user.roles.includes('OWNER')

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSavedNotice(null)
    setErrorNotice(null)
    try {
      const result = await updateCustomerProfile({ displayName: displayName.trim() }).unwrap()
      dispatch(
        setAuthUser({
          ...user,
          customerProfile: user.customerProfile
            ? { ...user.customerProfile, displayName: result.profile.displayName }
            : null,
        }),
      )
      setSavedNotice('Customer profile updated.')
    } catch (err) {
      setErrorNotice(extractApiError(err).message)
    }
  }

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-10 lg:py-14 max-w-4xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <Badge variant="teal">Customer Account</Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Welcome back{user.customerProfile?.displayName ? `, ${user.customerProfile.displayName}` : ''}
            </h1>
            <p className="text-sm text-slate-600">
              Manage your verified driver account and active Parqorbit roles.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" variant="outline" asChild>
              <Link to="/offers">Offers, Referrals &amp; Loyalty</Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/bookings">My Bookings &amp; QR Passes</Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut className="h-4 w-4" />
              {isLoggingOut ? 'Signing out…' : 'Sign Out'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <Card className="md:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5 text-brand-teal" />
                Driver Profile
              </CardTitle>
              <CardDescription>
                Your driver profile is linked to your verified Parqorbit email address.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-surface-soft p-3.5 text-sm">
                <Mail className="h-4 w-4 text-brand-teal" />
                <span className="font-medium text-brand-navy">{user.email}</span>
                <Badge variant="teal">Verified</Badge>
                <Badge variant="neutral">{user.accountStatus}</Badge>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="customer-display-name">Display Name</Label>
                  <Input
                    id="customer-display-name"
                    placeholder="Enter your display name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                </div>

                {savedNotice && (
                  <p className="flex items-center gap-2 text-xs font-semibold text-brand-teal">
                    <CheckCircle2 className="h-4 w-4" />
                    {savedNotice}
                  </p>
                )}
                {errorNotice && (
                  <p className="text-xs font-medium text-red-600" role="alert">
                    {errorNotice}
                  </p>
                )}

                <Button type="submit" disabled={isSaving || !displayName.trim()}>
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving…
                    </>
                  ) : (
                    'Save Profile'
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="md:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-brand-teal" />
                Roles &amp; Access
              </CardTitle>
              <CardDescription>
                Single email account supporting multiple Parqorbit roles.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-2">
                {user.roles.map((role) => (
                  <Badge key={role} variant={role === 'OWNER' ? 'amber' : 'teal'}>
                    {role}
                  </Badge>
                ))}
              </div>

              {hasOwnerRole ? (
                <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    You also hold the <strong>OWNER</strong> role on this account (status:{' '}
                    <strong>{user.ownerProfile?.ownerVerificationStatus ?? 'INCOMPLETE'}</strong>).
                  </p>
                  <Button
                    variant="navy"
                    size="sm"
                    className="w-full"
                    onClick={() => {
                      dispatch(setActiveRole('OWNER'))
                      navigate('/owner/onboarding')
                    }}
                  >
                    <Building2 className="h-4 w-4 text-brand-teal" />
                    Switch to Owner Onboarding
                  </Button>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-3">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Have unused parking spaces? Sign in via <strong>Owner Login</strong> using your
                    same email to add the <strong>OWNER</strong> role without creating a duplicate
                    account.
                  </p>
                  <Button variant="outline" size="sm" asChild className="w-full">
                    <Link to="/owner/login">
                      Become a Parking Owner
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              )}

              <Button variant="ghost" size="sm" asChild className="w-full">
                <Link to="/">Return to Marketplace Landing Page</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="md:col-span-12">
            <CardHeader>
              <CardTitle className="text-base">Promotional &amp; Notification Preferences</CardTitle>
              <CardDescription>
                Control optional promotional emails and loyalty reward reminders. Transactional
                booking &amp; payment receipts are always sent for security.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col sm:flex-row gap-6 text-sm">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingNotif}
                  checked={notifData?.preferences.marketingEmailsEnabled ?? true}
                  onChange={(e) =>
                    void updateNotifPrefs({ marketingEmailsEnabled: e.target.checked })
                  }
                />
                <span className="text-slate-700 font-medium">
                  Receive promotional offer &amp; campaign emails
                </span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={savingNotif}
                  checked={notifData?.preferences.promotionalAlertsEnabled ?? true}
                  onChange={(e) =>
                    void updateNotifPrefs({ promotionalAlertsEnabled: e.target.checked })
                  }
                />
                <span className="text-slate-700 font-medium">
                  Receive loyalty points &amp; referral reward alerts
                </span>
              </label>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}
