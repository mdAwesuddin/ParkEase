import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, CalendarClock, Loader2, LogOut, Search, ShieldCheck } from 'lucide-react'
import { useAppDispatch } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useLogoutMutation } from '@/features/auth/authApi'
import { clearAuth } from '@/features/auth/authSlice'
import { useGetAdminBookingsQuery } from '@/features/bookings/bookingApi'
import type { BookingStatus, PaymentStatus } from '@/features/bookings/bookingTypes'
import { BookingCard } from '@/features/bookings/components/BookingCard'

export function AdminBookingsPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const [status, setStatus] = useState<BookingStatus | ''>('')
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('')
  const [search, setSearch] = useState('')
  const [date, setDate] = useState('')
  const [page, setPage] = useState(1)
  const [logoutMutation, { isLoading: isLoggingOut }] = useLogoutMutation()

  const { data, isLoading, isError, refetch } = useGetAdminBookingsQuery({
    status: status || undefined,
    paymentStatus: paymentStatus || undefined,
    search: search.trim() || undefined,
    date: date || undefined,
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
            <Badge variant="default">ADMIN BOOKINGS</Badge>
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
            Platform Booking Oversight
          </h1>
          <p className="text-sm text-slate-600">
            Audit reservations, active parking sessions, payment obligations, and immutable status
            history across Parqorbit.
          </p>
        </div>

        {/* Status KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Total', value: summary.total, tone: 'text-brand-navy' },
            { label: 'Pending Pay', value: summary.byStatus.PENDING_PAYMENT, tone: 'text-amber-700' },
            { label: 'Confirmed', value: summary.byStatus.CONFIRMED, tone: 'text-brand-teal' },
            { label: 'Active', value: summary.byStatus.ACTIVE, tone: 'text-brand-navy' },
            { label: 'Completed', value: summary.byStatus.COMPLETED, tone: 'text-slate-700' },
            { label: 'Cancelled', value: summary.byStatus.CANCELLED, tone: 'text-slate-500' },
            { label: 'Expired', value: summary.byStatus.EXPIRED, tone: 'text-slate-500' },
          ].map((stat) => (
            <Card key={stat.label} className="border-slate-200">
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

        {/* Search & Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Search booking ref, customer, owner, or listing"
              placeholder="Ref, plate, customer email, owner email, listing…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              className="pl-9 h-10 text-xs"
            />
          </div>
          <div className="md:col-span-3">
            <select
              aria-label="Filter by booking status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as BookingStatus | '')
                setPage(1)
              }}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-brand-navy"
            >
              <option value="">All Booking Statuses</option>
              <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
              <option value="CONFIRMED">CONFIRMED</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELLED">CANCELLED</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="NO_SHOW">NO_SHOW</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by payment status"
              value={paymentStatus}
              onChange={(e) => {
                setPaymentStatus(e.target.value as PaymentStatus | '')
                setPage(1)
              }}
              className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-brand-navy"
            >
              <option value="">All Payment Statuses</option>
              <option value="PENDING">PENDING</option>
              <option value="PAYMENT_DUE">PAYMENT_DUE</option>
              <option value="PAID">PAID</option>
              <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
              <option value="FAILED">FAILED</option>
              <option value="NOT_REQUIRED">NOT_REQUIRED</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <Input
              aria-label="Filter by booking date"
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

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading platform bookings…
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-red-600">Could not load platform bookings.</p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </CardContent>
          </Card>
        ) : bookings.length === 0 ? (
          <Card className="border-dashed border-2 border-slate-200">
            <CardContent className="p-10 text-center space-y-2">
              <CalendarClock className="h-8 w-8 mx-auto text-slate-400" />
              <p className="font-heading text-base font-bold text-brand-navy">
                No bookings match your filters
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {bookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                detailHref={`/admin/bookings/${b.id}`}
                audience="ADMIN"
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
      </main>
    </div>
  )
}
