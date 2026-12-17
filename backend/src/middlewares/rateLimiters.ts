import type { Request } from 'express'
import rateLimit from 'express-rate-limit'
import type { AppEnv } from '../config/env.js'
import { normalizeEmail } from '../utils/emailNormalize.js'

export interface RateLimiterOverrides {
  windowMs?: number
  ipMax?: number
  emailMax?: number
}

/**
 * Dual-layer rate limiting (IP + normalized email) isolated behind a single factory
 * so a Redis store adapter can replace the default in-memory store in multi-node production.
 */
export function createOtpRateLimiters(config: AppEnv, overrides: RateLimiterOverrides = {}) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const ipMax = overrides.ipMax ?? config.RATE_LIMIT_OTP_IP_MAX
  const emailMax = overrides.emailMax ?? config.RATE_LIMIT_OTP_EMAIL_MAX

  const otpIpLimiter = rateLimit({
    windowMs,
    limit: ipMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication requests from this IP. Please try again later.',
        },
      })
    },
  })

  const otpEmailLimiter = rateLimit({
    windowMs,
    limit: emailMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator(req: Request): string {
      const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : ''
      return email ? `email:${email}` : `ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many authentication requests for this email. Please try again later.',
        },
      })
    },
  })

  return { otpIpLimiter, otpEmailLimiter }
}

export function createSearchRateLimiter(config: AppEnv, overrides: { windowMs?: number; searchMax?: number } = {}) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const searchMax = overrides.searchMax ?? config.RATE_LIMIT_SEARCH_MAX

  return rateLimit({
    windowMs,
    limit: searchMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many parking discovery requests. Please try again shortly.',
        },
      })
    },
  })
}

export function createBookingVerifyRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; verifyMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const verifyMax = overrides.verifyMax ?? config.RATE_LIMIT_BOOKING_VERIFY_MAX

  return rateLimit({
    windowMs,
    limit: verifyMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many entry verification requests. Please wait before trying again.',
        },
      })
    },
  })
}

export function createPaymentRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; paymentMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const paymentMax = overrides.paymentMax ?? config.RATE_LIMIT_PAYMENT_MAX

  return rateLimit({
    windowMs,
    limit: paymentMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many payment requests. Please wait a moment before retrying.',
        },
      })
    },
  })
}

export function createReportRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; reportMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const reportMax = overrides.reportMax ?? config.RATE_LIMIT_REPORT_MAX

  return rateLimit({
    windowMs,
    limit: reportMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many report submissions. Please try again later.',
        },
      })
    },
  })
}

export function createSupportRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; supportMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const supportMax = overrides.supportMax ?? config.RATE_LIMIT_SUPPORT_MAX

  return rateLimit({
    windowMs,
    limit: supportMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many support or dispute requests. Please wait before submitting again.',
        },
      })
    },
  })
}

export function createAIRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; aiMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const aiMax = overrides.aiMax ?? config.RATE_LIMIT_AI_MAX

  return rateLimit({
    windowMs,
    limit: aiMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator(req: Request): string {
      return req.auth?.userId ? `ai-user:${req.auth.userId}` : `ai-ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many AI requests. Please wait a moment before trying again.',
        },
      })
    },
  })
}

export function createGrowthRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; growthMax?: number } = {},
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const growthMax = overrides.growthMax ?? config.RATE_LIMIT_GROWTH_MAX

  return rateLimit({
    windowMs,
    limit: growthMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator(req: Request): string {
      return req.auth?.userId ? `growth-user:${req.auth.userId}` : `growth-ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many promotional or subscription requests. Please try again shortly.',
        },
      })
    },
  })
}



