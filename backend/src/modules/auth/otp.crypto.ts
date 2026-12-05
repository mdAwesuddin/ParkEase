import crypto from 'node:crypto'
import type { Role } from '@prisma/client'

export function generateNumericOtp(length = 6): string {
  const max = 10 ** length
  const value = crypto.randomInt(0, max)
  return value.toString().padStart(length, '0')
}

export function hashOtp(params: {
  normalizedEmail: string
  intendedRole: Role
  otp: string
  secret: string
}): string {
  const message = `${params.normalizedEmail}:${params.intendedRole}:${params.otp}`
  return crypto.createHmac('sha256', params.secret).update(message).digest('hex')
}

export function verifyOtpHash(params: {
  normalizedEmail: string
  intendedRole: Role
  otp: string
  storedHash: string
  secret: string
}): boolean {
  const computed = hashOtp({
    normalizedEmail: params.normalizedEmail,
    intendedRole: params.intendedRole,
    otp: params.otp,
    secret: params.secret,
  })

  const computedBuf = Buffer.from(computed, 'hex')
  const storedBuf = Buffer.from(params.storedHash, 'hex')
  if (computedBuf.length !== storedBuf.length) {
    return false
  }
  return crypto.timingSafeEqual(computedBuf, storedBuf)
}
