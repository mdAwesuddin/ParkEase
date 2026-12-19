import crypto from 'node:crypto'
import type { CookieOptions, Response } from 'express'
import type { AppEnv } from '../../config/env.js'

export const REFRESH_COOKIE_NAME = 'parkease_refresh'
export const CSRF_COOKIE_NAME = 'parkease_csrf'
export const CSRF_HEADER_NAME = 'x-csrf-token'

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('base64url')
}

export function getRefreshCookieOptions(config: AppEnv, maxAgeMs: number): CookieOptions {
  const sameSite = config.COOKIE_SAME_SITE
  const secure = config.NODE_ENV === 'production' || sameSite === 'none'
  const domain = config.COOKIE_DOMAIN.trim() || undefined
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth',
    ...(domain ? { domain } : {}),
    maxAge: maxAgeMs,
  }
}

export function getCsrfCookieOptions(config: AppEnv, maxAgeMs: number): CookieOptions {
  const sameSite = config.COOKIE_SAME_SITE
  const secure = config.NODE_ENV === 'production' || sameSite === 'none'
  const domain = config.COOKIE_DOMAIN.trim() || undefined
  return {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    ...(domain ? { domain } : {}),
    maxAge: maxAgeMs,
  }
}

export function setAuthCookies(
  res: Response,
  config: AppEnv,
  rawRefreshToken: string,
  maxAgeMs: number,
): string {
  const csrfToken = generateCsrfToken()
  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, getRefreshCookieOptions(config, maxAgeMs))
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(config, maxAgeMs))
  return csrfToken
}

export function clearAuthCookies(res: Response, config: AppEnv): void {
  const sameSite = config.COOKIE_SAME_SITE
  const secure = config.NODE_ENV === 'production' || sameSite === 'none'
  const domain = config.COOKIE_DOMAIN.trim() || undefined
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth',
    ...(domain ? { domain } : {}),
  })
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    ...(domain ? { domain } : {}),
  })
}
