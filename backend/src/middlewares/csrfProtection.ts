import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { parseAllowedOrigins } from '../config/cors.js'
import type { AppEnv } from '../config/env.js'
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  REFRESH_COOKIE_NAME,
} from '../modules/sessions/cookie.utils.js'
import { AppError } from '../utils/AppError.js'

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function createCsrfProtectionMiddleware(config: AppEnv) {
  const allowedOrigins = new Set(parseAllowedOrigins(config.CORS_ORIGIN))

  return function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
    try {
      // Validate Origin header whenever present (browser cross-site POST protection)
      const origin = req.headers.origin
      if (origin && !allowedOrigins.has(origin)) {
        throw new AppError(403, 'CSRF_INVALID', 'Request origin is not permitted.')
      }

      // If a refresh cookie is present, enforce double-submit CSRF token validation
      const hasRefreshCookie = Boolean(req.cookies?.[REFRESH_COOKIE_NAME])
      if (!hasRefreshCookie) {
        return next()
      }

      const cookieToken = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined
      const headerToken = req.headers[CSRF_HEADER_NAME] as string | undefined

      if (!cookieToken || !headerToken || !timingSafeStringEqual(cookieToken, headerToken)) {
        throw new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF verification token.')
      }

      next()
    } catch (error) {
      next(error)
    }
  }
}
