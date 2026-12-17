import { z } from 'zod'

const emailSchema = z
  .string()
  .trim()
  .min(3, 'Valid email address is required.')
  .max(320, 'Email address is too long.')
  .email('Please provide a valid email address.')

const otpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code.')

export const publicRequestOtpSchema = z.object({
  email: emailSchema,
  intendedRole: z.enum(['CUSTOMER', 'OWNER']),
})

export const publicVerifyOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
  intendedRole: z.enum(['CUSTOMER', 'OWNER']),
  referralCode: z.string().trim().min(3).max(32).optional(),
})

export const adminRequestOtpSchema = z.object({
  email: emailSchema,
})

export const adminVerifyOtpSchema = z.object({
  email: emailSchema,
  otp: otpSchema,
})

export type PublicRequestOtpInput = z.infer<typeof publicRequestOtpSchema>
export type PublicVerifyOtpInput = z.infer<typeof publicVerifyOtpSchema>
export type AdminRequestOtpInput = z.infer<typeof adminRequestOtpSchema>
export type AdminVerifyOtpInput = z.infer<typeof adminVerifyOtpSchema>
