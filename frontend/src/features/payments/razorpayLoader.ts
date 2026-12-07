export interface RazorpayCheckoutSuccessPayload {
  razorpay_payment_id: string
  razorpay_order_id: string
  razorpay_signature: string
}

export interface RazorpayCheckoutFailurePayload {
  error?: {
    code?: string
    description?: string
    reason?: string
  }
}

export interface RazorpayCheckoutOptions {
  key: string
  amount: number
  currency: string
  name: string
  description: string
  order_id: string
  prefill?: {
    name?: string
    email?: string
  }
  theme?: {
    color?: string
  }
  handler: (response: RazorpayCheckoutSuccessPayload) => void
  modal?: {
    ondismiss?: () => void
  }
}

export interface RazorpayInstance {
  open: () => void
  on: (event: 'payment.failed', cb: (response: RazorpayCheckoutFailurePayload) => void) => void
}

export type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayInstance

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor
  }
}

const RAZORPAY_SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js'
let loadingPromise: Promise<RazorpayConstructor> | null = null

/**
 * Lazily loads the official Razorpay Standard Checkout script once and returns window.Razorpay.
 * Never embeds any Key Secret; only the public Key ID returned by the backend is passed to Checkout.
 */
export function loadRazorpayCheckoutScript(): Promise<RazorpayConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout is only available in a browser environment.'))
  }
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay)
  }
  if (loadingPromise) {
    return loadingPromise
  }

  loadingPromise = new Promise<RazorpayConstructor>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.Razorpay) resolve(window.Razorpay)
        else reject(new Error('Razorpay Checkout SDK loaded without exposing window.Razorpay.'))
      })
      existing.addEventListener('error', () => {
        loadingPromise = null
        reject(new Error('Failed to load Razorpay Standard Checkout script.'))
      })
      return
    }

    const script = document.createElement('script')
    script.src = RAZORPAY_SCRIPT_SRC
    script.async = true
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay)
      } else {
        loadingPromise = null
        reject(new Error('Razorpay Checkout SDK did not initialize properly.'))
      }
    }
    script.onerror = () => {
      loadingPromise = null
      reject(new Error('Unable to load Razorpay Standard Checkout script. Check your network connection.'))
    }
    document.body.appendChild(script)
  })

  return loadingPromise
}
