import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useAppDispatch, useAppSelector } from '@/app/hooks'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  extractApiError,
  useRequestAdminOtpMutation,
  useRequestPublicOtpMutation,
  useVerifyAdminOtpMutation,
  useVerifyPublicOtpMutation,
} from '@/features/auth/authApi'
import { setCredentials } from '@/features/auth/authSlice'
import type { Role } from '@/features/auth/authTypes'
import { OtpCodeInput } from '@/features/auth/OtpCodeInput'

interface AuthShellProps {
  intendedRole: Role
  portalTag: string
  heading: string
  subheading: string
  emailPlaceholder: string
  submitLabel: string
  sideTitle: string
  sideDescription: string
  sideBullets: string[]
  sideImage: string
  infoNote: string
  redirectPath: string
  footerExtra?: ReactNode
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function AuthShell({
  intendedRole,
  portalTag,
  heading,
  subheading,
  emailPlaceholder,
  submitLabel,
  sideTitle,
  sideDescription,
  sideBullets,
  sideImage,
  infoNote,
  redirectPath,
  footerExtra,
}: AuthShellProps) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const dispatch = useAppDispatch()
  const existingUser = useAppSelector((state) => state.auth.user)

  const [step, setStep] = useState<'email' | 'otp'>('email')
  const [email, setEmail] = useState(
    () => (intendedRole !== 'ADMIN' && existingUser?.email ? existingUser.email : ''),
  )
  const [referralCode, setReferralCode] = useState(
    () => (intendedRole === 'CUSTOMER' ? (searchParams.get('ref') ?? '').trim().toUpperCase() : ''),
  )
  const [otp, setOtp] = useState('')
  const [cooldownSeconds, setCooldownSeconds] = useState(0)
  const [infoBanner, setInfoBanner] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null)

  const [requestPublicOtp, { isLoading: isRequestingPublic }] = useRequestPublicOtpMutation()
  const [verifyPublicOtp, { isLoading: isVerifyingPublic }] = useVerifyPublicOtpMutation()
  const [requestAdminOtp, { isLoading: isRequestingAdmin }] = useRequestAdminOtpMutation()
  const [verifyAdminOtp, { isLoading: isVerifyingAdmin }] = useVerifyAdminOtpMutation()

  const isRequesting = isRequestingPublic || isRequestingAdmin
  const isVerifying = isVerifyingPublic || isVerifyingAdmin
  const isLocked = errorCode === 'OTP_MAX_ATTEMPTS'

  useEffect(() => {
    if (cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [cooldownSeconds])

  const sendOtp = async () => {
    const trimmed = email.trim()
    if (!EMAIL_PATTERN.test(trimmed)) {
      setErrorCode('VALIDATION_ERROR')
      setErrorMessage('Please enter a valid email address.')
      return
    }

    setErrorCode(null)
    setErrorMessage(null)
    setRemainingAttempts(null)

    try {
      const data =
        intendedRole === 'ADMIN'
          ? await requestAdminOtp({ email: trimmed }).unwrap()
          : await requestPublicOtp({
              email: trimmed,
              intendedRole,
            }).unwrap()

      setInfoBanner(data.message)
      setCooldownSeconds(data.resendCooldownSeconds)
      setOtp('')
      setStep('otp')
    } catch (err) {
      const parsed = extractApiError(err)
      setErrorCode(parsed.code)
      setErrorMessage(parsed.message)
      if (parsed.code === 'OTP_COOLDOWN' && parsed.retryAfterSeconds) {
        setCooldownSeconds(parsed.retryAfterSeconds)
        setStep('otp')
      }
    }
  }

  const handleRequestSubmit = (e: FormEvent) => {
    e.preventDefault()
    void sendOtp()
  }

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isLocked) return

    const cleanOtp = otp.trim()
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrorCode('VALIDATION_ERROR')
      setErrorMessage('Please enter all 6 digits of your verification code.')
      return
    }

    setErrorCode(null)
    setErrorMessage(null)

    try {
      const data =
        intendedRole === 'ADMIN'
          ? await verifyAdminOtp({ email: email.trim(), otp: cleanOtp }).unwrap()
          : await verifyPublicOtp({
              email: email.trim(),
              otp: cleanOtp,
              intendedRole,
              ...(intendedRole === 'CUSTOMER' && referralCode.trim().length >= 3
                ? { referralCode: referralCode.trim().toUpperCase() }
                : {}),
            }).unwrap()

      dispatch(
        setCredentials({
          accessToken: data.accessToken,
          user: data.user,
          activeRole: data.activeRole,
        }),
      )

      navigate(redirectPath, { replace: true })
    } catch (err) {
      const parsed = extractApiError(err)
      setErrorCode(parsed.code)
      setErrorMessage(parsed.message)
      setRemainingAttempts(parsed.remainingAttempts ?? null)
      if (parsed.code === 'INVALID_OTP') {
        setOtp('')
      }
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Showcase Panel */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-between overflow-hidden bg-brand-navy p-12 text-white">
        <img
          src={sideImage}
          alt={sideTitle}
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-navy via-brand-navy/75 to-brand-navy/50" />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" aria-label="Back to Parqorbit landing page">
            <BrandLogo variant="light" />
          </Link>
          <Badge variant="dark">{portalTag}</Badge>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h2 className="font-heading text-3xl xl:text-4xl font-extrabold leading-tight text-white">
            {sideTitle}
          </h2>
          <p className="text-base text-slate-300 leading-relaxed">{sideDescription}</p>
          <ul className="space-y-3 pt-2">
            {sideBullets.map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm text-slate-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Parqorbit Marketplace &middot; Passwordless Email OTP Authentication
        </p>
      </div>

      {/* Right Email OTP Form Panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white">
        <div className="flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-brand-navy transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Marketplace
          </Link>
          <div className="lg:hidden">
            <BrandLogo />
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-10 space-y-6">
          <div className="space-y-2.5">
            <Badge variant="teal">{portalTag}</Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
              {step === 'email' ? heading : 'Enter your 6-digit code'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {step === 'email'
                ? subheading
                : `We sent a single-use verification code to ${email.trim()}. Enter it below within 10 minutes.`}
            </p>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-surface-soft p-4 text-xs text-slate-600 leading-relaxed">
            <Info className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
            <span>{infoNote}</span>
          </div>

          {step === 'email' ? (
            <form onSubmit={handleRequestSubmit} className="space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="auth-email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder={emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-10 h-12"
                    required
                  />
                </div>
              </div>

              {intendedRole === 'CUSTOMER' && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-referral-code" className="text-xs text-slate-600">
                    Referral Code (Optional — for new driver accounts)
                  </Label>
                  <Input
                    id="auth-referral-code"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="e.g. PQ1A2B3C4D"
                    className="font-mono uppercase text-xs h-10"
                  />
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={isRequesting}>
                {isRequesting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Sending verification code…
                  </>
                ) : (
                  submitLabel
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifySubmit} className="space-y-5" noValidate>
              {infoBanner && !errorMessage && (
                <div className="flex items-start gap-2.5 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3.5 py-3 text-xs font-medium text-brand-navy">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
                  <span>{infoBanner}</span>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label>6-Digit Verification Code</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email')
                      setOtp('')
                      setErrorMessage(null)
                      setErrorCode(null)
                      setRemainingAttempts(null)
                    }}
                    className="text-xs font-semibold text-brand-teal hover:underline"
                  >
                    Change email
                  </button>
                </div>

                <OtpCodeInput
                  value={otp}
                  onChange={setOtp}
                  disabled={isVerifying || isLocked}
                  hasError={Boolean(errorMessage)}
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p>{errorMessage}</p>
                    {remainingAttempts !== null && remainingAttempts > 0 && (
                      <p className="text-red-600/90">
                        {remainingAttempts}{' '}
                        {remainingAttempts === 1 ? 'attempt' : 'attempts'} remaining before this
                        code locks.
                      </p>
                    )}
                    {isLocked && (
                      <p className="text-red-600/90">
                        This code is locked. Please request a fresh verification code below once
                        the cooldown ends.
                      </p>
                    )}
                  </div>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={isVerifying || isLocked || otp.length !== 6}
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying code…
                  </>
                ) : (
                  'Verify & Sign In'
                )}
              </Button>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-surface-soft px-4 py-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {cooldownSeconds > 0
                    ? `Resend available in ${cooldownSeconds}s`
                    : 'Did not receive the email?'}
                </span>
                <button
                  type="button"
                  disabled={cooldownSeconds > 0 || isRequesting}
                  onClick={() => void sendOtp()}
                  className="inline-flex items-center gap-1.5 font-semibold text-brand-teal hover:text-brand-teal-hover disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isRequesting ? 'animate-spin' : ''}`} />
                  Resend OTP
                </button>
              </div>
            </form>
          )}

          {footerExtra && <div className="pt-2 border-t border-slate-100">{footerExtra}</div>}
        </div>

        <div className="text-center text-xs text-slate-400">
          Single-use 6-digit email OTP &middot; HttpOnly refresh session &middot; Zero passwords
          stored
        </div>
      </div>
    </div>
  )
}
