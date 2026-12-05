import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'

interface OtpCodeInputProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  hasError?: boolean
  length?: number
}

export function OtpCodeInput({
  value,
  onChange,
  disabled = false,
  hasError = false,
  length = 6,
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([])
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? '')

  const updateAt = (index: number, nextChar: string) => {
    const clean = nextChar.replace(/\D/g, '')
    if (!clean) {
      const next = [...digits]
      next[index] = ''
      onChange(next.join(''))
      return
    }

    const next = [...digits]
    let cursor = index
    for (const ch of clean) {
      if (cursor >= length) break
      next[cursor] = ch
      cursor += 1
    }
    onChange(next.join(''))
    const focusIndex = Math.min(cursor, length - 1)
    inputRefs.current[focusIndex]?.focus()
  }

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits]
        next[index] = ''
        onChange(next.join(''))
      } else if (index > 0) {
        const next = [...digits]
        next[index - 1] = ''
        onChange(next.join(''))
        inputRefs.current[index - 1]?.focus()
      }
      e.preventDefault()
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputRefs.current[index - 1]?.focus()
      e.preventDefault()
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      inputRefs.current[index + 1]?.focus()
      e.preventDefault()
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length)
    if (!pasted) return
    onChange(pasted)
    const focusIndex = Math.min(pasted.length, length - 1)
    inputRefs.current[focusIndex]?.focus()
  }

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit OTP code">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el
          }}
          id={`otp-digit-${index + 1}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={1}
          disabled={disabled}
          value={digit}
          aria-label={`Digit ${index + 1} of ${length}`}
          onChange={(e) => updateAt(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          className={cn(
            'h-13 sm:h-14 w-full rounded-xl border bg-surface-soft text-center font-heading text-xl font-extrabold text-brand-navy tabular-nums transition-all focus:bg-white focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
            hasError
              ? 'border-red-300 focus:border-red-500 focus:ring-red-200'
              : digit
                ? 'border-brand-teal bg-white focus:ring-brand-teal/25'
                : 'border-slate-200 focus:border-brand-teal focus:ring-brand-teal/25',
          )}
        />
      ))}
    </div>
  )
}
