import type { CorsOptions } from 'cors'
import type { AppEnv } from './env.js'

export function parseAllowedOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
}

export function createCorsOptions(config: AppEnv): CorsOptions {
  const allowedOrigins = new Set(parseAllowedOrigins(config.CORS_ORIGIN))

  return {
    origin(origin, callback) {
      // Allow same-origin / non-browser requests (e.g., Supertest, curl healthchecks)
      if (!origin) {
        return callback(null, true)
      }
      if (allowedOrigins.has(origin)) {
        return callback(null, true)
      }
      return callback(new Error('Origin not allowed by CORS policy'))
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Requested-With'],
  }
}
