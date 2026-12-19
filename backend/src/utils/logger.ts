const REDACTED_KEYS = new Set([
  'otp',
  'otphash',
  'password',
  'token',
  'accesstoken',
  'refreshtoken',
  'tokenhash',
  'authorization',
  'cookie',
  'set-cookie',
  'secret',
  'apikey',
  'aiapikey',
  'ai_api_key',
  'razorpay_key_secret',
  'razorpay_webhook_secret',
  'database_url',
  's3_secret_access_key',
  'mail_password',
  'jwt_access_secret',
  'jwt_refresh_secret',
  'otp_hash_secret',
  'qr_token_secret',
  'signature',
  'x-razorpay-signature',
])

const LEVEL_PRIORITY: Record<'debug' | 'info' | 'warn' | 'error', number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

function getConfiguredLogLevel(): 'debug' | 'info' | 'warn' | 'error' {
  const raw = (process.env.LOG_LEVEL ?? 'info').toLowerCase()
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw
  }
  return 'info'
}

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase()
  return (
    REDACTED_KEYS.has(lower) ||
    lower.includes('secret') ||
    lower.includes('password') ||
    lower.includes('otp') ||
    lower.includes('apikey') ||
    lower.includes('api_key') ||
    lower.includes('authorization') ||
    lower.includes('cookie') ||
    lower.includes('token')
  )
}

function redactValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value
  if (typeof value !== 'object') return value
  if (depth > 6) return '[MAX_DEPTH]'

  if (value instanceof Date) {
    return value.toISOString()
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    }
  }

  if (seen.has(value)) {
    return '[CIRCULAR]'
  }
  seen.add(value)

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, seen))
  }

  const safe: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) {
      safe[key] = '[REDACTED]'
    } else {
      safe[key] = redactValue(nested, depth + 1, seen)
    }
  }
  return safe
}

export function redactLogMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined
  return redactValue(meta, 0) as Record<string, unknown>
}

function shouldEmit(level: 'debug' | 'info' | 'warn' | 'error'): boolean {
  if (process.env.NODE_ENV === 'test') return false
  return LEVEL_PRIORITY[level] >= LEVEL_PRIORITY[getConfiguredLogLevel()]
}

function buildEntry(level: 'debug' | 'info' | 'warn' | 'error', message: string, meta?: Record<string, unknown>): string {
  return JSON.stringify({
    ts: new Date().toISOString(),
    level,
    service: 'parqorbit-api',
    env: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    message,
    ...redactLogMeta(meta),
  })
}

export const logger = {
  debug(message: string, meta?: Record<string, unknown>) {
    if (!shouldEmit('debug')) return
    console.debug(buildEntry('debug', message, meta))
  },
  info(message: string, meta?: Record<string, unknown>) {
    if (!shouldEmit('info')) return
    console.info(buildEntry('info', message, meta))
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (!shouldEmit('warn')) return
    console.warn(buildEntry('warn', message, meta))
  },
  error(message: string, meta?: Record<string, unknown>) {
    if (!shouldEmit('error')) return
    console.error(buildEntry('error', message, meta))
  },
}
