import {
  PAYMENT_POLICY_LABELS,
  formatDurationMinutes,
  formatPaise,
  type PaymentMethodChoice,
  type PaymentPolicy,
} from '../bookingTypes'

interface PricingBreakdownCardProps {
  currency: string
  durationMinutes: number
  baseAmountPaise: number
  additionalChargesPaise: number
  additionalChargesNote?: string | null
  discountPaise?: number
  discountBreakdown?: Array<{
    source: 'COUPON' | 'OWNER_PROMOTION' | 'LOYALTY_POINTS'
    label: string
    discountPaise: number
    code?: string
    points?: number
  }>
  overtimeMinutes?: number
  overtimeAmountPaise?: number
  totalAmountPaise: number
  finalAmountPaise?: number | null
  paymentPolicy: PaymentPolicy
  selectedPaymentMode: PaymentMethodChoice
  amountPayableNowPaise: number
  amountPayableLaterPaise: number
}

export function PricingBreakdownCard(props: PricingBreakdownCardProps) {
  const { currency } = props
  const effectiveFinal = props.finalAmountPaise ?? props.totalAmountPaise

  return (
    <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-2.5 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-slate-600">Duration</span>
        <span className="font-semibold text-brand-navy tabular-nums">
          {formatDurationMinutes(props.durationMinutes)}
        </span>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-slate-600">Base Parking Charge</span>
        <span className="font-semibold text-brand-navy tabular-nums">
          {formatPaise(props.baseAmountPaise, currency)}
        </span>
      </div>
      {props.additionalChargesPaise > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-slate-600">
            Additional Charges{props.additionalChargesNote ? ` (${props.additionalChargesNote})` : ''}
          </span>
          <span className="font-semibold text-brand-navy tabular-nums">
            {formatPaise(props.additionalChargesPaise, currency)}
          </span>
        </div>
      )}
      {(props.discountPaise ?? 0) > 0 && (
        <div className="space-y-1">
          {props.discountBreakdown && props.discountBreakdown.length > 0 ? (
            props.discountBreakdown.map((item, idx) => (
              <div
                key={`${item.source}-${idx}`}
                className="flex items-center justify-between text-brand-teal"
              >
                <span>{item.label}</span>
                <span className="font-semibold tabular-nums">
                  -{formatPaise(item.discountPaise, currency)}
                </span>
              </div>
            ))
          ) : (
            <div className="flex items-center justify-between text-brand-teal">
              <span>Discount</span>
              <span className="font-semibold tabular-nums">
                -{formatPaise(props.discountPaise ?? 0, currency)}
              </span>
            </div>
          )}
        </div>
      )}
      {(props.overtimeMinutes ?? 0) > 0 && (
        <div className="flex items-center justify-between text-amber-700">
          <span>Overtime ({props.overtimeMinutes} mins)</span>
          <span className="font-semibold tabular-nums">
            +{formatPaise(props.overtimeAmountPaise ?? 0, currency)}
          </span>
        </div>
      )}

      <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm">
        <span className="font-bold text-brand-navy">
          {props.finalAmountPaise !== null && props.finalAmountPaise !== undefined
            ? 'Final Amount'
            : 'Estimated Total'}
        </span>
        <span className="font-heading text-base font-extrabold text-brand-navy tabular-nums">
          {formatPaise(effectiveFinal, currency)}
        </span>
      </div>

      <div className="pt-2 border-t border-slate-200/80 space-y-1 text-[11px] text-slate-600">
        <div className="flex items-center justify-between">
          <span>Payment Policy</span>
          <span className="font-semibold text-brand-navy">
            {PAYMENT_POLICY_LABELS[props.paymentPolicy]}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Selected Mode</span>
          <span className="font-semibold text-brand-navy">{props.selectedPaymentMode}</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Payable Now</span>
          <span className="font-semibold text-brand-navy tabular-nums">
            {formatPaise(props.amountPayableNowPaise, currency)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Payable Later / Due</span>
          <span className="font-semibold text-brand-navy tabular-nums">
            {formatPaise(props.amountPayableLaterPaise, currency)}
          </span>
        </div>
      </div>
    </div>
  )
}
