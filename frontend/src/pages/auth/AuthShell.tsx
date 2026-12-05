import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Info, Lock, Mail } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface AuthShellProps {
  portalTag: string
  heading: string
  subheading: string
  emailPlaceholder: string
  submitLabel: string
  sideTitle: string
  sideDescription: string
  sideBullets: string[]
  sideImage: string
  phaseNote: string
  footerExtra?: ReactNode
}

export function AuthShell({
  portalTag,
  heading,
  subheading,
  emailPlaceholder,
  submitLabel,
  sideTitle,
  sideDescription,
  sideBullets,
  sideImage,
  phaseNote,
  footerExtra,
}: AuthShellProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password.trim()) {
      setError('Please enter both your email address and password to preview this form.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setError(null)
    setSubmitted(true)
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
          <Link to="/" aria-label="Back to ParkEase landing page">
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
          ParkEase Marketplace &middot; Phase 1 Frontend Preview
        </p>
      </div>

      {/* Right Form Panel */}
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

        <div className="mx-auto w-full max-w-md py-10 space-y-7">
          <div className="space-y-2.5">
            <Badge variant="teal">{portalTag}</Badge>
            <h1 className="font-heading text-3xl font-extrabold text-brand-navy">{heading}</h1>
            <p className="text-sm text-slate-600 leading-relaxed">{subheading}</p>
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-surface-soft p-4 text-xs text-slate-600 leading-relaxed">
            <Info className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
            <span>{phaseNote}</span>
          </div>

          {submitted ? (
            <div className="rounded-2xl border border-brand-teal/25 bg-brand-teal-soft p-6 space-y-3">
              <div className="flex items-center gap-2.5 text-brand-navy font-heading font-bold">
                <CheckCircle2 className="h-5 w-5 text-brand-teal" />
                Phase 1 Login UI Preview Verified
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">
                This login interface is prepared for the upcoming authentication backend. No
                credentials were transmitted or stored.
              </p>
              <div className="pt-2 flex flex-wrap gap-2.5">
                <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                  Reset Form
                </Button>
                <Button size="sm" asChild>
                  <Link to="/">Return to Landing Page</Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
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

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="auth-password">Password</Label>
                  <span className="text-xs text-slate-400">Min. 8 characters</span>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-10 pr-11 h-12"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-navy"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                >
                  {error}
                </p>
              )}

              <Button type="submit" size="lg" className="w-full">
                {submitLabel}
              </Button>
            </form>
          )}

          {footerExtra && <div className="pt-2 border-t border-slate-100">{footerExtra}</div>}
        </div>

        <div className="text-center text-xs text-slate-400">
          Prepared authentication route &middot; Backend integration planned for Phase 2
        </div>
      </div>
    </div>
  )
}
