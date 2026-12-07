import { Badge } from '@/components/ui/badge'
import type {
  OwnerSettlementStatus,
  OwnerTransferStatus,
  PaymentAttemptStatus,
  ReconciliationStatus,
  RefundStatus,
} from '../paymentTypes'

export function PaymentAttemptStatusBadge({ status }: { status: PaymentAttemptStatus | string }) {
  switch (status) {
    case 'CAPTURED':
    case 'PAID':
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
          Captured / Paid
        </Badge>
      )
    case 'AUTHORIZED':
      return (
        <Badge className="bg-sky-100 text-sky-800 border-sky-200 hover:bg-sky-100">
          Authorized (Pending Capture)
        </Badge>
      )
    case 'CREATED':
    case 'PENDING':
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100">
          Pending Payment
        </Badge>
      )
    case 'FAILED':
    case 'CANCELLED':
      return (
        <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">
          {status === 'CANCELLED' ? 'Cancelled' : 'Failed'}
        </Badge>
      )
    case 'REFUND_PENDING':
      return (
        <Badge className="bg-violet-100 text-violet-800 border-violet-200 hover:bg-violet-100">
          Refund Pending
        </Badge>
      )
    case 'PARTIALLY_REFUNDED':
      return (
        <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 hover:bg-indigo-100">
          Partially Refunded
        </Badge>
      )
    case 'REFUNDED':
      return (
        <Badge className="bg-slate-200 text-slate-800 border-slate-300 hover:bg-slate-200">
          Refunded
        </Badge>
      )
    case 'REQUIRES_REVIEW':
      return (
        <Badge className="bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-100">
          Requires Review
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

export function RefundStatusBadge({ status }: { status: RefundStatus | string }) {
  switch (status) {
    case 'PROCESSED':
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
          Refund Processed
        </Badge>
      )
    case 'PENDING':
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100">
          Refund Pending
        </Badge>
      )
    case 'FAILED':
      return (
        <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">
          Refund Failed
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

export function ReconciliationStatusBadge({ status }: { status: ReconciliationStatus | string }) {
  switch (status) {
    case 'MATCHED':
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
          Matched
        </Badge>
      )
    case 'RESOLVED':
      return (
        <Badge className="bg-teal-100 text-teal-800 border-teal-200 hover:bg-teal-100">
          Resolved
        </Badge>
      )
    case 'RETRY_PENDING':
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100">
          Retry Pending
        </Badge>
      )
    case 'EXCEPTION':
    case 'FAILED':
      return (
        <Badge className="bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-100">
          {status === 'EXCEPTION' ? 'Exception' : 'Failed'}
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}

export function SettlementStatusBadge({
  status,
}: {
  status: OwnerSettlementStatus | OwnerTransferStatus | string
}) {
  switch (status) {
    case 'SETTLED':
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100">
          Settled
        </Badge>
      )
    case 'PROCESSED':
      return (
        <Badge className="bg-sky-100 text-sky-800 border-sky-200 hover:bg-sky-100">
          Transfer Processed (Settlement Pending)
        </Badge>
      )
    case 'CREATED':
    case 'PENDING':
      return (
        <Badge className="bg-amber-100 text-amber-800 border-amber-200 hover:bg-amber-100">
          {status === 'CREATED' ? 'Transfer Created' : 'Settlement Pending'}
        </Badge>
      )
    case 'ON_HOLD':
    case 'PENDING_HOLD':
      return (
        <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 hover:bg-indigo-100">
          On Settlement Hold
        </Badge>
      )
    case 'NOT_CONFIGURED':
    case 'NOT_INITIATED':
      return (
        <Badge className="bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-100">
          {status === 'NOT_CONFIGURED' ? 'Route Not Configured' : 'Not Initiated'}
        </Badge>
      )
    case 'FAILED':
    case 'REVERSAL_FAILED':
      return (
        <Badge className="bg-red-100 text-red-800 border-red-200 hover:bg-red-100">
          {status === 'REVERSAL_FAILED' ? 'Reversal Failed' : 'Failed'}
        </Badge>
      )
    case 'REVERSED':
      return (
        <Badge className="bg-slate-200 text-slate-800 border-slate-300 hover:bg-slate-200">
          Reversed
        </Badge>
      )
    default:
      return <Badge variant="outline">{status}</Badge>
  }
}
