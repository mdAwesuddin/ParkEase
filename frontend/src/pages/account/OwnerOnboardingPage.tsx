import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileUp,
  LifeBuoy,
  Loader2,
  LogOut,
  MessageSquareWarning,
  ShieldAlert,
  Star,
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
import {
  OwnerDocumentRow,
  OwnerVerificationStatusBadge,
  VerificationHistoryTimeline,
} from '@/features/trustOps/components/TrustOpsComponents'
import { useUploadOwnerDocumentMutation } from '@/features/trustOps/trustOpsApi'
import type {
  DocumentCategory,
  OwnerDocumentDto,
  OwnerVerificationHistoryDto,
} from '@/features/trustOps/trustOpsTypes'

const STATUS_META: Record<
  OwnerVerificationStatus,
  { title: string; description: string }
> = {
  INCOMPLETE: {
    title: 'Complete your owner profile & documents to request verification',
    description:
      'Fill in your contact and business details, upload any supporting verification documents, and submit for administrator review.',
  },
  PENDING_REVIEW: {
    title: 'Your owner profile is pending verification review',
    description:
      'Your submission is queued for Parqorbit administrator review. Only authorized administrators can approve or reject owner verification.',
  },
  INFORMATION_REQUESTED: {
    title: 'Administrator requested additional information',
    description:
      'Please review the administrator message below, update your details or upload replacement documents, and resubmit for review.',
  },
  APPROVED: {
    title: 'Owner account verified and approved',
    description:
      'Your owner verification is approved. Create and manage your parking listings in My Parking Spaces.',
  },
  REJECTED: {
    title: 'Verification not approved — corrections required',
    description:
      'Review the administrator rejection reason below, update your business profile or documents, and resubmit.',
  },
}

const DOC_CATEGORIES: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'BUSINESS_REGISTRATION', label: 'Business Registration' },
  { value: 'BUSINESS_LICENSE', label: 'Business License / Permit' },
  { value: 'ADDRESS_PROOF', label: 'Business Address Proof' },
  { value: 'IDENTITY_PROOF', label: 'Owner Identity Proof' },
  { value: 'TAX_REGISTRATION', label: 'Tax Registration (GST / PAN)' },
  { value: 'OTHER', label: 'Other Supporting Document' },
]

export function OwnerOnboardingPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const user = useAppSelector((state) => state.auth.user)
  const { data: ownerData, isLoading: isFetching, refetch } = useGetOwnerProfileQuery()

  const profile = ownerData?.ownerProfile ?? user?.ownerProfile ?? null
  const documents = (ownerData?.documents ?? []) as OwnerDocumentDto[]
  const reviewHistory = (ownerData?.reviewHistory ?? []) as OwnerVerificationHistoryDto[]
  const status: OwnerVerificationStatus = profile?.ownerVerificationStatus ?? 'INCOMPLETE'
  const meta = STATUS_META[status]

  const [formDraft, setFormDraft] = useState<Record<string, string>>({})
  const [docCategory, setDocCategory] = useState<DocumentCategory>('BUSINESS_REGISTRATION')
  const [docLabel, setDocLabel] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [replacesDocId, setReplacesDocId] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [updateOwnerProfile, { isLoading: isSaving }] = useUpdateOwnerProfileMutation()
  const [uploadDocument, { isLoading: isUploading }] = useUploadOwnerDocumentMutation()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  if (!user) return null

  const val = (key: string, fallback: string | null | undefined) =>
    formDraft[key] !== undefined ? formDraft[key] : (fallback ?? '')
  const setField = (key: string, value: string) =>
    setFormDraft((prev) => ({ ...prev, [key]: value }))

  const displayName = val('displayName', profile?.displayName)
  const phone = val('phone', profile?.phone)
  const businessName = val('businessName', profile?.businessName)
  const businessType = val('businessType', profile?.businessType)
  const businessEmail = val('businessEmail', profile?.businessEmail)
  const businessPhone = val('businessPhone', profile?.businessPhone)
  const addressLine1 = val('addressLine1', profile?.addressLine1)
  const city = val('city', profile?.city)
  const stateVal = val('state', profile?.state)
  const country = val('country', profile?.country || 'India')
  const postalCode = val('postalCode', profile?.postalCode)
  const regNumber = val('businessRegistrationNumber', profile?.businessRegistrationNumber)

  const canEditAndSubmit =
    status === 'INCOMPLETE' || status === 'REJECTED' || status === 'INFORMATION_REQUESTED'
  const hasCustomerRole = user.roles.includes('CUSTOMER')

  const handleSave = async (submitForReview: boolean) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      const result = await updateOwnerProfile({
        displayName: displayName.trim() || undefined,
        phone: phone.trim() || null,
        businessName: businessName.trim() || undefined,
        businessType: businessType.trim() || null,
        businessEmail: businessEmail.trim() || null,
        businessPhone: businessPhone.trim() || null,
        addressLine1: addressLine1.trim() || null,
        city: city.trim() || null,
        state: stateVal.trim() || null,
        country: country.trim() || null,
        postalCode: postalCode.trim() || null,
        businessRegistrationNumber: regNumber.trim() || null,
        submitForReview,
      }).unwrap()

      dispatch(setAuthUser({ ...user, ownerProfile: result.ownerProfile }))
      void refetch()
      setFeedback(
        submitForReview
          ? 'Owner profile submitted for administrator verification review (PENDING_REVIEW).'
          : 'Owner profile draft saved.',
      )
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedFile) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      const fd = new FormData()
      fd.append('file', selectedFile)
      fd.append('category', docCategory)
      if (docLabel.trim()) fd.append('label', docLabel.trim())
      if (replacesDocId) fd.append('replacesDocumentId', replacesDocId)
      await uploadDocument(fd).unwrap()
      setSelectedFile(null)
      setDocLabel('')
      setReplacesDocId('')
      void refetch()
      setFeedback('Private verification document uploaded securely.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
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
      <main className="container flex-1 py-10 lg:py-12 max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">Owner Onboarding &amp; Verification</Badge>
              <OwnerVerificationStatusBadge status={status} />
            </div>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Parking Owner Verification
            </h1>
            <p className="text-sm text-slate-600">
              Signed in as <strong className="text-brand-navy">{user.email}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" asChild>
              <Link to="/owner/listings">
                <Building2 className="h-4 w-4" />
                My Listings
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/owner/reviews">
                <Star className="h-4 w-4" />
                Reviews
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link to="/owner/support">
                <LifeBuoy className="h-4 w-4" />
                Support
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
                Driver View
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

        {/* Status Banner */}
        <Card className="border-slate-200">
          <CardContent className="p-5 flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-surface-soft border border-slate-200">
              {status === 'APPROVED' ? (
                <CheckCircle2 className="h-5 w-5 text-brand-teal" />
              ) : status === 'PENDING_REVIEW' ? (
                <Clock className="h-5 w-5 text-brand-amber" />
              ) : status === 'INFORMATION_REQUESTED' ? (
                <MessageSquareWarning className="h-5 w-5 text-sky-600" />
              ) : status === 'REJECTED' ? (
                <ShieldAlert className="h-5 w-5 text-red-600" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-slate-500" />
              )}
            </div>
            <div className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-brand-navy">{meta.title}</h2>
              <p className="text-sm text-slate-600">{meta.description}</p>
              {profile?.informationRequestMessage && (
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs text-sky-900">
                  <strong>Administrator Information Request:</strong>{' '}
                  {profile.informationRequestMessage}
                </div>
              )}
              {profile?.rejectionReason && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                  <strong>Rejection Reason:</strong> {profile.rejectionReason}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {feedback && (
          <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </p>
        )}
        {errorMessage && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            {errorMessage}
          </p>
        )}

        {/* Owner & Business Details Form */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-brand-teal" />
              Owner &amp; Business Profile
            </CardTitle>
            <CardDescription>
              Provide complete contact and business details for verification review.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isFetching && !profile ? (
              <div className="py-8 flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading owner profile…
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void handleSave(true)
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-display-name">Owner / Contact Name *</Label>
                    <Input
                      id="owner-display-name"
                      value={displayName}
                      onChange={(e) => setField('displayName', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-phone">Personal / Contact Phone</Label>
                    <Input
                      id="owner-phone"
                      value={phone}
                      onChange={(e) => setField('phone', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      placeholder="+91 98765 43210"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-business-name">Facility / Business Name *</Label>
                    <Input
                      id="owner-business-name"
                      value={businessName}
                      onChange={(e) => setField('businessName', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-business-type">Business Type</Label>
                    <Input
                      id="owner-business-type"
                      value={businessType}
                      onChange={(e) => setField('businessType', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                      placeholder="Individual / Proprietorship / Pvt Ltd"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-business-email">Business Email</Label>
                    <Input
                      id="owner-business-email"
                      type="email"
                      value={businessEmail}
                      onChange={(e) => setField('businessEmail', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-business-phone">Business Phone</Label>
                    <Input
                      id="owner-business-phone"
                      value={businessPhone}
                      onChange={(e) => setField('businessPhone', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="owner-address">Business Address</Label>
                    <Input
                      id="owner-address"
                      value={addressLine1}
                      onChange={(e) => setField('addressLine1', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-city">City</Label>
                    <Input
                      id="owner-city"
                      value={city}
                      onChange={(e) => setField('city', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-state">State</Label>
                    <Input
                      id="owner-state"
                      value={stateVal}
                      onChange={(e) => setField('state', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-postal">Postal Code</Label>
                    <Input
                      id="owner-postal"
                      value={postalCode}
                      onChange={(e) => setField('postalCode', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="owner-reg">Business Registration / License No. (optional)</Label>
                    <Input
                      id="owner-reg"
                      value={regNumber}
                      onChange={(e) => setField('businessRegistrationNumber', e.target.value)}
                      disabled={!canEditAndSubmit || isSaving}
                    />
                  </div>
                </div>

                {canEditAndSubmit && (
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <Button
                      type="submit"
                      disabled={isSaving || !displayName.trim() || !businessName.trim()}
                    >
                      {isSaving ? 'Submitting…' : 'Submit for Verification Review'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isSaving}
                      onClick={() => void handleSave(false)}
                    >
                      Save Draft
                    </Button>
                  </div>
                )}
              </form>
            )}
          </CardContent>
        </Card>

        {/* Private Verification Documents */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileUp className="h-4 w-4 text-brand-teal" />
              Verification Documents ({documents.length})
            </CardTitle>
            <CardDescription>
              Files are stored privately (PDF, JPEG, PNG, WEBP up to 10 MB) and accessible only to
              you and authorized Parqorbit administrators.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => void handleUploadDoc(e)}
              className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end rounded-2xl border border-slate-200 bg-surface-soft p-4"
            >
              <div>
                <Label className="text-xs">Document Category</Label>
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value as DocumentCategory)}
                  className="mt-1 flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  {DOC_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Label (optional)</Label>
                <Input
                  value={docLabel}
                  onChange={(e) => setDocLabel(e.target.value)}
                  placeholder="e.g. Trade License 2026"
                  className="mt-1 bg-white"
                />
              </div>
              <div>
                <Label className="text-xs">Select PDF / Image</Label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="mt-1 block w-full text-xs text-slate-600"
                />
              </div>
              <Button type="submit" size="sm" disabled={isUploading || !selectedFile}>
                {isUploading ? 'Uploading…' : replacesDocId ? 'Upload Replacement' : 'Upload Document'}
              </Button>
            </form>

            {documents.length === 0 ? (
              <p className="text-xs text-slate-500">No documents uploaded yet.</p>
            ) : (
              <div className="space-y-3">
                {documents.map((doc) => (
                  <OwnerDocumentRow
                    key={doc.id}
                    doc={doc}
                    endpointPath={`/owners/documents/${doc.id}`}
                    adminActions={
                      (doc.reviewStatus === 'REJECTED' ||
                        doc.reviewStatus === 'REPLACEMENT_REQUESTED') && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDocCategory(doc.category)
                            setReplacesDocId(doc.id)
                            setFeedback(`Select a replacement file above for ${doc.originalFileName}.`)
                          }}
                        >
                          Replace Document
                        </Button>
                      )
                    }
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Verification Review History */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Verification History</CardTitle>
          </CardHeader>
          <CardContent>
            <VerificationHistoryTimeline items={reviewHistory} />
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
