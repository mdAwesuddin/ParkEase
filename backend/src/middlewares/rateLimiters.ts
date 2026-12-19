import type { Request } from 'express'
import rateLimit, {
  type IncrementResponse,
  type Options,
  type Store,
} from 'express-rate-limit'
import type { AppEnv } from '../config/env.js'
import type { RedisService } from '../modules/infra/redis.service.js'
import { normalizeEmail } from '../utils/emailNormalize.js'

export interface RateLimiterOverrides {
  windowMs?: number
  ipMax?: number
  emailMax?: number
  searchMax?: number
  bookingCreateMax?: number
  verifyMax?: number
  paymentMax?: number
  reportMax?: number
  supportMax?: number
  aiMax?: number
  growthMax?: number
  uploadMax?: number
  adminMax?: number
}

interface LocalHitWindow {
  totalHits: number
  resetTimeMs: number
}

/**
 * Distributed rate-limit store backed by Redis with automatic fail-back to
 * an in-memory window counter during Redis outages so security-sensitive
 * limits are NEVER silently bypassed.
 */
export class ResilientRedisRateLimitStore implements Store {
  public readonly localKeys = false
  private readonly redis: RedisService
  private readonly namespace: string
  private windowMs = 60_000
  private readonly fallbackHits = new Map<string, LocalHitWindow>()
  private readonly maxFallbackEntries = 10_000

  constructor(redis: RedisService, namespace: string) {
    this.redis = redis
    this.namespace = namespace
  }

  init(options: Options): void {
    this.windowMs = options.windowMs
  }

  private namespacedKey(key: string): string {
    return `${this.namespace}:${key}`
  }

  private incrementFallback(fullKey: string): IncrementResponse {
    const now = Date.now()
    const existing = this.fallbackHits.get(fullKey)
    if (existing && existing.resetTimeMs > now) {
      existing.totalHits += 1
      return {
        totalHits: existing.totalHits,
        resetTime: new Date(existing.resetTimeMs),
      }
    }

    if (this.fallbackHits.size >= this.maxFallbackEntries) {
      for (const [k, entry] of this.fallbackHits.entries()) {
        if (entry.resetTimeMs <= now) {
          this.fallbackHits.delete(k)
        }
      }
      if (this.fallbackHits.size >= this.maxFallbackEntries) {
        const oldest = this.fallbackHits.keys().next().value
        if (oldest) this.fallbackHits.delete(oldest)
      }
    }

    const resetTimeMs = now + this.windowMs
    this.fallbackHits.set(fullKey, { totalHits: 1, resetTimeMs })
    return {
      totalHits: 1,
      resetTime: new Date(resetTimeMs),
    }
  }

  async increment(key: string): Promise<IncrementResponse> {
    const fullKey = this.namespacedKey(key)
    const redisResult = await this.redis.incrementRateLimitWindow(fullKey, this.windowMs)
    if (redisResult) {
      return {
        totalHits: redisResult.totalHits,
        resetTime: new Date(Date.now() + redisResult.ttlMs),
      }
    }
    return this.incrementFallback(fullKey)
  }

  async decrement(key: string): Promise<void> {
    const fullKey = this.namespacedKey(key)
    if (this.redis.isConnected()) {
      await this.redis.decrementKey(fullKey)
      return
    }
    const existing = this.fallbackHits.get(fullKey)
    if (existing && existing.totalHits > 0) {
      existing.totalHits -= 1
    }
  }

  async resetKey(key: string): Promise<void> {
    const fullKey = this.namespacedKey(key)
    this.fallbackHits.delete(fullKey)
    if (this.redis.isConnected()) {
      await this.redis.deleteKey(fullKey)
    }
  }
}

function buildOptionalStore(redis: RedisService | undefined, namespace: string): Store | undefined {
  if (!redis || !redis.isEnabled()) {
    return undefined
  }
  return new ResilientRedisRateLimitStore(redis, namespace)
}

/**
 * Dual-layer rate limiting (IP + normalized email) backed by Redis when enabled,
 * with automatic local-memory fallback during transient Redis unavailability.
 */
export function createOtpRateLimiters(
  config: AppEnv,
  overrides: RateLimiterOverrides = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const ipMax = overrides.ipMax ?? config.RATE_LIMIT_OTP_IP_MAX
  const emailMax = overrides.emailMax ?? config.RATE_LIMIT_OTP_EMAIL_MAX

  const otpIpLimiter = rateLimit({
    windowMs,
    limit: ipMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'otp-ip'),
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
    store: buildOptionalStore(redis, 'otp-email'),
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

export function createSearchRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; searchMax?: number } = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const searchMax = overrides.searchMax ?? config.RATE_LIMIT_SEARCH_MAX

  return rateLimit({
    windowMs,
    limit: searchMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'search'),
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

export function createBookingCreateRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; bookingCreateMax?: number } = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const bookingCreateMax = overrides.bookingCreateMax ?? config.RATE_LIMIT_BOOKING_CREATE_MAX

  return rateLimit({
    windowMs,
    limit: bookingCreateMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'booking-create'),
    keyGenerator(req: Request): string {
      return req.auth?.userId ? `booking-user:${req.auth.userId}` : `booking-ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many booking attempts. Please wait a moment before trying again.',
        },
      })
    },
  })
}

export function createBookingVerifyRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; verifyMax?: number } = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const verifyMax = overrides.verifyMax ?? config.RATE_LIMIT_BOOKING_VERIFY_MAX

  return rateLimit({
    windowMs,
    limit: verifyMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'booking-verify'),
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
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const paymentMax = overrides.paymentMax ?? config.RATE_LIMIT_PAYMENT_MAX

  return rateLimit({
    windowMs,
    limit: paymentMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'payment'),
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
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const reportMax = overrides.reportMax ?? config.RATE_LIMIT_REPORT_MAX

  return rateLimit({
    windowMs,
    limit: reportMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'report'),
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
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const supportMax = overrides.supportMax ?? config.RATE_LIMIT_SUPPORT_MAX

  return rateLimit({
    windowMs,
    limit: supportMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'support'),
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
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const aiMax = overrides.aiMax ?? config.RATE_LIMIT_AI_MAX

  return rateLimit({
    windowMs,
    limit: aiMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'ai'),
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
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const growthMax = overrides.growthMax ?? config.RATE_LIMIT_GROWTH_MAX

  return rateLimit({
    windowMs,
    limit: growthMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'growth'),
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

export function createUploadRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; uploadMax?: number } = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const uploadMax = overrides.uploadMax ?? config.RATE_LIMIT_UPLOAD_MAX

  return rateLimit({
    windowMs,
    limit: uploadMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'upload'),
    keyGenerator(req: Request): string {
      return req.auth?.userId ? `upload-user:${req.auth.userId}` : `upload-ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many file uploads. Please try again shortly.',
        },
      })
    },
  })
}

export function createAdminRateLimiter(
  config: AppEnv,
  overrides: { windowMs?: number; adminMax?: number } = {},
  redis?: RedisService,
) {
  const windowMs = overrides.windowMs ?? config.RATE_LIMIT_WINDOW_MS
  const adminMax = overrides.adminMax ?? config.RATE_LIMIT_ADMIN_MAX

  return rateLimit({
    windowMs,
    limit: adminMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: buildOptionalStore(redis, 'admin'),
    keyGenerator(req: Request): string {
      return req.auth?.userId ? `admin-user:${req.auth.userId}` : `admin-ip:${req.ip ?? 'unknown'}`
    },
    handler(_req, res) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many administrative requests. Please slow down briefly.',
        },
      })
    },
  })
}
