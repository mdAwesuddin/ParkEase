import 'dotenv/config'
import { z } from 'zod'

const booleanEnv = z
  .union([z.boolean(), z.string()])
  .transform((v) => v === true || v === 'true')

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    BACKEND_URL: z.string().url().default('http://localhost:4000'),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),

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
