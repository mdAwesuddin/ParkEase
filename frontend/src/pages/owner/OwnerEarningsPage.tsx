import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Landmark, Loader2, RefreshCw } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { EarningsSummaryGrid } from '@/features/payments/components/EarningsAndSettlements'
import { SettlementStatusBadge } from '@/features/payments/components/PaymentStatusBadges'
import {
  useGetOwnerEarningsQuery,
  useOnboardOwnerLinkedAccountMutation,
  useSyncOwnerLinkedAccountMutation,
} from '@/features/payments/paymentApi'

export function OwnerEarningsPage() {
  const { data, isLoading, isError, refetch } = useGetOwnerEarningsQuery()
  const [onboardAccount, { isLoading: isOnboarding }] = useOnboardOwnerLinkedAccountMutation()
  const [syncAccount, { isLoading: isSyncing }] = useSyncOwnerLinkedAccountMutation()

  const [legalBusinessName, setLegalBusinessName] = useState('')
  const [businessType, setBusinessType] = useState('individual')
  const [tncAccepted, setTncAccepted] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleOnboard = async (e: FormEvent) => {
    e.preventDefault()
    if (!legalBusinessName.trim() || !tncAccepted) return
    setFeedback(null)
    setErrorMessage(null)
    try {
      await onboardAccount({
        legalBusinessName: legalBusinessName.trim(),
        businessType,
        tncAccepted: true,
      }).unwrap()
      setFeedback('Razorpay Route linked account onboarding submitted.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleSync = async () => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await syncAccount().unwrap()
      setFeedback('Linked account verification status synchronized from Razorpay Route.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <Badge variant="teal">Owner Financial Ledger</Badge>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Owner Earnings &amp; Commission Breakdown
            </h1>
            <p className="text-sm text-slate-600">
              Auditable server-calculated ledger for captured Razorpay payments, platform
              commission, refund deductions, and settlement status.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/owner/bookings">Gate &amp; Bookings</Link>
            </Button>
            <Button variant="navy" asChild>
              <Link to="/owner/settlements">View Settlements</Link>
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading owner earnings ledger…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load owner earnings ledger right now.
            </CardContent>
          </Card>
        ) : (
          <>
            <EarningsSummaryGrid summary={data.summary} />

            {/* Commission & Razorpay Route Activation Transparency Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-brand-teal" />
                  Commission &amp; Razorpay Route Settlement Status
                </CardTitle>
                <CardDescription>
                  Platform commission rule: <strong>{data.commissionSummary}</strong>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div
                  className={`rounded-xl border p-3.5 ${
                    data.routeEnabled
                      ? 'border-brand-teal/25 bg-brand-teal-soft text-brand-navy'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <p className="font-bold">
                    {data.routeEnabled
                      ? 'Razorpay Route Activated'
                      : 'Razorpay Route Not Activated (Manual / Pending Settlement Tracking)'}
                  </p>
                  <p className="mt-1">{data.routeStatusMessage}</p>
                </div>

                {feedback && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900 font-semibold">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {feedback}
                  </div>
                )}
                {errorMessage && (
                  <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {errorMessage}
                  </div>
                )}

                {data.linkedAccount ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-surface-soft p-3.5">
                    <div className="space-y-0.5">
                      <p className="font-bold text-brand-navy">
                        Linked Account: <span className="font-mono">{data.linkedAccount.razorpayAccountId}</span>
                      </p>
                      <p className="text-slate-600">
                        Status: <strong>{data.linkedAccount.status}</strong> ·{' '}
                        {data.linkedAccount.legalBusinessName}
                      </p>
                    </div>
                    {data.routeEnabled && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isSyncing}
                        onClick={() => void handleSync()}
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                        Sync Status
                      </Button>
                    )}
                  </div>
                ) : data.routeEnabled ? (
                  <form onSubmit={(e) => void handleOnboard(e)} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div className="space-y-1">
                      <Label htmlFor="route-biz-name">Legal Business / Owner Name</Label>
                      <Input
                        id="route-biz-name"
                        value={legalBusinessName}
                        onChange={(e) => setLegalBusinessName(e.target.value)}
                        placeholder="e.g. Indiranagar Parking LLP"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="route-biz-type">Business Type</Label>
                      <select
                        id="route-biz-type"
                        value={businessType}
                        onChange={(e) => setBusinessType(e.target.value)}
                        className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                      >
                        <option value="individual">Individual</option>
                        <option value="proprietorship">Proprietorship</option>
                        <option value="partnership">Partnership</option>
                        <option value="llp">LLP</option>
                        <option value="private_limited">Private Limited</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-xs text-slate-600">
                        <input
                          type="checkbox"
                          checked={tncAccepted}
                          onChange={(e) => setTncAccepted(e.target.checked)}
                        />
                        Accept Razorpay Route onboarding terms
                      </label>
                      <Button type="submit" variant="default" disabled={isOnboarding || !tncAccepted}>
                        {isOnboarding ? 'Submitting…' : 'Onboard Linked Account'}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </CardContent>
            </Card>

            {/* Earnings Ledger Table */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Auditable Earnings Ledger ({data.entries.length})</CardTitle>
                <CardDescription>
                  Read-only server-calculated financial ledger entries per captured payment.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {data.entries.length === 0 ? (
                  <p className="p-8 text-center text-sm text-slate-500">
                    No captured customer payments recorded in your earnings ledger yet.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-slate-200 bg-surface-soft text-[11px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Booking</th>
                        <th className="px-4 py-3">Gross</th>
                        <th className="px-4 py-3">Commission</th>
                        <th className="px-4 py-3">Refund Ded.</th>
                        <th className="px-4 py-3">Net Earnings</th>
                        <th className="px-4 py-3">Transfer</th>
                        <th className="px-4 py-3">Settlement</th>
                        <th className="px-4 py-3">Recorded</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.entries.map((entry) => (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <Link
                              to={`/owner/bookings/${entry.bookingId}`}
                              className="font-mono font-bold text-brand-teal hover:underline"
                            >
                              {entry.bookingReference}
                            </Link>
                            <p className="text-[11px] text-slate-500">{entry.listingTitle}</p>
                          </td>
                          <td className="px-4 py-3 font-semibold text-brand-navy">
                            {entry.grossFormatted}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {entry.commissionFormatted}
                            {entry.commissionLabel && (
                              <p className="text-[10px] text-slate-400">{entry.commissionLabel}</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-rose-700">
                            {entry.refundDeductionPaise > 0
                              ? `-₹${(entry.refundDeductionPaise / 100).toFixed(2)}`
                              : '₹0.00'}
                          </td>
                          <td className="px-4 py-3 font-extrabold text-brand-teal">
                            {entry.netEarningsFormatted}
                          </td>
                          <td className="px-4 py-3">
                            <SettlementStatusBadge status={entry.transferStatus} />
                          </td>
                          <td className="px-4 py-3">
                            <SettlementStatusBadge status={entry.settlementStatus} />
                          </td>
                          <td className="px-4 py-3 text-slate-500">
                            {formatBookingDateTime(entry.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
      <Footer />
    </div>
  )
}
