import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  Building2,
  Eye,
  ImageIcon,
  Loader2,
  LogOut,
  MapPin,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { useAppDispatch } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'
import { useGetAdminListingsQuery } from '@/features/parking/parkingApi'
import {
  LISTING_STATUS_META,
  formatCategoryLabel,
  formatPrice,
  type ListingStatus,
} from '@/features/parking/parkingTypes'

const ADMIN_STATUS_TABS: Array<{ value: ListingStatus | 'ALL'; label: string }> = [
  { value: 'PENDING_REVIEW', label: 'Pending Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'ALL', label: 'All Listings' },
]

export function AdminListingsPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const [statusFilter, setStatusFilter] = useState<ListingStatus | 'ALL'>('PENDING_REVIEW')
  const [searchInput, setSearchInput] = useState('')
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const { data, isLoading, isError, refetch } = useGetAdminListingsQuery({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    search: searchInput.trim() || undefined,
  })

  const summary = data?.summary ?? {
    total: 0,
    byStatus: { DRAFT: 0, PENDING_REVIEW: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 },
  }
  const listings = data?.listings ?? []

  const handleLogout = async () => {
    try {
      await logoutMutation().unwrap()
    } finally {
      dispatch(clearAuth())
      navigate('/', { replace: true })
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Link
              to="/admin/portal"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Admin Portal
            </Link>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy flex items-center gap-2.5">
              <ShieldCheck className="h-7 w-7 text-brand-teal" />
              Parking Listing Moderation
            </h1>
            <p className="text-sm text-slate-600">
              Review submitted parking spaces, verify accuracy, and manage publication status.
            </p>
          </div>
        </div>

        {/* Status Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: summary.total, tone: 'text-brand-navy' },
            { label: 'Pending Review', value: summary.byStatus.PENDING_REVIEW, tone: 'text-brand-amber' },
            { label: 'Approved', value: summary.byStatus.APPROVED, tone: 'text-brand-teal' },
            { label: 'Rejected', value: summary.byStatus.REJECTED, tone: 'text-red-600' },
            { label: 'Suspended', value: summary.byStatus.SUSPENDED, tone: 'text-slate-600' },
            { label: 'Drafts', value: summary.byStatus.DRAFT, tone: 'text-slate-500' },
          ].map((item) => (
            <Card key={item.label} className="border-slate-200">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {item.label}
                </p>
                <p className={`mt-1 font-heading text-2xl font-extrabold tabular-nums ${item.tone}`}>
                  {item.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Status Tabs + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {ADMIN_STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-brand-navy text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-teal hover:text-brand-navy'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Search listings by name, city, or owner email"
              placeholder="Search title, city, or owner…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-10 text-xs"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading moderation queue…
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Could not load parking listings for moderation.
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : listings.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200">
            <CardContent className="p-10 text-center space-y-2">
              <Building2 className="h-8 w-8 mx-auto text-slate-400" />
              <p className="font-heading text-base font-bold text-brand-navy">
                No listings in this moderation bucket
              </p>
              <p className="text-xs text-slate-500">
                Switch status tabs above or clear the search query to inspect other listings.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {listings.map((listing) => {
              const statusMeta = LISTING_STATUS_META[listing.status]
              const primaryImage = listing.images.find((i) => i.isPrimary) ?? listing.images[0]

              return (
                <Card key={listing.id} className="overflow-hidden border-slate-200">
                  <CardContent className="p-0 flex flex-col sm:flex-row">
                    <div className="sm:w-44 shrink-0 bg-slate-100 relative min-h-[130px] flex items-center justify-center">
                      {primaryImage ? (
                        <img
                          src={primaryImage.publicUrl}
                          alt={listing.title}
                          className="h-full w-full object-cover max-h-[170px]"
                        />
                      ) : (
                        <ImageIcon className="h-7 w-7 text-slate-400" />
                      )}
                      <div className="absolute top-2.5 left-2.5">
                        <Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
                      </div>
                    </div>

                    <div className="flex-1 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-teal">
                          {formatCategoryLabel(listing.category)}
                        </p>
                        <h2 className="font-heading text-lg font-bold text-brand-navy">
                          {listing.title}
                        </h2>
                        <p className="flex items-center gap-1 text-xs text-slate-600">
                          <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0" />
                          {listing.addressLine1}, {listing.city}, {listing.state}
                        </p>
                        <p className="text-xs text-slate-500">
                          Owner:{' '}
                          <strong className="text-brand-navy">
                            {listing.owner?.businessName || listing.owner?.email || 'Unknown'}
                          </strong>{' '}
                          ({listing.owner?.email}) · {listing.totalCapacity} bays ·{' '}
                          {formatPrice(listing.startingHourlyRate, listing.currency)}/hr
                        </p>
                      </div>

                      <Button size="sm" asChild className="shrink-0">
                        <Link to={`/admin/listings/${listing.id}`}>
                          <Eye className="h-4 w-4" />
                          Review Listing
                        </Link>
                      </Button>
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
