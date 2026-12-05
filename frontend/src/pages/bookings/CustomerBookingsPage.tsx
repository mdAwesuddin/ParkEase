import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Loader2, Search } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useGetCustomerBookingsQuery } from '@/features/bookings/bookingApi'
import { BookingCard } from '@/features/bookings/components/BookingCard'

const BUCKET_TABS = [
  { key: 'all', label: 'All Bookings' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'active', label: 'Active Parking' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'expired', label: 'Expired' },
] as const

export function CustomerBookingsPage() {
  const [bucket, setBucket] = useState<(typeof BUCKET_TABS)[number]['key']>('all')
  const [page, setPage] = useState(1)

  const { data, isLoading, isError, refetch } = useGetCustomerBookingsQuery({
    bucket,
    page,
    limit: 20,
  })

  const bookings = data?.bookings ?? []
  const summary = data?.summary ?? {
    total: 0,
    byStatus: {
      PENDING_PAYMENT: 0,
      CONFIRMED: 0,
      ACTIVE: 0,
      COMPLETED: 0,
      CANCELLED: 0,
      EXPIRED: 0,
      NO_SHOW: 0,
    },
  }
  const pagination = data?.pagination

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-12 max-w-5xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <Badge variant="teal">Driver Reservations</Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              My Parking Bookings
            </h1>
            <p className="text-sm text-slate-600">
              View upcoming reservations, open entry QR passes, reschedule or cancel, and review
              parking receipts.
            </p>
          </div>
          <Button asChild>
            <Link to="/search">
              <Search className="h-4 w-4" />
              Find Parking
            </Link>
          </Button>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Total', value: summary.total, tone: 'text-brand-navy' },
            {
              label: 'Upcoming',
              value: summary.byStatus.CONFIRMED + summary.byStatus.PENDING_PAYMENT,
              tone: 'text-brand-teal',
            },
            { label: 'Active Now', value: summary.byStatus.ACTIVE, tone: 'text-brand-amber' },
            { label: 'Completed', value: summary.byStatus.COMPLETED, tone: 'text-slate-700' },
            {
              label: 'Cancelled / Exp',
              value: summary.byStatus.CANCELLED + summary.byStatus.EXPIRED,
              tone: 'text-slate-500',
            },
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

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {BUCKET_TABS.map((tab) => {
            const active = bucket === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setBucket(tab.key)
                  setPage(1)
                }}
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

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading your reservations…
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-red-600">
                Could not load your parking bookings.
              </p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : bookings.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200">
            <CardContent className="p-10 text-center space-y-3">
              <CalendarClock className="h-9 w-9 mx-auto text-slate-400" />
              <h2 className="font-heading text-lg font-bold text-brand-navy">
                No bookings in this view
              </h2>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Explore verified Parqorbit facilities to check real-time capacity and reserve a bay.
              </p>
              <Button asChild size="sm">
                <Link to="/search">Explore Parking Spaces</Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {bookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                detailHref={`/bookings/${b.id}`}
                audience="CUSTOMER"
              />
            ))}

            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-3">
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
      </main>
      <Footer />
    </div>
  )
}
