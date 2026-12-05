import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CalendarClock, Clock, Loader2, Search } from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  useGetOwnerBookingsQuery,
  useGetOwnerParkingSessionsQuery,
} from '@/features/bookings/bookingApi'
import {
  formatBookingDateTime,
  formatDurationMinutes,
} from '@/features/bookings/bookingTypes'
import { BookingCard } from '@/features/bookings/components/BookingCard'
import { QrScannerPanel } from '@/features/bookings/components/QrScannerPanel'
import { useGetOwnerListingsQuery } from '@/features/parking/parkingApi'

const OWNER_BUCKETS = [
  { key: 'all', label: 'All Bookings' },
  { key: 'today', label: "Today's" },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'active', label: 'Active Sessions' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'expired', label: 'Expired' },
] as const

export function OwnerBookingsPage() {
  const [bucket, setBucket] = useState<(typeof OWNER_BUCKETS)[number]['key']>('all')
  const [listingId, setListingId] = useState('')
  const [search, setSearch] = useState('')
  const [date, setDate] = useState('')
  const [page, setPage] = useState(1)
  const [viewMode, setViewMode] = useState<'bookings' | 'sessions'>('bookings')

  const { data: listingsData } = useGetOwnerListingsQuery()
  const ownerListings = listingsData?.listings ?? []

  const { data, isLoading, isError, refetch } = useGetOwnerBookingsQuery({
    bucket,
    listingId: listingId || undefined,
    search: search.trim() || undefined,
    date: date || undefined,
    page,
    limit: 20,
  })

  const { data: sessionsData, isLoading: isLoadingSessions } = useGetOwnerParkingSessionsQuery(
    { listingId: listingId || undefined, page: 1, limit: 25 },
    { skip: viewMode !== 'sessions' },
  )

  const bookings = data?.bookings ?? []
  const summary = data?.summary ?? {
    total: 0,
    today: 0,
    upcoming: 0,
    active: 0,
    completed: 0,
    cancelled: 0,
    expired: 0,
    pendingPaymentObligations: 0,
  }
  const pagination = data?.pagination

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant="default">Owner Operations</Badge>
              <Badge variant="teal">Bookings &amp; Gate Sessions</Badge>
            </div>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              Owner Booking Operations
            </h1>
            <p className="text-sm text-slate-600">
              Verify entry QR passes, run customer check-ins and check-outs, and monitor active
              parking sessions.
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/owner/listings">
              <Building2 className="h-4 w-4" />
              My Parking Spaces
            </Link>
          </Button>
        </div>

        {/* Owner KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Total', value: summary.total, tone: 'text-brand-navy' },
            { label: 'Today', value: summary.today, tone: 'text-brand-teal' },
            { label: 'Upcoming', value: summary.upcoming, tone: 'text-brand-navy' },
            { label: 'Active Now', value: summary.active, tone: 'text-brand-amber' },
            { label: 'Completed', value: summary.completed, tone: 'text-slate-700' },
            { label: 'Cancelled', value: summary.cancelled, tone: 'text-slate-500' },
            {
              label: 'Payment Due',
              value: summary.pendingPaymentObligations,
              tone: 'text-amber-700',
            },
          ].map((stat) => (
            <Card key={stat.label} className="border-slate-200/90">
              <CardContent className="p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {stat.label}
                </p>
                <p className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${stat.tone}`}>
                  {stat.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* QR Scanner + Manual Reference Verification */}
        <QrScannerPanel onActionSuccess={() => void refetch()} />

        {/* View Switcher: Bookings vs Sessions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={viewMode === 'bookings' ? 'navy' : 'outline'}
              onClick={() => setViewMode('bookings')}
            >
              <CalendarClock className="h-4 w-4" />
              Reservations
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewMode === 'sessions' ? 'navy' : 'outline'}
              onClick={() => setViewMode('sessions')}
            >
              <Clock className="h-4 w-4" />
              Parking Sessions Log
            </Button>
          </div>
        </div>

        {viewMode === 'bookings' ? (
          <div className="space-y-4">
            {/* Filters */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  aria-label="Search booking reference or vehicle plate"
                  placeholder="Search reference (PQ-...) or plate number…"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(1)
                  }}
                  className="pl-9 h-10 text-xs"
                />
              </div>
              <div className="md:col-span-4">
                <select
                  aria-label="Filter by parking listing"
                  value={listingId}
                  onChange={(e) => {
                    setListingId(e.target.value)
                    setPage(1)
                  }}
                  className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-brand-navy"
                >
                  <option value="">All My Facilities</option>
                  {ownerListings.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <Input
                  aria-label="Filter by date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value)
                    setPage(1)
                  }}
                  className="h-10 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {OWNER_BUCKETS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setBucket(tab.key)
                    setPage(1)
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    bucket === tab.key
                      ? 'bg-brand-navy text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-600 hover:border-brand-teal'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-14 text-sm text-slate-500 gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
                Loading reservations…
              </div>
            ) : isError ? (
              <Card>
                <CardContent className="p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-red-600">
                    Unable to load owner reservations.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    Retry
                  </Button>
                </CardContent>
              </Card>
            ) : bookings.length === 0 ? (
              <Card className="border-dashed border-2 border-slate-200">
                <CardContent className="p-10 text-center space-y-2">
                  <p className="font-heading text-base font-bold text-brand-navy">
                    No matching bookings found
                  </p>
                  <p className="text-xs text-slate-500">
                    Bookings for your approved parking facilities will appear here automatically.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => (
                  <BookingCard
                    key={b.id}
                    booking={b}
                    detailHref={`/owner/bookings/${b.id}`}
                    audience="OWNER"
                  />
                ))}

                {pagination && pagination.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <span className="text-xs font-semibold text-slate-600">
                      Page {pagination.page} of {pagination.totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : isLoadingSessions ? (
          <div className="flex items-center justify-center py-14 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading parking sessions…
          </div>
        ) : (
          <div className="space-y-3">
            {(sessionsData?.sessions ?? []).length === 0 ? (
              <Card className="border-dashed border-2 border-slate-200">
                <CardContent className="p-10 text-center text-xs text-slate-500">
                  No parking sessions recorded yet.
                </CardContent>
              </Card>
            ) : (
              (sessionsData?.sessions ?? []).map((sess) => (
                <Card key={sess.id} className="border-slate-200">
                  <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-brand-navy">
                          {sess.bookingReference}
                        </span>
                        <Badge variant={sess.status === 'ACTIVE' ? 'default' : 'teal'}>
                          {sess.status}
                        </Badge>
                        <Badge variant="neutral">{sess.verificationMethod}</Badge>
                      </div>
                      <p className="font-semibold text-brand-navy">
                        {sess.listingTitle} · {sess.vehicleType} ({sess.vehiclePlateNumber})
                      </p>
                      <p className="text-slate-500">
                        In: {formatBookingDateTime(sess.checkedInAt)}
                        {sess.checkedOutAt ? ` · Out: ${formatBookingDateTime(sess.checkedOutAt)}` : ''}
                        {sess.actualDurationMinutes
                          ? ` · Duration: ${formatDurationMinutes(sess.actualDurationMinutes)}`
                          : ''}
                        {sess.overtimeMinutes > 0 ? ` · Overtime: ${sess.overtimeMinutes}m` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {sess.formattedFinal && (
                        <span className="font-heading text-base font-extrabold text-brand-navy tabular-nums">
                          {sess.formattedFinal}
                        </span>
                      )}
                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/owner/bookings/${sess.bookingId}`}>Inspect</Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  )
}
