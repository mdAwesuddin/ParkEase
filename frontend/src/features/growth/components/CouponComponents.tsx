import { useState } from 'react'
import { CheckCircle2, Loader2, Tag, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatInrPaise, type CouponDto } from '../growthTypes'

interface CouponInputProps {
  value: string
  appliedCode: string | null
  appliedDiscountPaise?: number
  isValidating?: boolean
  errorMessage?: string | null
  disabled?: boolean
  onChange: (code: string) => void
  onApply: (code: string) => void
  onRemove: () => void
}

export function CouponInput({
  value,
  appliedCode,
  appliedDiscountPaise = 0,
  isValidating = false,
  errorMessage,
  disabled = false,
  onChange,
  onApply,
  onRemove,
}: CouponInputProps) {
  return (
    <div className="space-y-2">
      <label className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
        <Tag className="h-3.5 w-3.5 text-brand-teal" />
        Promotional Coupon Code
      </label>

      {appliedCode ? (
        <div
          data-testid="applied-coupon-banner"
          className="flex items-center justify-between gap-2 rounded-xl border border-brand-teal/40 bg-brand-teal-soft/50 px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
            <div className="min-w-0">
              <p className="font-bold text-brand-navy truncate">{appliedCode} applied</p>
              {appliedDiscountPaise > 0 && (
                <p className="text-[11px] text-brand-teal font-semibold">
                  You save {formatInrPaise(appliedDiscountPaise)} (verified by server)
                </p>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-slate-600 hover:text-red-600"
            onClick={onRemove}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          <Input
            data-testid="coupon-code-input"
            placeholder="Enter code (e.g. SAVE20)"
            value={value}
            disabled={disabled || isValidating}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="h-9 text-xs uppercase font-mono"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="coupon-apply-btn"
            disabled={disabled || isValidating || value.trim().length < 2}
            onClick={() => onApply(value.trim().toUpperCase())}
            className="h-9 px-3.5 shrink-0"
          >
            {isValidating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Apply'}
          </Button>
        </div>
      )}

      {errorMessage && (
        <p className="text-[11px] font-medium text-red-600" role="alert">
          {errorMessage}
        </p>
      )}
    </div>
  )
}

interface CouponDiscountCardProps {
  coupon: CouponDto
  onCopyCode?: (code: string) => void
  actionLabel?: string
  onAction?: (coupon: CouponDto) => void
}

export function CouponDiscountCard({
  coupon,
  onCopyCode,
  actionLabel,
  onAction,
}: CouponDiscountCardProps) {
  const [copied, setCopied] = useState(false)

  const headline =
    coupon.discountType === 'PERCENTAGE'
      ? `${(coupon.discountValue / 100).toFixed(0)}% OFF`
      : `${formatInrPaise(coupon.discountValue)} OFF`

  const handleCopy = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(coupon.code).catch(() => {})
    }
    setCopied(true)
    onCopyCode?.(coupon.code)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <Badge variant="teal" className="font-extrabold text-xs">
            {headline}
          </Badge>
          {coupon.firstBookingOnly && (
            <Badge variant="neutral" className="text-[10px]">
              First Booking
            </Badge>
          )}
        </div>
        <div>
          <h3 className="font-heading text-sm font-bold text-brand-navy">{coupon.name}</h3>
          {coupon.description && (
            <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{coupon.description}</p>
          )}
        </div>
        <div className="text-[11px] text-slate-500 space-y-0.5">
          {coupon.minBookingValuePaise > 0 && (
            <p>Min booking: {formatInrPaise(coupon.minBookingValuePaise)}</p>
          )}
          {coupon.maxDiscountPaise && (
            <p>Max discount: {formatInrPaise(coupon.maxDiscountPaise)}</p>
          )}
          <p>Valid until {new Date(coupon.expiresAt).toLocaleDateString('en-IN')}</p>
        </div>
      </div>

      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-brand-navy">
          {coupon.code}
        </span>
        {onAction && actionLabel ? (
          <Button size="sm" variant="navy" className="h-8 text-xs" onClick={() => onAction(coupon)}>
            {actionLabel}
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={handleCopy}>
            {copied ? 'Copied!' : 'Copy Code'}
          </Button>
        )}
      </div>
    </div>
  )
}
