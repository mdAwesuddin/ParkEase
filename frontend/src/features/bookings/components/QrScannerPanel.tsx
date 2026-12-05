import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  QrCode,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { extractApiError } from '@/features/auth/authApi'
import { formatVehicleTypeLabel } from '@/features/parking/parkingTypes'
import {
  useCheckInBookingMutation,
  useCheckOutBookingMutation,
  useVerifyOwnerEntryMutation,
} from '../bookingApi'
import {
  formatBookingDateTime,
  type EntryVerificationDto,
} from '../bookingTypes'
import { BookingStatusBadge, PaymentStatusBadge } from './BookingStatusBadge'

interface QrScannerPanelProps {
  onActionSuccess?: (message: string) => void
}

export function QrScannerPanel({ onActionSuccess }: QrScannerPanelProps) {
  const scannerId = `parqorbit-qr-reader-${useId().replaceAll(':', '')}`
  const scannerRef = useRef<Html5Qrcode | null>(null)

  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [manualInput, setManualInput] = useState('')
  const [notes, setNotes] = useState('')
  const [lastScannedToken, setLastScannedToken] = useState<string | undefined>(undefined)
  const [verification, setVerification] = useState<EntryVerificationDto | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [verifyEntry, { isLoading: isVerifying }] = useVerifyOwnerEntryMutation()
  const [checkIn, { isLoading: isCheckingIn }] = useCheckInBookingMutation()
  const [checkOut, { isLoading: isCheckingOut }] = useCheckOutBookingMutation()

  const stopCamera = async () => {
    const inst = scannerRef.current
    scannerRef.current = null
    setCameraActive(false)
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop()
        }
        inst.clear()
      } catch {
        // Ignore teardown errors when unmounting
      }
    }
  }

  useEffect(() => {
    return () => {
      void stopCamera()
    }
  }, [])

  const runVerification = async (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) return
    setErrorMessage(null)
    setFeedback(null)
    setVerification(null)

    const isQrToken = trimmed.startsWith('pq1.')
    setLastScannedToken(isQrToken ? trimmed : undefined)

    try {
      const res = await verifyEntry(
        isQrToken ? { qrToken: trimmed } : { bookingReference: trimmed.toUpperCase() },
      ).unwrap()
      setVerification(res.verification)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const startCamera = async () => {
    setCameraError(null)
    setErrorMessage(null)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser. Use manual booking reference verification below.',
      )
      return
    }
    try {
      setCameraActive(true)
      // Let container mount before initializing Html5Qrcode
      await new Promise((resolve) => setTimeout(resolve, 60))
      const qr = new Html5Qrcode(scannerId)
      scannerRef.current = qr
      await qr.start(
        { facingMode: 'environment' },
        { fps: 8, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void stopCamera()
          setManualInput(decodedText)
          void runVerification(decodedText)
        },
        () => {
          // Per-frame scan misses are expected while aligning camera
        },
      )
    } catch {
      await stopCamera()
      setCameraError(
        'Camera permission was denied or no camera was detected. You can still verify bookings manually by reference or QR token below.',
      )
    }
  }

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault()
    void runVerification(manualInput)
  }

  const handleCheckIn = async () => {
    if (!verification) return
    setErrorMessage(null)
    setFeedback(null)
    try {
      const res = await checkIn({
        id: verification.booking.id,
        qrToken: lastScannedToken,
        bookingReference: lastScannedToken ? undefined : verification.booking.bookingReference,
        notes: notes.trim() || undefined,
      }).unwrap()
      const msg = `Checked in ${res.booking.bookingReference} (${res.booking.vehiclePlateNumber}). Session is now ACTIVE.`
      setFeedback(msg)
      setVerification({
        ...verification,
        valid: false,
        canCheckIn: false,
        canCheckOut: true,
        message: 'Customer is checked in with an active parking session.',
        booking: res.booking,
      })
      setNotes('')
      onActionSuccess?.(msg)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleCheckOut = async () => {
    if (!verification) return
    setErrorMessage(null)
    setFeedback(null)
    try {
      const res = await checkOut({
        id: verification.booking.id,
        notes: notes.trim() || undefined,
      }).unwrap()
      const msg = `Checked out ${res.booking.bookingReference}. Final charges: ${res.checkoutSummary.formattedFinal} (Overtime: ${res.checkoutSummary.overtimeMinutes}m).`
      setFeedback(msg)
      setVerification({
        ...verification,
        valid: false,
        canCheckIn: false,
        canCheckOut: false,
        message: 'Parking session completed.',
        booking: res.booking,
      })
      setNotes('')
      onActionSuccess?.(msg)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <Card className="border-slate-200">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <QrCode className="h-5 w-5 text-brand-teal" />
              Gate Entry Verification &amp; Check-In / Check-Out
            </CardTitle>
            <CardDescription>
              Scan a customer&apos;s Parqorbit QR pass or enter their booking reference manually.
            </CardDescription>
          </div>
          {cameraActive ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void stopCamera()}>
              <CameraOff className="h-4 w-4" />
              Stop Camera
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={() => void startCamera()}>
              <Camera className="h-4 w-4 text-brand-teal" />
              Open QR Camera
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {cameraError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            {cameraError}
          </div>
        )}

        {cameraActive && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 p-2">
            <div id={scannerId} className="w-full max-w-sm mx-auto" />
          </div>
        )}

        <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2.5 items-end">
          <div className="flex-1 w-full space-y-1.5">
            <Label htmlFor="manual-verify-code">Booking Reference or QR Token</Label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                id="manual-verify-code"
                placeholder="e.g. PQ-20261205-A1B2C3 or pq1...."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                className="pl-9 font-mono text-xs"
              />
            </div>
          </div>
          <Button type="submit" disabled={isVerifying || !manualInput.trim()}>
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Verifying…
              </>
            ) : (
              'Verify Entry'
            )}
          </Button>
        </form>

        {feedback && (
          <div className="flex items-center gap-2 rounded-xl border border-brand-teal/25 bg-brand-teal-soft px-3.5 py-2.5 text-xs font-semibold text-brand-navy">
            <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
            {feedback}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </div>
        )}

        {verification && (
          <div className="rounded-2xl border border-slate-200 bg-surface-soft p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-extrabold text-brand-navy">
                  {verification.booking.bookingReference}
                </span>
                <BookingStatusBadge status={verification.booking.status} />
                <PaymentStatusBadge status={verification.booking.paymentStatus} />
              </div>
              <span className="text-xs font-semibold text-slate-600">
                Method: {verification.verificationMethod}
              </span>
            </div>

            <p
              className={`text-xs font-semibold ${
                verification.valid || verification.canCheckOut
                  ? 'text-brand-teal'
                  : 'text-amber-700'
              }`}
            >
              {verification.message}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-700">
              <div>
                <span className="text-slate-500">Facility:</span>{' '}
                <strong className="text-brand-navy">{verification.booking.listing.title}</strong>
              </div>
              <div>
                <span className="text-slate-500">Vehicle:</span>{' '}
                <strong className="text-brand-navy">
                  {formatVehicleTypeLabel(verification.booking.vehicleType)} ·{' '}
                  {verification.booking.vehiclePlateNumber}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Window:</span>{' '}
                <strong>{formatBookingDateTime(verification.booking.startTime)}</strong>
              </div>
            </div>

            {(verification.canCheckIn || verification.canCheckOut) && (
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <Input
                  aria-label="Session gate notes (optional)"
                  placeholder="Optional gate/bay notes (e.g. Bay B4)…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="h-9 text-xs bg-white"
                />
                <div className="flex flex-wrap gap-2">
                  {verification.canCheckIn && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isCheckingIn}
                      onClick={() => void handleCheckIn()}
                    >
                      {isCheckingIn ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <LogIn className="h-4 w-4" />
                      )}
                      Confirm Check-In
                    </Button>
                  )}
                  {verification.canCheckOut && (
                    <Button
                      type="button"
                      variant="navy"
                      size="sm"
                      disabled={isCheckingOut}
                      onClick={() => void handleCheckOut()}
                    >
                      {isCheckingOut ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <LogOut className="h-4 w-4" />
                      )}
                      Confirm Check-Out &amp; Calculate Final Charges
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
