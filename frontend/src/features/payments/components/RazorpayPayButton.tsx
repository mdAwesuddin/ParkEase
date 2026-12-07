import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { extractApiError } from '@/features/auth/authApi'
import {
  useCreateBookingRazorpayOrderMutation,
  useCreateObligationRazorpayOrderMutation,
  useGetPublicPaymentConfigQuery,
  useVerifyRazorpayCheckoutMutation,
} from '../paymentApi'
import { loadRazorpayCheckoutScript } from '../razorpayLoader'

type CheckoutPhase =
  | 'idle'
  | 'creating_order'
  | 'checkout_open'
  | 'verifying'
  | 'captured'
  | 'pending_verification'
  | 'failed'

export interface RazorpayPayButtonProps {
  mode: 'booking' | 'obligation'
  targetId: string
  bookingId: string
  amountFormatted: string
  label?: string
  onPaymentVerified?: () => void
}

/**
 * Reusable Razorpay Standard Checkout PaymentButton.
 * - Never trusts browser callbacks alone: always verifies HMAC + capture status on the backend.
 * - Prevents duplicate clicks during order creation, Checkout, and verification.
 * - Clearly distinguishes pending/verifying states from verified captured success.
 */
export function RazorpayPayButton({
  mode,
  targetId,
  bookingId,
  amountFormatted,
  label,
  onPaymentVerified,
}: RazorpayPayButtonProps) {
  const { data: config, isLoading: isConfigLoading } = useGetPublicPaymentConfigQuery()
  const [createBookingOrder] = useCreateBookingRazorpayOrderMutation()
  const [createObligationOrder] = useCreateObligationRazorpayOrderMutation()
  const [verifyCheckout] = useVerifyRazorpayCheckoutMutation()

  const [phase, setPhase] = useState<CheckoutPhase>('idle')
  const [message, setMessage] = useState<string | null>(null)

  const isBusy =
    phase === 'creating_order' || phase === 'checkout_open' || phase === 'verifying'

  const handlePay = async () => {
    if (isBusy) return
    setPhase('creating_order')
    setMessage(null)

    try {
      const orderResp =
        mode === 'booking'
          ? await createBookingOrder(targetId).unwrap()
          : await createObligationOrder(targetId).unwrap()

      const RazorpayCtor = await loadRazorpayCheckoutScript()

      setPhase('checkout_open')

      const rzp = new RazorpayCtor({
        key: orderResp.checkout.keyId,
        amount: orderResp.checkout.amountPaise,
        currency: orderResp.checkout.currency,
        name: orderResp.checkout.name,
        description: orderResp.checkout.description,
        order_id: orderResp.checkout.orderId,
        prefill: orderResp.checkout.prefill,
        theme: { color: '#0D9488' },
        modal: {
          ondismiss: () => {
            setPhase((curr) => (curr === 'checkout_open' ? 'idle' : curr))
            setMessage((curr) =>
              curr ??
              'Checkout window closed before completion. You can retry payment while the booking remains eligible.',
            )
          },
        },
        handler: (response) => {
          setPhase('verifying')
          setMessage('Verifying payment signature and capture status with Parqorbit backend…')
          void verifyCheckout({
            bookingId,
            paymentRecordId: orderResp.paymentRecordId,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          })
            .unwrap()
            .then((verified) => {
              if (verified.captured) {
                setPhase('captured')
                setMessage(
                  verified.exceptionRefundInitiated
                    ? 'Payment was captured after hold expiry with no available bay. Automatic full refund has been initiated.'
                    : 'Payment verified and captured! Your booking and receipt are updated.',
                )
                onPaymentVerified?.()
              } else {
                setPhase('pending_verification')
                setMessage(
                  'Payment authorized and awaiting capture confirmation from Razorpay. Your booking will update automatically once captured.',
                )
                onPaymentVerified?.()
              }
            })
            .catch((err) => {
              setPhase('failed')
              setMessage(extractApiError(err).message)
            })
        },
      })

      rzp.on('payment.failed', (failure) => {
        setPhase('failed')
        setMessage(
          failure?.error?.description ||
            'Payment failed at Razorpay Checkout. You can safely retry below.',
        )
      })

      rzp.open()
    } catch (err) {
      setPhase('failed')
      setMessage(
        err instanceof Error && !('data' in err)
          ? err.message
          : extractApiError(err).message,
      )
    }
  }

  if (!isConfigLoading && config && !config.paymentsEnabled) {
    return (
      <div
        className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1"
        data-testid="payments-disabled-notice"
      >
        <p className="font-bold flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Razorpay Payments Disabled in Current Environment
        </p>
        <p>
          Configure <code>PAYMENTS_ENABLED=true</code> with Razorpay Test/Live credentials in the
          backend environment to collect <strong>{amountFormatted}</strong> via Razorpay Standard
          Checkout.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2.5" data-testid="razorpay-pay-control">
      <Button
        type="button"
        variant="default"
        className="w-full"
        disabled={isBusy || isConfigLoading || phase === 'captured'}
        onClick={() => void handlePay()}
        data-testid="razorpay-pay-button"
      >
        {phase === 'creating_order' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Creating Secure Order…
          </>
        ) : phase === 'checkout_open' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Complete Payment in Razorpay…
          </>
        ) : phase === 'verifying' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Verifying Payment Capture…
          </>
        ) : phase === 'captured' ? (
          <>
            <CheckCircle2 className="h-4 w-4" />
            Payment Captured
          </>
        ) : phase === 'failed' ? (
          <>
            <RefreshCw className="h-4 w-4" />
            Retry Payment ({amountFormatted})
          </>
        ) : (
          <>
            <CreditCard className="h-4 w-4" />
            {label ?? `Pay ${amountFormatted} with Razorpay`}
          </>
        )}
      </Button>

      <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
        <ShieldCheck className="h-3.5 w-3.5 text-brand-teal shrink-0" />
        Secured by Razorpay Standard Checkout ({config?.mode?.toUpperCase() ?? 'TEST'} mode · INR)
      </p>

      {message && (
        <div
          role={phase === 'failed' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            phase === 'captured'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 font-semibold'
              : phase === 'pending_verification' || phase === 'verifying'
                ? 'border-sky-200 bg-sky-50 text-sky-900'
                : phase === 'failed'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {phase === 'captured' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : phase === 'pending_verification' || phase === 'verifying' ? (
            <Clock className="h-4 w-4 shrink-0 mt-0.5 text-sky-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span>{message}</span>
        </div>
      )}
    </div>
  )
}
