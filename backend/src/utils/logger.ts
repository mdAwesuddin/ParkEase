const REDACTED_KEYS = new Set([
  'otp',
  'otpHash',
  'password',
  'token',
  'accessToken',
  'refreshToken',
  'tokenHash',
  'authorization',
  'cookie',
  'secret',
])

function redactObject(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined
  const safe: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(key) || key.toLowerCase().includes('secret') || key.toLowerCase().includes('otp')) {
      safe[key] = '[REDACTED]'
    } else {
      safe[key] = value
    }
  }
  return safe
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV === 'test') return
    console.info(JSON.stringify({ level: 'info', message, ...redactObject(meta), ts: new Date().toISOString() }))
  },
  warn(message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV === 'test') return
    console.warn(JSON.stringify({ level: 'warn', message, ...redactObject(meta), ts: new Date().toISOString() }))
  },
  error(message: string, meta?: Record<string, unknown>) {
    if (process.env.NODE_ENV === 'test') return
    console.error(JSON.stringify({ level: 'error', message, ...redactObject(meta), ts: new Date().toISOString() }))
  },
}
