import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CreditCard, Loader2, Receipt, RotateCcw, Wallet } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import { PaymentReceiptCard } from '@/features/payments/components/PaymentReceiptCard'
import {
  PaymentAttemptStatusBadge,
  RefundStatusBadge,
} from '@/features/payments/components/PaymentStatusBadges'
import { RazorpayPayButton } from '@/features/payments/components/RazorpayPayButton'
import {
  useListCustomerObligationsQuery,
  useListCustomerPaymentsQuery,
  useListCustomerRefundsQuery,
} from '@/features/payments/paymentApi'
import type { PaymentAttemptStatus, PaymentRecordDto } from '@/features/payments/paymentTypes'

type TabKey = 'payments' | 'obligations' | 'refunds'

export function CustomerPaymentsPage() {
  const [activeTab, setActiveTab] = useState<TabKey>('payments')
  const [statusFilter, setStatusFilter] = useState<PaymentAttemptStatus | ''>('')
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentRecordDto | null>(null)

  const {
    data: paymentsData,
    isLoading: isPaymentsLoading,
    refetch: refetchPayments,
  } = useListCustomerPaymentsQuery(statusFilter ? { status: statusFilter } : undefined)
  const {
    data: obligationsData,
    isLoading: isObligationsLoading,
    refetch: refetchObligations,
  } = useListCustomerObligationsQuery()
  const { data: refundsData, isLoading: isRefundsLoading } = useListCustomerRefundsQuery()

  const payments = paymentsData?.payments ?? []
  const obligations = obligationsData?.obligations ?? []
  const refunds = refundsData?.refunds ?? []
  const payableCount = obligations.filter((o) => o.payable).length

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Payments, Obligations &amp; Receipts
            </h1>
            <p className="text-sm text-slate-600">
              Track Razorpay transactions, settle post-parking balances, download receipts, and
              monitor refund status.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to="/bookings">View My Bookings</Link>
          </Button>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <Button
            type="button"
            variant={activeTab === 'payments' ? 'navy' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('payments')}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Payment History ({payments.length})
          </Button>
          <Button
            type="button"
            variant={activeTab === 'obligations' ? 'navy' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('obligations')}
          >
            <Wallet className="h-3.5 w-3.5" />
            Payment Obligations {payableCount > 0 ? `(${payableCount} Due)` : `(${obligations.length})`}
          </Button>
          <Button
            type="button"
            variant={activeTab === 'refunds' ? 'navy' : 'outline'}
            size="sm"
            onClick={() => setActiveTab('refunds')}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Refunds ({refunds.length})
          </Button>
        </div>

        {/* Selected Receipt Drawer/Card */}
        {selectedReceipt && (
          <div className="space-y-2">
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSelectedReceipt(null)}
              >
                Close Receipt
              </Button>
            </div>
            <PaymentReceiptCard payment={selectedReceipt} />
          </div>
        )}

        {/* TAB 1: PAYMENT HISTORY */}
        {activeTab === 'payments' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['', 'All'],
                  ['CAPTURED', 'Captured'],
                  ['PENDING', 'Pending'],
                  ['AUTHORIZED', 'Authorized'],
                  ['FAILED', 'Failed'],
                  ['REFUND_PENDING', 'Refund Pending'],
                  ['REFUNDED', 'Refunded'],
                ] as const
              ).map(([val, label]) => (
                <Button
                  key={label}
                  type="button"
                  size="sm"
                  variant={statusFilter === val ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(val)}
                >
                  {label}
                </Button>
              ))}
            </div>

            {isPaymentsLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                Loading payment history…
              </div>
            ) : payments.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-slate-500">
                  No payment records match the selected filter yet.
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3" data-testid="customer-payments-list">
                {payments.map((p) => (
                  <Card key={p.id}>
                    <CardContent className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/bookings/${p.bookingId}`}
                            className="font-mono text-xs font-extrabold text-brand-teal hover:underline"
                          >
                            {p.bookingReference}
                          </Link>
                          <PaymentAttemptStatusBadge status={p.attemptStatus} />
                          <span className="text-xs text-slate-500">{p.purpose.replaceAll('_', ' ')}</span>
                        </div>
                        <p className="font-bold text-brand-navy text-sm">{p.listingTitle}</p>
                        <p className="text-xs text-slate-500">
                          {p.paymentMethodDetail ?? p.provider} · Ref:{' '}
                          <span className="font-mono">{p.razorpayPaymentId ?? p.razorpayOrderId ?? '—'}</span> ·{' '}
                          {formatBookingDateTime(p.capturedAt ?? p.createdAt)}
                        </p>
                        {p.failureReason && (
                          <p className="text-xs text-red-600">{p.failureReason}</p>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                        <div className="text-left sm:text-right">
                          <p className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                            {p.amountFormatted}
                          </p>
                          {p.refundedAmountPaise > 0 && (
                            <p className="text-[11px] text-indigo-700 font-semibold">
                              Refunded: {p.refundedAmountFormatted}
                            </p>
                          )}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedReceipt(p)}
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Receipt
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: PAYMENT OBLIGATIONS */}
        {activeTab === 'obligations' && (
          <div className="space-y-3" data-testid="customer-obligations-list">
            {isObligationsLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                Loading payment obligations…
              </div>
            ) : obligations.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-slate-500">
                  You have no payment obligations recorded.
                </CardContent>
              </Card>
            ) : (
              obligations.map((ob) => (
                <Card key={ob.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">
                          {ob.listingTitle}{' '}
                          <span className="font-mono text-xs text-brand-teal">
                            ({ob.bookingReference})
                          </span>
                        </CardTitle>
                        <CardDescription>
                          {ob.selectedPaymentMode} · Booking status: {ob.bookingStatus}
                        </CardDescription>
                      </div>
                      <PaymentAttemptStatusBadge status={ob.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-3 gap-3 rounded-xl bg-surface-soft border border-slate-200 p-3 text-xs">
                      <div>
                        <p className="text-slate-500">Total</p>
                        <p className="font-bold text-brand-navy mt-0.5">
                          {ob.finalFormatted ?? ob.estimatedFormatted}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Paid</p>
                        <p className="font-bold text-emerald-700 mt-0.5">{ob.paidFormatted}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Balance Due</p>
                        <p className="font-bold text-amber-700 mt-0.5">{ob.dueFormatted}</p>
                      </div>
                    </div>
                    {ob.notes && <p className="text-xs text-slate-600">{ob.notes}</p>}
                    {ob.payable && (
                      <RazorpayPayButton
                        mode="obligation"
                        targetId={ob.id}
                        bookingId={ob.bookingId}
                        amountFormatted={ob.dueFormatted}
                        label={`Pay Balance ${ob.dueFormatted} Now`}
                        onPaymentVerified={() => {
                          void refetchObligations()
                          void refetchPayments()
                        }}
                      />
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}

        {/* TAB 3: REFUNDS */}
        {activeTab === 'refunds' && (
          <div className="space-y-3" data-testid="customer-refunds-list">
            {isRefundsLoading ? (
              <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
                Loading refunds…
              </div>
            ) : refunds.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center text-sm text-slate-500">
                  No refunds have been requested on your account.
                </CardContent>
              </Card>
            ) : (
              refunds.map((rf) => (
                <Card key={rf.id}>
                  <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-brand-navy">
                          {rf.internalRefundReference}
                        </span>
                        <RefundStatusBadge status={rf.status} />
                        {rf.bookingReference && (
                          <span className="font-mono text-slate-500">{rf.bookingReference}</span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-brand-navy">{rf.listingTitle}</p>
                      <p className="text-slate-600">{rf.reason}</p>
                      <p className="text-[11px] text-slate-400">
                        Razorpay Refund ID: {rf.razorpayRefundId ?? 'Pending'} ·{' '}
                        {rf.processedAt
                          ? `Processed ${formatBookingDateTime(rf.processedAt)}`
                          : `Requested ${formatBookingDateTime(rf.createdAt)}`}
                      </p>
                    </div>
                    <div className="font-heading text-lg font-extrabold text-brand-navy tabular-nums">
                      {rf.amountFormatted}
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        )}
      </main>
      <Footer />
    </div>
  )
}
