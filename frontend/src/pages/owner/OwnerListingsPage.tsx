import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  Edit3,
  ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  useDeleteOwnerListingMutation,
  useGetOwnerListingsQuery,
  useSubmitOwnerListingMutation,
} from '@/features/parking/parkingApi'
import {
  LISTING_STATUS_META,
  formatCategoryLabel,
  formatPrice,
  type ListingStatus,
} from '@/features/parking/parkingTypes'

const STATUS_FILTERS: Array<{ value: ListingStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Spaces' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PENDING_REVIEW', label: 'Pending Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
]

export function OwnerListingsPage() {
  const navigate = useNavigate()
  const [statusFilter, setStatusFilter] = useState<ListingStatus | 'ALL'>('ALL')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const { data, isLoading, isError, refetch } = useGetOwnerListingsQuery(
    statusFilter === 'ALL' ? undefined : { status: statusFilter },
  )

  const [submitListing, { isLoading: isSubmitting }] = useSubmitOwnerListingMutation()
  const [deleteListing, { isLoading: isDeleting }] = useDeleteOwnerListingMutation()

  const summary = data?.summary ?? {
    total: 0,
    byStatus: { DRAFT: 0, PENDING_REVIEW: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 },
  }
  const listings = data?.listings ?? []

  const handleSubmitForReview = async (id: string, title: string) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await submitListing(id).unwrap()
      setFeedback(`"${title}" submitted for administrator verification review.`)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleDelete = async (id: string, title: string) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await deleteListing(id).unwrap()
      setFeedback(`"${title}" was deleted.`)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-12 max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="default">Owner Workspace</Badge>
              <Badge variant="teal">Parking Listings</Badge>
            </div>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              My Parking Spaces
            </h1>
            <p className="text-sm text-slate-600">
              Create, configure, upload photos, and submit your parking facilities for Parqorbit
              discovery.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="outline" size="sm" asChild>
              <Link to="/owner/bookings">
                <Clock className="h-4 w-4 text-brand-teal" />
                Bookings &amp; Gate Check-In
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/owner/onboarding">
                <Building2 className="h-4 w-4" />
                Owner Verification
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/owner/listings/new">
                <Plus className="h-4 w-4" />
                Add Parking Listing
              </Link>
            </Button>
          </div>
        </div>

        {/* Overview KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total Spaces', value: summary.total, tone: 'text-brand-navy' },
            { label: 'Drafts', value: summary.byStatus.DRAFT, tone: 'text-slate-700' },
            {
              label: 'Pending Review',
              value: summary.byStatus.PENDING_REVIEW,
              tone: 'text-brand-amber',
            },
            { label: 'Approved Live', value: summary.byStatus.APPROVED, tone: 'text-brand-teal' },
            { label: 'Rejected', value: summary.byStatus.REJECTED, tone: 'text-red-600' },
            { label: 'Suspended', value: summary.byStatus.SUSPENDED, tone: 'text-slate-500' },
          ].map((stat) => (
            <Card key={stat.label} className="border-slate-200/90">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </p>
                <p className={`mt-1 font-heading text-2xl font-extrabold tabular-nums ${stat.tone}`}>
                  {stat.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((filter) => {
            const active = statusFilter === filter.value
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setStatusFilter(filter.value)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand-navy text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-teal hover:text-brand-navy'
                }`}
              >
                {filter.label}
              </button>
            )
          })}
        </div>

        {feedback && (
          <div className="flex items-center gap-2 rounded-2xl border border-brand-teal/25 bg-brand-teal-soft px-4 py-3 text-xs font-semibold text-brand-navy">
            <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
            {feedback}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </div>
        )}

        {/* Listings Content */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading your parking listings…
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Could not load your parking listings.
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : listings.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200">
            <CardContent className="p-10 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-teal-soft text-brand-teal">
                <Building2 className="h-6 w-6" />
              </div>
              <h2 className="font-heading text-lg font-bold text-brand-navy">
                No parking listings found
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Start by creating a parking listing draft with location coordinates, capacities,
                pricing, amenities, and photos.
              </p>
              <Button asChild>
                <Link to="/owner/listings/new">
                  <Plus className="h-4 w-4" />
                  Create Your First Listing
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {listings.map((listing) => {
              const statusMeta = LISTING_STATUS_META[listing.status]
              const primaryImage = listing.images.find((i) => i.isPrimary) ?? listing.images[0]
              const canSubmit = listing.status === 'DRAFT' || listing.status === 'REJECTED'
              const canDelete = listing.status === 'DRAFT' || listing.status === 'REJECTED'
              const canEdit = listing.status !== 'SUSPENDED'

              return (
                <Card key={listing.id} className="overflow-hidden border-slate-200/90">
                  <CardContent className="p-0">
                    <div className="flex flex-col md:flex-row">
                      {/* Thumbnail */}
                      <div className="md:w-56 shrink-0 bg-slate-100 relative min-h-[160px] flex items-center justify-center">
                        {primaryImage ? (
                          <img
                            src={primaryImage.publicUrl}
                            alt={primaryImage.altText ?? listing.title}
                            className="h-full w-full object-cover max-h-[220px]"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-400 p-6">
                            <ImageIcon className="h-8 w-8" />
                            <span className="text-xs font-medium">No photos yet</span>
                          </div>
                        )}
                        <div className="absolute top-3 left-3">
                          <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
                        </div>
                      </div>

                      {/* Details */}
                      <div className="flex-1 p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-teal">
                                {formatCategoryLabel(listing.category)}
                              </p>
                              <h2 className="font-heading text-lg font-bold text-brand-navy">
                                {listing.title}
                              </h2>
                            </div>
                            <div className="text-right">
                              <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                                {listing.startingHourlyRate !== null
                                  ? `${formatPrice(listing.startingHourlyRate, listing.currency)}/hr`
                                  : 'Price not set'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {listing.totalCapacity} total configured bays
                              </p>
                            </div>
                          </div>

                          <p className="flex items-center gap-1.5 text-xs text-slate-600">
                            <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0" />
                            {listing.addressLine1}, {listing.city}, {listing.state}{' '}
                            {listing.postalCode}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium">
                              <Car className="h-3.5 w-3.5 text-slate-500" />
                              {listing.capacities.length}{' '}
                              {listing.capacities.length === 1 ? 'vehicle type' : 'vehicle types'}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium">
                              <ImageIcon className="h-3.5 w-3.5 text-slate-500" />
                              {listing.images.length}{' '}
                              {listing.images.length === 1 ? 'photo' : 'photos'}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium">
                              <Clock className="h-3.5 w-3.5 text-slate-500" />
                              Updated {new Date(listing.updatedAt).toLocaleDateString()}
                            </span>
                          </div>

                          {listing.rejectionReason &&
                            (listing.status === 'REJECTED' || listing.status === 'SUSPENDED') && (
                              <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                                <div>
                                  <p className="font-bold">
                                    {listing.status === 'REJECTED'
                                      ? 'Administrator Rejection Feedback:'
                                      : 'Suspension Reason:'}
                                  </p>
                                  <p>{listing.rejectionReason}</p>
                                </div>
                              </div>
                            )}
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                          <div className="flex flex-wrap items-center gap-2">
                            {canEdit && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => navigate(`/owner/listings/${listing.id}/edit`)}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                {listing.status === 'DRAFT' ? 'Continue Editing' : 'Edit Listing'}
                              </Button>
                            )}
                            {canSubmit && (
                              <Button
                                size="sm"
                                disabled={isSubmitting}
                                onClick={() => void handleSubmitForReview(listing.id, listing.title)}
                              >
                                <Send className="h-3.5 w-3.5" />
                                {listing.status === 'REJECTED'
                                  ? 'Resubmit for Review'
                                  : 'Submit for Review'}
                              </Button>
                            )}
                            {listing.status === 'APPROVED' && (
                              <Button variant="ghost" size="sm" asChild>
                                <Link to={`/parking/${listing.id}`}>View Live Listing</Link>
                              </Button>
                            )}
                          </div>

                          {canDelete && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              disabled={isDeleting}
                              onClick={() => void handleDelete(listing.id, listing.title)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}
