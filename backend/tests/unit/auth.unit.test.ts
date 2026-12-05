import { OwnerVerificationStatus, Role } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { generateNumericOtp, hashOtp, verifyOtpHash } from '../../src/modules/auth/otp.crypto.js'
import {
  renderAccountNotificationEmail,
  renderOtpEmail,
  renderOwnerVerificationUpdateEmail,
} from '../../src/modules/email/email.templates.js'
import { JwtService } from '../../src/modules/sessions/jwt.service.js'
import { createTestConfig } from '../helpers.js'

describe('Unit — OTP Crypto, JWT & Email Templates', () => {
  it('generates cryptographically valid 6-digit numeric OTPs', () => {
    const samples = new Set<string>()
    for (let i = 0; i < 25; i++) {
      const otp = generateNumericOtp(6)
      expect(otp).toMatch(/^\d{6}$/)
      samples.add(otp)
    }
    expect(samples.size).toBeGreaterThan(20)
  })

  it('hashes OTP with email & role binding and verifies using constant-time comparison', () => {
    const secret = 'unit-test-secret-0123456789abcdef'
    const storedHash = hashOtp({
      normalizedEmail: 'user@example.com',
      intendedRole: Role.CUSTOMER,
      otp: '123456',
      secret,
    })

    expect(storedHash).not.toContain('123456')
    expect(
      verifyOtpHash({
        normalizedEmail: 'user@example.com',
        intendedRole: Role.CUSTOMER,
        otp: '123456',
        storedHash,
        secret,
      }),
    ).toBe(true)

    // Wrong OTP, wrong email, or wrong role must all fail
    expect(
      verifyOtpHash({
        normalizedEmail: 'user@example.com',
        intendedRole: Role.CUSTOMER,
        otp: '654321',
        storedHash,
        secret,
      }),
    ).toBe(false)
    expect(
      verifyOtpHash({
        normalizedEmail: 'other@example.com',
        intendedRole: Role.CUSTOMER,
        otp: '123456',
        storedHash,
        secret,
      }),
    ).toBe(false)
    expect(
      verifyOtpHash({
        normalizedEmail: 'user@example.com',
        intendedRole: Role.OWNER,
        otp: '123456',
        storedHash,
        secret,
      }),
    ).toBe(false)
  })

  it('signs and verifies access JWTs and rejects tampered or expired tokens', async () => {
    const config = createTestConfig({ JWT_ACCESS_EXPIRES_IN: '1s' })
    const jwtService = new JwtService(config)

    const { token } = jwtService.signAccessToken('user-123', [Role.CUSTOMER, Role.OWNER])
    const payload = jwtService.verifyAccessToken(token)
    expect(payload.sub).toBe('user-123')
    expect(payload.roles).toEqual([Role.CUSTOMER, Role.OWNER])

    expect(() => jwtService.verifyAccessToken(`${token}tampered`)).toThrow('Invalid access token.')

    await new Promise((r) => setTimeout(r, 1150))
    expect(() => jwtService.verifyAccessToken(token)).toThrow('Access token expired.')
  })

  it('renders branded HTML and plain-text email templates safely', () => {
    const otpMail = renderOtpEmail({
      otp: '849201',
      intendedRole: Role.OWNER,
      expiryMinutes: 10,
    })
    expect(otpMail.subject).toContain('Parking Owner')
    expect(otpMail.html).toContain('849201')
    expect(otpMail.text).toContain('849201')

    const noteMail = renderAccountNotificationEmail({
      title: 'Welcome',
      message: 'Account verified.',
    })
    expect(noteMail.html).toContain('Welcome')

    const ownerMail = renderOwnerVerificationUpdateEmail({
      businessName: 'Mercer Garage',
      status: OwnerVerificationStatus.APPROVED,
    })
    expect(ownerMail.html).toContain('APPROVED')
    expect(ownerMail.html).toContain('Mercer Garage')
  })
})
