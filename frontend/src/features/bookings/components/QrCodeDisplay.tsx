import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { QrCode, ShieldCheck } from 'lucide-react'
import { formatBookingDateTime } from '../bookingTypes'

interface QrCodeDisplayProps {
  qrToken: string
  bookingReference: string
  validFrom: string
  validUntil: string
}

export function QrCodeDisplay({
  qrToken,
  bookingReference,
  validFrom,
  validUntil,
}: QrCodeDisplayProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    QRCode.toDataURL(qrToken, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setDataUrl(url)
      })
      .catch(() => {
        if (active) setDataUrl(null)
      })
    return () => {
      active = false
    }
  }, [qrToken])

  return (
    <div
      className="rounded-2xl border border-brand-teal/30 bg-white p-5 flex flex-col items-center text-center space-y-3"
      data-testid="booking-qr-pass"
    >
      <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-teal">
        <ShieldCheck className="h-4 w-4" />
        Single-Use Entry QR Pass
      </div>

      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`Parqorbit entry QR code for booking ${bookingReference}`}
          className="h-52 w-52 rounded-xl border border-slate-200 p-2 bg-white"
        />
      ) : (
        <div className="h-52 w-52 rounded-xl border border-slate-200 bg-surface-soft flex flex-col items-center justify-center gap-2 text-slate-400">
          <QrCode className="h-10 w-10" />
          <span className="text-xs font-medium">QR Pass Ready</span>
        </div>
      )}

      <div className="space-y-1">
        <p className="text-xs text-slate-500">Manual Fallback Reference</p>
        <p className="font-mono text-base font-extrabold text-brand-navy tracking-wider">
          {bookingReference}
        </p>
        <p className="text-[11px] text-slate-500">
          Valid: {formatBookingDateTime(validFrom)} – {formatBookingDateTime(validUntil)}
        </p>
      </div>
    </div>
  )
}
