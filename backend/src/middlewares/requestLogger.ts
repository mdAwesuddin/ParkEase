import crypto from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'
import { logger } from '../utils/logger.js'

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,128}$/

/**
 * Lightweight, secret-safe HTTP request logger with request correlation IDs.
 * Logs only requestId, method, path (without query strings that could carry sensitive params),
 * response status code, latency in ms, and client IP. Never logs request bodies,
 * cookies, authorization headers, or OTP values.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint()
  const rawHeader =
    typeof req.header === 'function'
      ? req.header('x-request-id')
      : typeof req.headers?.['x-request-id'] === 'string'
        ? req.headers['x-request-id']
        : undefined
  const incomingId = rawHeader?.trim()
  const requestId =
    incomingId && REQUEST_ID_PATTERN.test(incomingId) ? incomingId : crypto.randomUUID()

  if (res.locals) {
    res.locals.requestId = requestId
  }
  if (typeof res.setHeader === 'function') {
    res.setHeader('X-Request-Id', requestId)
  }

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000
    const meta = {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(2)),
      ip: req.ip,
    }

    if (res.statusCode >= 500) {
      logger.error('HTTP request failed', meta)
    } else if (res.statusCode >= 400) {
      logger.warn('HTTP request client error', meta)
    } else {
      logger.info('HTTP request completed', meta)
    }
  })

  next()
}
