import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  History,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { useAppDispatch } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError, useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'
import { LeafletDiscoveryMap } from '@/features/parking/components/LeafletDiscoveryMap'
import {
  useApproveAdminListingMutation,
  useGetAdminListingDetailQuery,
  useRejectAdminListingMutation,
  useSuspendAdminListingMutation,
} from '@/features/parking/parkingApi'
import {
  useAdminReinstateListingMutation,
  useAdminRequestListingCorrectionsMutation,
} from '@/features/trustOps/trustOpsApi'
import {
  DAYS_OF_WEEK,
  LISTING_STATUS_META,
  formatCategoryLabel,
  formatPrice,
  formatVehicleTypeLabel,
} from '@/features/parking/parkingTypes'

export function AdminListingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const dispatch = useAppDispatch()

  const { data, isLoading, isError } = useGetAdminListingDetailQuery(id ?? '', { skip: !id })
  const [approveListing, { isLoading: isApproving }] = useApproveAdminListingMutation()
  const [rejectListing, { isLoading: isRejecting }] = useRejectAdminListingMutation()
  const [suspendListing, { isLoading: isSuspending }] = useSuspendAdminListingMutation()
  const [requestCorrections, { isLoading: isRequestingCorrections }] =
    useAdminRequestListingCorrectionsMutation()
  const [reinstateListing, { isLoading: isReinstating }] = useAdminReinstateListingMutation()
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const [approveNote, setApproveNote] = useState('')
  const [moderationReason, setModerationReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const listing = data?.listing
  const isBusy =
    isApproving || isRejecting || isSuspending || isRequestingCorrections || isReinstating

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
    }
  }

  const handleApprove = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await approveListing({ id, note: approveNote.trim() || undefined }).unwrap()
      setApproveNote('')
      setFeedback('Listing approved and published for public discovery.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleReject = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    if (moderationReason.trim().length < 5) {
      setErrorMessage('Please enter a rejection reason of at least 5 characters.')
      return
    }
    try {
      await rejectListing({ id, reason: moderationReason.trim() }).unwrap()
      setModerationReason('')
      setFeedback('Listing rejected with feedback recorded in approval history.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleRequestCorrections = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    if (moderationReason.trim().length < 5) {
      setErrorMessage('Please explain what corrections are required (min 5 characters).')
      return
    }
    try {
      await requestCorrections({ id, reason: moderationReason.trim() }).unwrap()
      setModerationReason('')
      setFeedback('Corrections requested and owner notified.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleReinstate = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    if (moderationReason.trim().length < 5) {
      setErrorMessage('Please provide a reinstatement reason (min 5 characters).')
      return
    }
    try {
      await reinstateListing({ id, reason: moderationReason.trim() }).unwrap()
      setModerationReason('')
      setFeedback('Suspended listing reinstated and republished.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleSuspend = async () => {
    if (!id) return
    setFeedback(null)
    setErrorMessage(null)
    if (moderationReason.trim().length < 5) {
      setErrorMessage('Please enter a suspension reason of at least 5 characters.')
      return
    }
    try {
      await suspendListing({ id, reason: moderationReason.trim() }).unwrap()
      setModerationReason('')
      setFeedback('Listing suspended and immediately removed from public discovery.')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container h-[70px] flex items-center justify-between">
          <Link to="/admin/portal" aria-label="Parqorbit Admin Portal">
            <BrandLogo />
          </Link>
          <div className="flex items-center gap-3">
            <Badge variant="default">ADMIN MODERATION</Badge>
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
      </header>

      <main className="container py-8 lg:py-10 max-w-6xl space-y-6">
        <Link
          to="/admin/listings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Moderation Queue
        </Link>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading listing review details…
          </div>
        ) : isError || !listing ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">Parking listing not found.</p>
              <Button variant="outline" asChild>
                <Link to="/admin/listings">Return to Queue</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Review Details */}
            <div className="lg:col-span-8 space-y-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={LISTING_STATUS_META[listing.status].badgeVariant}>
                    {LISTING_STATUS_META[listing.status].label}
                  </Badge>
                  <Badge variant="neutral">{formatCategoryLabel(listing.category)}</Badge>
                </div>
                <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
                  {listing.title}
                </h1>
                <p className="flex items-center gap-1.5 text-sm text-slate-600">
                  <MapPin className="h-4 w-4 text-brand-teal shrink-0" />
                  {listing.addressLine1}, {listing.city}, {listing.state} {listing.postalCode},{' '}
                  {listing.country}
                </p>
              </div>

              {/* Photo Gallery */}
              {listing.images.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Submitted Photos ({listing.images.length})</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {listing.images.map((img) => (
                        <div
                          key={img.id}
                          className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 h-48"
                        >
                          <img
                            src={img.publicUrl}
                            alt={img.altText ?? listing.title}
                            className="h-full w-full object-cover"
                          />
                          {img.isPrimary && (
                            <div className="absolute top-2 left-2">
                              <Badge variant="teal">Primary</Badge>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Owner & Site Contact Info (Admin Audit View) */}
              <Card>
                <CardHeader>
                  <CardTitle>Owner Account &amp; Private Site Contact</CardTitle>
                  <CardDescription>
                    Visible to administrators only. Private contact info is never returned to
                    customers.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Owner Email</p>
                    <p className="font-semibold text-brand-navy">{listing.owner?.email}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Business Name</p>
                    <p className="font-semibold text-brand-navy">
                      {listing.owner?.businessName || 'Not set'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Owner Verification</p>
                    <Badge variant="neutral">
                      {listing.owner?.ownerVerificationStatus ?? 'INCOMPLETE'}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-500">Site Contact</p>
                    <p className="text-slate-700">
                      {[listing.contactName, listing.contactPhone, listing.contactEmail]
                        .filter(Boolean)
                        .join(' · ') || 'None provided'}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Location Map */}
              <Card>
                <CardHeader>
                  <CardTitle>Coordinates &amp; Entrance Verification</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <LeafletDiscoveryMap
                    markers={[
                      {
                        id: listing.id,
                        title: listing.title,
                        latitude: listing.latitude,
                        longitude: listing.longitude,
                        entranceLatitude: listing.entranceLatitude,
                        entranceLongitude: listing.entranceLongitude,
                        startingHourlyRate: listing.startingHourlyRate,
                        currency: listing.currency,
                      },
                    ]}
                    selectedId={listing.id}
                    showEntrancePin
                    heightClassName="h-[300px]"
                  />
                  <p className="text-xs text-slate-600">
                    Facility: {listing.latitude}, {listing.longitude}
                    {listing.entranceLatitude !== null && listing.entranceLongitude !== null
                      ? ` · Entrance: ${listing.entranceLatitude}, ${listing.entranceLongitude}`
                      : ''}
                  </p>
                  {listing.entranceInstructions && (
                    <p className="text-xs text-slate-700">
                      <strong>Entrance notes:</strong> {listing.entranceInstructions}
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Capacities, Pricing, Amenities & Hours */}
              <Card>
                <CardHeader>
                  <CardTitle>Configuration Details</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5 text-sm">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Description &amp; Rules
                    </p>
                    <p className="text-slate-700 whitespace-pre-line">{listing.description}</p>
                    {listing.rules && (
                      <p className="mt-2 text-xs text-slate-600">
                        <strong>Rules:</strong> {listing.rules}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Capacities ({listing.totalCapacity} total bays)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {listing.capacities.map((c) => (
                        <Badge key={c.vehicleType} variant="neutral">
                          {formatVehicleTypeLabel(c.vehicleType)}: {c.totalCapacity}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Pricing Rules
                    </p>
                    <div className="space-y-2">
                      {listing.pricing.map((p, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-surface-soft px-3.5 py-2 text-xs flex flex-wrap justify-between gap-2"
                        >
                          <span className="font-bold text-brand-navy">
                            {formatVehicleTypeLabel(p.vehicleType)}
                          </span>
                          <span>
                            Hourly: <strong>{formatPrice(p.hourlyRate, p.currency)}</strong> ·
                            Daily: <strong>{formatPrice(p.dailyRate, p.currency)}</strong> ·
                            Overnight: <strong>{formatPrice(p.overnightRate, p.currency)}</strong> ·
                            Min {p.minDurationMinutes}m
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Amenities
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {listing.amenities.map((a) => (
                        <Badge key={a.code} variant="teal">
                          {a.name}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {listing.operatingHours.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                        Operating Hours
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {listing.operatingHours.map((oh) => (
                          <div
                            key={oh.dayOfWeek}
                            className="flex justify-between rounded-lg bg-surface-soft px-3 py-1.5"
                          >
                            <span className="font-semibold">{DAYS_OF_WEEK[oh.dayOfWeek]}</span>
                            <span>
                              {oh.isClosed
                                ? 'Closed'
                                : oh.is24Hours
                                  ? '24 Hours'
                                  : `${oh.openTime} – ${oh.closeTime}${oh.isOvernight ? ' (Overnight)' : ''}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Moderation Actions & Audit History */}
            <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
              <Card className="border-slate-200">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-brand-teal" />
                    Moderation Actions
                  </CardTitle>
                  <CardDescription>
                    Every status transition is persisted in the listing approval audit log.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {feedback && (
                    <div className="flex items-center gap-2 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3 py-2.5 text-xs font-semibold text-brand-navy">
                      <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                      {feedback}
                    </div>
                  )}

                  {errorMessage && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                    >
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {errorMessage}
                    </div>
                  )}

                  {/* Approve Section */}
                  {listing.status !== 'APPROVED' && listing.status !== 'DRAFT' && (
                    <div className="space-y-2 pb-4 border-b border-slate-100">
                      <Label htmlFor="approve-note">Approval Note (Optional)</Label>
                      <Input
                        id="approve-note"
                        placeholder="e.g. Verified coordinates and pricing"
                        value={approveNote}
                        onChange={(e) => setApproveNote(e.target.value)}
                      />
                      <Button
                        type="button"
                        className="w-full"
                        disabled={isBusy}
                        onClick={() => void handleApprove()}
                      >
                        {isApproving ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Approve &amp; Publish Listing
                      </Button>
                    </div>
                  )}

                  {/* Reject / Suspend Section */}
                  <div className="space-y-2.5">
                    <Label htmlFor="moderation-reason">
                      Rejection / Suspension Reason (Required)
                    </Label>
                    <textarea
                      id="moderation-reason"
                      rows={3}
                      placeholder="Explain clearly what needs correction or why the listing is suspended..."
                      value={moderationReason}
                      onChange={(e) => setModerationReason(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-brand-navy focus:border-brand-teal focus:outline-none"
                    />
                    <div className="grid grid-cols-1 gap-2">
                      {listing.status !== 'DRAFT' && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            disabled={isBusy}
                            onClick={() => void handleRequestCorrections()}
                          >
                            {isRequestingCorrections ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-amber-600" />
                            )}
                            Request Corrections
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full border-red-200 text-red-700 hover:bg-red-50"
                            disabled={isBusy}
                            onClick={() => void handleReject()}
                          >
                            {isRejecting ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <XCircle className="h-4 w-4" />
                            )}
                            Reject Listing
                          </Button>
                        </>
                      )}
                      {listing.status === 'SUSPENDED' ? (
                        <Button
                          type="button"
                          className="w-full"
                          disabled={isBusy}
                          onClick={() => void handleReinstate()}
                        >
                          {isReinstating ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Reinstate Listing
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="navy"
                          className="w-full"
                          disabled={isBusy}
                          onClick={() => void handleSuspend()}
                        >
                          {isSuspending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Ban className="h-4 w-4" />
                          )}
                          Suspend Listing
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Approval Audit History */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <History className="h-4 w-4 text-brand-teal" />
                    Listing Approval History
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {listing.approvalHistory.length === 0 ? (
                    <p className="text-xs text-slate-500">No status transitions recorded yet.</p>
                  ) : (
                    listing.approvalHistory.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-slate-200 bg-surface-soft p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-brand-navy">
                            {entry.previousStatus} → {entry.newStatus}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(entry.createdAt).toLocaleString()}
                          </span>
                        </div>
                        {entry.actorEmail && (
                          <p className="text-[11px] text-slate-500">By: {entry.actorEmail}</p>
                        )}
                        {entry.reason && <p className="text-slate-700">{entry.reason}</p>}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
