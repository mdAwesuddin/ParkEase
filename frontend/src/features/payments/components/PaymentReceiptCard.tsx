import { Receipt, RotateCcw } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatBookingDateTime } from '@/features/bookings/bookingTypes'
import type { PaymentRecordDto, PaymentRefundItemDto } from '../paymentTypes'
import { PaymentAttemptStatusBadge, RefundStatusBadge } from './PaymentStatusBadges'

export function PaymentReceiptCard({ payment }: { payment: PaymentRecordDto }) {
  return (
    <Card data-testid="payment-receipt-card">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4 text-brand-teal" />
              Parqorbit Payment Receipt
            </CardTitle>
            <CardDescription>
              Receipt Ref: <span className="font-mono">{payment.receiptReference ?? payment.id.slice(0, 8)}</span>
            </CardDescription>
          </div>
          <PaymentAttemptStatusBadge status={payment.attemptStatus} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-surface-soft border border-slate-200 p-4">
          <div>
            <p className="text-slate-500">Booking Reference</p>
            <p className="font-mono font-bold text-brand-navy mt-0.5">{payment.bookingReference}</p>
          </div>
          <div>
            <p className="text-slate-500">Facility</p>
            <p className="font-bold text-brand-navy mt-0.5">{payment.listingTitle}</p>
          </div>
          <div>
            <p className="text-slate-500">Amount</p>
            <p className="font-heading text-base font-extrabold text-brand-navy mt-0.5">
              {payment.amountFormatted} <span className="text-xs font-medium text-slate-500">({payment.currency})</span>
            </p>
          </div>
          <div>
            <p className="text-slate-500">Payment Method</p>
            <p className="font-bold text-brand-navy mt-0.5">
              {payment.paymentMethodDetail ?? payment.paymentMethod ?? 'Razorpay Checkout'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Razorpay Payment ID</p>
            <p className="font-mono text-brand-navy mt-0.5">{payment.razorpayPaymentId ?? 'Pending'}</p>
          </div>
          <div>
            <p className="text-slate-500">Razorpay Order ID</p>
            <p className="font-mono text-brand-navy mt-0.5">{payment.razorpayOrderId ?? '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Captured At</p>
            <p className="font-semibold text-brand-navy mt-0.5">
              {payment.capturedAt ? formatBookingDateTime(payment.capturedAt) : 'Not captured'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Refunded Total</p>
            <p className="font-semibold text-brand-navy mt-0.5">{payment.refundedAmountFormatted}</p>
          </div>
        </div>

        {payment.failureReason && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-red-700">
            <strong>Failure / Review Note:</strong> {payment.failureReason}
          </div>
        )}

        {payment.refunds.length > 0 && <RefundDetailsList refunds={payment.refunds} />}
      </CardContent>
    </Card>
  )
}

export function RefundDetailsList({ refunds }: { refunds: PaymentRefundItemDto[] }) {
  return (
    <div className="space-y-2.5" data-testid="refund-details-list">
      <p className="font-bold text-brand-navy flex items-center gap-1.5 text-xs">
        <RotateCcw className="h-3.5 w-3.5 text-brand-teal" />
        Refund History ({refunds.length})
      </p>
      <div className="space-y-2">
        {refunds.map((rf) => (
          <div
            key={rf.id}
            className="rounded-xl border border-slate-200 bg-white p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-brand-navy">
                  {rf.internalRefundReference}
                </span>
                <RefundStatusBadge status={rf.status} />
                <span className="font-bold text-brand-navy">{rf.amountFormatted}</span>
              </div>
              <p className="text-slate-600">{rf.reason}</p>
              <p className="text-[11px] text-slate-400">
                Razorpay Refund ID: {rf.razorpayRefundId ?? 'Pending'} ·{' '}
                {rf.processedAt
                  ? `Processed ${formatBookingDateTime(rf.processedAt)}`
                  : `Requested ${formatBookingDateTime(rf.createdAt)}`}
              </p>
              {rf.failureReason && (
                <p className="text-[11px] text-red-600 font-medium">{rf.failureReason}</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
