import type { NextFunction, Request, Response } from 'express'
import { logger } from '../utils/logger.js'

/**
 * Lightweight, secret-safe HTTP request logger.
 * Logs only method, path (without query strings that could carry sensitive params),
 * response status code, latency in ms, and client IP. Never logs request bodies,
 * cookies, authorization headers, or OTP values.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startNs = process.hrtime.bigint()

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000
    const meta = {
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
