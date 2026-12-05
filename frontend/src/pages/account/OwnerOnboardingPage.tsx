import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  ShieldAlert,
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
  useGetOwnerProfileQuery,
  useLogoutMutation,
  useUpdateOwnerProfileMutation,
} from '@/features/auth/authApi'
import { clearAuth, setActiveRole, setAuthUser } from '@/features/auth/authSlice'
import type { OwnerVerificationStatus } from '@/features/auth/authTypes'

const STATUS_META: Record<
  OwnerVerificationStatus,
  {
    label: string
    badgeVariant: 'amber' | 'teal' | 'neutral' | 'outline'
    title: string
    description: string
  }
> = {
  INCOMPLETE: {
    label: 'INCOMPLETE',
    badgeVariant: 'neutral',
    title: 'Complete your owner profile to request verification',
    description:
      'Provide your contact display name and parking facility or business name below, then submit for administrator review.',
  },
  PENDING_REVIEW: {
    label: 'PENDING_REVIEW',
    badgeVariant: 'amber',
    title: 'Your owner profile is pending verification review',
    description:
      'Your details have been submitted. Only authorized Parqorbit administrators can approve or reject owner verification.',
  },
  APPROVED: {
    label: 'APPROVED',
    badgeVariant: 'teal',
    title: 'Owner account verified and approved',
    description:
      'Your owner verification is approved. Create and manage your parking listings in My Parking Spaces.',
  },
  REJECTED: {
    label: 'REJECTED',
    badgeVariant: 'outline',
    title: 'Additional details required for owner verification',
    description:
      'Your previous verification submission was not approved. Update your profile information below and resubmit for review.',
  },
}

export function OwnerOnboardingPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const { data: ownerData, isLoading: isFetching } = useGetOwnerProfileQuery()

  const profile = ownerData?.ownerProfile ?? user?.ownerProfile ?? null
  const status: OwnerVerificationStatus = profile?.ownerVerificationStatus ?? 'INCOMPLETE'
  const meta = STATUS_META[status]

  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null)
  const [businessNameDraft, setBusinessNameDraft] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [updateOwnerProfile, { isLoading: isSaving }] = useUpdateOwnerProfileMutation()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const displayName = displayNameDraft ?? profile?.displayName ?? ''
  const businessName = businessNameDraft ?? profile?.businessName ?? ''

  if (!user) return null

  const canEditAndSubmit = status === 'INCOMPLETE' || status === 'REJECTED'
  const hasCustomerRole = user.roles.includes('CUSTOMER')

  const handleSave = async (submitForReview: boolean) => {
    setFeedback(null)
    setErrorMessage(null)

    try {
      const result = await updateOwnerProfile({
        displayName: displayName.trim() || undefined,
        businessName: businessName.trim() || undefined,
        submitForReview,
      }).unwrap()

      dispatch(
        setAuthUser({
          ...user,
          ownerProfile: result.ownerProfile,
        }),
      )

      setFeedback(
        submitForReview
          ? 'Owner profile submitted for verification review (PENDING_REVIEW).'
          : 'Owner profile draft saved.',
      )
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault()
    void handleSave(true)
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
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">Owner Onboarding</Badge>
              <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
            </div>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Parking Owner Verification
            </h1>
            <p className="text-sm text-slate-600">
              Signed in as <strong className="text-brand-navy">{user.email}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button size="sm" asChild>
              <Link to="/owner/listings">
                <Building2 className="h-4 w-4" />
                Manage Parking Listings
              </Link>
            </Button>
            {hasCustomerRole && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  dispatch(setActiveRole('CUSTOMER'))
                  navigate('/account')
                }}
              >
                <User className="h-4 w-4 text-slate-500" />
                Switch to Driver View
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleLogout()}
              disabled={isLoggingOut}
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>

        {/* Status Banner Card */}
        <Card className="border-slate-200">
          <CardContent className="p-6 flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-soft border border-slate-200">
              {status === 'APPROVED' ? (
                <CheckCircle2 className="h-5 w-5 text-brand-teal" />
              ) : status === 'PENDING_REVIEW' ? (
                <Clock className="h-5 w-5 text-brand-amber" />
              ) : status === 'REJECTED' ? (
                <ShieldAlert className="h-5 w-5 text-red-600" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-slate-500" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="font-heading text-base font-bold text-brand-navy">{meta.title}</h2>
              <p className="text-sm text-slate-600 leading-relaxed">{meta.description}</p>
            </div>
          </CardContent>
        </Card>

        {/* Owner Profile Form */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand-teal" />
              Owner Profile Details
            </CardTitle>
            <CardDescription>
              Owner verification status is tracked independently of your general account status.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isFetching && !profile ? (
              <div className="py-8 flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading owner profile…
              </div>
            ) : (
              <form onSubmit={handleSubmitForm} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="owner-display-name">Owner / Contact Name</Label>
                    <Input
                      id="owner-display-name"
                      placeholder="e.g. Maya Patel"
                      value={displayName}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="owner-business-name">Facility / Business Name</Label>
                    <Input
                      id="owner-business-name"
                      placeholder="e.g. Mercer Deck Operations LLC"
                      value={businessName}
                      onChange={(e) => setBusinessNameDraft(e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      required
                    />
                  </div>
                </div>

                {feedback && (
                  <p className="flex items-center gap-2 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3.5 py-2.5 text-xs font-semibold text-brand-navy">
                    <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                    {feedback}
                  </p>
                )}

                {errorMessage && (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                  >
                    {errorMessage}
                  </p>
                )}

                {canEditAndSubmit ? (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button
                      type="submit"
                      disabled={isSaving || !displayName.trim() || !businessName.trim()}
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting…
                        </>
                      ) : (
                        'Submit for Verification Review'
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving || (!displayName.trim() && !businessName.trim())}
                      onClick={() => void handleSave(false)}
                    >
                      Save Draft
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
                    <span>
                      Current verification status: <strong className="text-brand-navy">{status}</strong>
                    </span>
                    <Link to="/" className="font-semibold text-brand-teal hover:underline">
                      Back to Marketplace
                    </Link>
                  </div>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
