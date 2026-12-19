import 'dotenv/config'
import { z } from 'zod'

const booleanEnv = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === 'true')

const trustProxyEnv = z
  .union([z.boolean(), z.number(), z.string()])
  .default('false')
  .transform((v): boolean | number | string => {
    if (typeof v === 'boolean' || typeof v === 'number') return v
    const trimmed = v.trim()
    if (trimmed === '' || trimmed === 'false' || trimmed === '0') return false
    if (trimmed === 'true') return true
    if (/^\d+$/.test(trimmed)) return Number(trimmed)
    return trimmed
  })

function isLocalOrPlaceholderUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    const host = parsed.hostname.toLowerCase()
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.example')
    )
  } catch {
    return true
  }
}

function isDevPlaceholderSecret(value: string): boolean {
  const lower = value.toLowerCase()
  return (
    lower.includes('dev-only') ||
    lower.includes('replace-with') ||
    lower.includes('changeme') ||
    lower.includes('example-secret') ||
    lower.includes('test-secret')
  )
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(4000),
    TRUST_PROXY: trustProxyEnv,
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    BACKEND_URL: z.string().url().default('http://localhost:4000'),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    COOKIE_DOMAIN: z.string().trim().optional().default(''),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    SUPPORT_EMAIL: z.string().trim().optional().default(''),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

    OTP_HASH_SECRET: z.string().min(32, 'OTP_HASH_SECRET must be at least 32 characters'),
    OTP_LENGTH: z.coerce.number().int().min(6).max(6).default(6),
    OTP_EXPIRY_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(5).max(300).default(60),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
    RATE_LIMIT_OTP_IP_MAX: z.coerce.number().int().positive().default(20),
    RATE_LIMIT_OTP_EMAIL_MAX: z.coerce.number().int().positive().default(10),

    MAIL_HOST: z.string().default('localhost'),
    MAIL_PORT: z.coerce.number().int().positive().default(1025),
    MAIL_SECURE: booleanEnv.default(false),
    MAIL_USER: z.string().optional().default(''),
    MAIL_PASSWORD: z.string().optional().default(''),
    MAIL_FROM: z.string().default('Parqorbit <noreply@parqorbit.local>'),
    MAILPIT_WEB_URL: z.string().optional().default('http://localhost:8025'),

    // Phase 3: Media uploads, geocoding, and public discovery rate limiting
    UPLOAD_DIR: z.string().default('uploads'),
    MAX_IMAGE_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
    MAX_IMAGES_PER_LISTING: z.coerce.number().int().min(1).max(20).default(8),
    GEOCODER_PROVIDER: z.enum(['nominatim', 'disabled']).default('nominatim'),
    NOMINATIM_BASE_URL: z.string().url().default('https://nominatim.openstreetmap.org'),
    NOMINATIM_USER_AGENT: z.string().default('Parqorbit-Discovery/1.0 (+https://parqorbit.local)'),
    RATE_LIMIT_SEARCH_MAX: z.coerce.number().int().positive().default(120),

    // Phase 4: Booking Engine, Reservation Holds, QR Access & Real-Time Operations
    BOOKING_HOLD_TTL_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
    BOOKING_CHECKIN_EARLY_MINUTES: z.coerce.number().int().min(0).max(240).default(30),
    BOOKING_MAX_DURATION_HOURS: z.coerce.number().int().min(1).max(720).default(168),
    BOOKING_HOLD_SWEEP_INTERVAL_MS: z.coerce.number().int().min(5000).max(3600000).default(60000),
    QR_TOKEN_SECRET: z.string().min(32).optional(),
    RATE_LIMIT_BOOKING_VERIFY_MAX: z.coerce.number().int().positive().default(60),

    // Phase 5: Razorpay Payments, Webhooks, Refunds, Route & Reconciliation
    PAYMENTS_ENABLED: booleanEnv.default(false),
    RAZORPAY_MODE: z.enum(['test', 'live']).default('test'),
    RAZORPAY_KEY_ID: z.string().trim().optional().default(''),
    RAZORPAY_KEY_SECRET: z.string().trim().optional().default(''),
    RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional().default(''),
    RAZORPAY_API_BASE_URL: z.string().url().default('https://api.razorpay.com'),
    RAZORPAY_ROUTE_ENABLED: booleanEnv.default(false),
    RAZORPAY_AUTO_CAPTURE: booleanEnv.default(true),
    RAZORPAY_API_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    PAYMENT_RECONCILE_INTERVAL_MS: z.coerce.number().int().min(10000).max(3600000).default(120000),
    PAYMENT_RECONCILE_STALE_MINUTES: z.coerce.number().int().min(1).max(1440).default(5),
    WEBHOOK_WORKER_INTERVAL_MS: z.coerce.number().int().min(2000).max(300000).default(10000),
    RATE_LIMIT_PAYMENT_MAX: z.coerce.number().int().positive().default(60),
    ADMIN_ALERT_EMAIL: z.string().trim().optional().default(''),

    // Phase 6: Marketplace Trust & Operations (Private Docs, Reviews, Risk Rules, Rate Limits)
    PRIVATE_UPLOAD_DIR: z.string().default('private-storage'),
    MAX_PRIVATE_DOCUMENT_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    OWNER_REQUIRED_DOC_CATEGORIES: z.string().trim().optional().default(''),
    REQUIRE_VERIFIED_OWNER_FOR_LISTING_APPROVAL: booleanEnv.default(false),
    REVIEWS_REQUIRE_MODERATION: booleanEnv.default(false),
    REVIEW_EDIT_WINDOW_HOURS: z.coerce.number().int().min(0).max(720).default(72),
    RATE_LIMIT_REPORT_MAX: z.coerce.number().int().positive().default(20),
    RATE_LIMIT_SUPPORT_MAX: z.coerce.number().int().positive().default(40),
    RISK_CANCELLATION_THRESHOLD: z.coerce.number().int().min(1).max(100).default(5),
    RISK_FAILED_PAYMENT_THRESHOLD: z.coerce.number().int().min(1).max(100).default(5),
    RISK_REPORT_THRESHOLD: z.coerce.number().int().min(1).max(100).default(3),
    RISK_NO_SHOW_THRESHOLD: z.coerce.number().int().min(1).max(100).default(3),

    // Phase 7: AI & Smart Parking (Server-side only — never expose AI_API_KEY to frontend)
    AI_ENABLED: booleanEnv.default(false),
    AI_PROVIDER: z
      .enum(['', 'gemini', 'openai', 'openai_compatible', 'disabled'])
      .optional()
      .default('disabled'),
    AI_MODEL: z.string().trim().optional().default(''),
    AI_LIGHTWEIGHT_MODEL: z.string().trim().optional().default(''),
    AI_API_KEY: z.string().trim().optional().default(''),
    AI_BASE_URL: z.string().trim().optional().default(''),
    AI_MAX_REQUESTS_PER_USER_PER_DAY: z.coerce.number().int().min(1).max(10000).default(30),
    AI_MAX_GLOBAL_REQUESTS_PER_DAY: z.coerce.number().int().min(1).max(1000000).default(1000),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
    AI_MAX_INPUT_CHARS: z.coerce.number().int().min(100).max(10000).default(2000),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(4096).default(1500),
    AI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
    AI_CACHE_ENABLED: booleanEnv.default(true),
    AI_CACHE_TTL_SECONDS: z.coerce.number().int().min(10).max(3600).default(300),
    AI_PERSONALIZATION_ENABLED: booleanEnv.default(true),
    AI_CONVERSATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    RATE_LIMIT_AI_MAX: z.coerce.number().int().positive().default(40),

    // Phase 8: Growth & Monetization (Subscriptions, Coupons, Referrals, Loyalty, SEO)
    RAZORPAY_SUBSCRIPTION_WEBHOOK_SECRET: z.string().trim().optional().default(''),
    RATE_LIMIT_GROWTH_MAX: z.coerce.number().int().positive().default(60),
    PUBLIC_SITE_URL: z.string().url().default('http://localhost:5173'),
    GROWTH_SWEEP_INTERVAL_MS: z.coerce.number().int().min(10000).max(3600000).default(300000),

    // Phase 10: Production Readiness, Redis, Distributed Workers & Cloud Object Storage
    REDIS_ENABLED: booleanEnv.default(false),
    REDIS_URL: z.string().trim().optional().default(''),
    REDIS_TLS: booleanEnv.default(false),
    REDIS_KEY_PREFIX: z.string().trim().default('parqorbit:'),
    WORKERS_ENABLED: booleanEnv.default(true),
    STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
    S3_REGION: z.string().trim().optional().default(''),
    S3_ENDPOINT: z.string().trim().optional().default(''),
    S3_PUBLIC_BUCKET: z.string().trim().optional().default(''),
    S3_PRIVATE_BUCKET: z.string().trim().optional().default(''),
    S3_PUBLIC_CDN_URL: z.string().trim().optional().default(''),
    S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(180),
    S3_ACCESS_KEY_ID: z.string().trim().optional().default(''),
    S3_SECRET_ACCESS_KEY: z.string().trim().optional().default(''),
    S3_FORCE_PATH_STYLE: booleanEnv.default(false),
    RATE_LIMIT_BOOKING_CREATE_MAX: z.coerce.number().int().positive().default(30),
    RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(30),
    RATE_LIMIT_ADMIN_MAX: z.coerce.number().int().positive().default(180),
  })
  .superRefine((val, ctx) => {
    if (val.RAZORPAY_ROUTE_ENABLED && !val.PAYMENTS_ENABLED) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_ROUTE_ENABLED'],
        message: 'RAZORPAY_ROUTE_ENABLED cannot be true when PAYMENTS_ENABLED is false.',
      })
    }

    if (!val.PAYMENTS_ENABLED) {
      return
    }

    if (!val.RAZORPAY_KEY_ID) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'RAZORPAY_KEY_ID is required when PAYMENTS_ENABLED=true.',
      })
    } else if (val.RAZORPAY_MODE === 'test' && !val.RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'RAZORPAY_KEY_ID must start with "rzp_test_" when RAZORPAY_MODE=test.',
      })
    } else if (val.RAZORPAY_MODE === 'live' && !val.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'RAZORPAY_KEY_ID must start with "rzp_live_" when RAZORPAY_MODE=live.',
      })
    }

    if (!val.RAZORPAY_KEY_SECRET || val.RAZORPAY_KEY_SECRET.length < 12) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_SECRET'],
        message: 'RAZORPAY_KEY_SECRET is required (min 12 chars) when PAYMENTS_ENABLED=true.',
      })
    }

    if (!val.RAZORPAY_WEBHOOK_SECRET || val.RAZORPAY_WEBHOOK_SECRET.length < 12) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_WEBHOOK_SECRET'],
        message: 'RAZORPAY_WEBHOOK_SECRET is required (min 12 chars) when PAYMENTS_ENABLED=true.',
      })
    }
  })
  .superRefine((val, ctx) => {
    if (!val.AI_ENABLED) {
      return
    }

    if (!val.AI_PROVIDER || val.AI_PROVIDER === 'disabled') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_PROVIDER'],
        message: 'AI_PROVIDER must be gemini, openai, or openai_compatible when AI_ENABLED=true.',
      })
    }

    if (!val.AI_MODEL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_MODEL'],
        message: 'AI_MODEL is required when AI_ENABLED=true.',
      })
    }

    if (!val.AI_API_KEY || val.AI_API_KEY.length < 8) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AI_API_KEY'],
        message: 'AI_API_KEY is required (min 8 chars) when AI_ENABLED=true.',
      })
    }

    if (val.AI_PROVIDER === 'openai_compatible') {
      if (!val.AI_BASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['AI_BASE_URL'],
          message: 'AI_BASE_URL is required when AI_PROVIDER=openai_compatible.',
        })
      } else {
        try {
          new URL(val.AI_BASE_URL)
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['AI_BASE_URL'],
            message: 'AI_BASE_URL must be a valid URL.',
          })
        }
      }
    }
  })
  .superRefine((val, ctx) => {
    if (val.REDIS_ENABLED && !val.REDIS_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['REDIS_URL'],
        message: 'REDIS_URL is required when REDIS_ENABLED=true.',
      })
    }

    if (val.STORAGE_PROVIDER === 's3') {
      if (!val.S3_REGION) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_REGION'],
          message: 'S3_REGION is required when STORAGE_PROVIDER=s3.',
        })
      }
      if (!val.S3_PUBLIC_BUCKET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_PUBLIC_BUCKET'],
          message: 'S3_PUBLIC_BUCKET is required when STORAGE_PROVIDER=s3.',
        })
      }
      if (!val.S3_PRIVATE_BUCKET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_PRIVATE_BUCKET'],
          message: 'S3_PRIVATE_BUCKET is required when STORAGE_PROVIDER=s3.',
        })
      }
      if (val.S3_PUBLIC_BUCKET && val.S3_PRIVATE_BUCKET && val.S3_PUBLIC_BUCKET === val.S3_PRIVATE_BUCKET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['S3_PRIVATE_BUCKET'],
          message: 'S3_PRIVATE_BUCKET must be separate from S3_PUBLIC_BUCKET to isolate owner verification documents.',
        })
      }
      if (val.S3_PUBLIC_CDN_URL) {
        try {
          new URL(val.S3_PUBLIC_CDN_URL)
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['S3_PUBLIC_CDN_URL'],
            message: 'S3_PUBLIC_CDN_URL must be a valid URL.',
          })
        }
      }
    }

    if (val.NODE_ENV !== 'production') {
      return
    }

    // Strict fail-closed production guardrails
    if (val.APP_ENV === 'local' || val.APP_ENV === 'test') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['APP_ENV'],
        message: 'APP_ENV must be "staging" or "production" when NODE_ENV=production.',
      })
    }

    if (val.JWT_ACCESS_SECRET === val.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET in production.',
      })
    }

    for (const [key, secretVal] of [
      ['JWT_ACCESS_SECRET', val.JWT_ACCESS_SECRET],
      ['JWT_REFRESH_SECRET', val.JWT_REFRESH_SECRET],
      ['OTP_HASH_SECRET', val.OTP_HASH_SECRET],
      ['QR_TOKEN_SECRET', val.QR_TOKEN_SECRET ?? ''],
    ] as const) {
      if (!secretVal || secretVal.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} must be explicitly configured (min 32 chars) in production.`,
        })
      } else if (isDevPlaceholderSecret(secretVal)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} cannot use a development placeholder value in production.`,
        })
      }
    }

    if (val.QR_TOKEN_SECRET && val.QR_TOKEN_SECRET === val.OTP_HASH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['QR_TOKEN_SECRET'],
        message: 'QR_TOKEN_SECRET must be distinct from OTP_HASH_SECRET in production.',
      })
    }

    const mailHostLower = val.MAIL_HOST.trim().toLowerCase()
    if (
      mailHostLower === 'localhost' ||
      mailHostLower === '127.0.0.1' ||
      mailHostLower === 'mailpit' ||
      val.MAIL_PORT === 1025
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_HOST'],
        message: 'Development SMTP / Mailpit cannot be used when NODE_ENV=production.',
      })
    }

    if (val.MAIL_FROM.toLowerCase().includes('.local') || val.MAIL_FROM.toLowerCase().includes('.example')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MAIL_FROM'],
        message: 'MAIL_FROM must use a verified production domain (not .local or .example).',
      })
    }

    for (const [key, urlVal] of [
      ['FRONTEND_URL', val.FRONTEND_URL],
      ['BACKEND_URL', val.BACKEND_URL],
      ['PUBLIC_SITE_URL', val.PUBLIC_SITE_URL],
    ] as const) {
      if (isLocalOrPlaceholderUrl(urlVal) || !urlVal.startsWith('https://')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} must be an HTTPS non-localhost production URL when NODE_ENV=production.`,
        })
      }
    }

    const origins = val.CORS_ORIGIN.split(',')
      .map((o) => o.trim())
      .filter(Boolean)
    if (origins.length === 0 || origins.some((o) => o === '*' || isLocalOrPlaceholderUrl(o) || !o.startsWith('https://'))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN must list explicit HTTPS non-localhost origin(s) in production (wildcards disallowed).',
      })
    }

    if (val.STORAGE_PROVIDER !== 's3') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['STORAGE_PROVIDER'],
        message: 'STORAGE_PROVIDER must be "s3" in production to avoid ephemeral local disk uploads.',
      })
    }
  })

export type AppEnv = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid environment configuration: ${formatted}`)
  }
  return parsed.data
}

export const env: AppEnv = loadEnv()
