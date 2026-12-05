import { EventEmitter } from 'node:events'
import type { NextFunction, Request, Response } from 'express'
import { describe, expect, it, vi } from 'vitest'
import { requestLogger } from '../../src/middlewares/requestLogger.js'
import { logger } from '../../src/utils/logger.js'

describe('Unit — HTTP requestLogger middleware', () => {
  it('logs completed 2xx, 4xx, and 5xx requests with safe metadata only', () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => undefined)
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => undefined)
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => undefined)

    const cases: Array<{ status: number; spy: typeof infoSpy }> = [
      { status: 200, spy: infoSpy },
      { status: 401, spy: warnSpy },
      { status: 500, spy: errorSpy },
    ]

    for (const tc of cases) {
      const req = {
        method: 'POST',
        path: '/api/v1/auth/email/verify-otp',
        ip: '127.0.0.1',
        body: { otp: '123456' },
      } as unknown as Request
      const res = Object.assign(new EventEmitter(), {
        statusCode: tc.status,
      }) as unknown as Response
      const next = vi.fn() as unknown as NextFunction

      requestLogger(req, res, next)
      expect(next).toHaveBeenCalledOnce()
      ;(res as unknown as EventEmitter).emit('finish')

      expect(tc.spy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          method: 'POST',
          path: '/api/v1/auth/email/verify-otp',
          statusCode: tc.status,
        }),
      )
      const loggedMeta = tc.spy.mock.calls.at(-1)?.[1] as Record<string, unknown>
      expect(loggedMeta.otp).toBeUndefined()
      expect(loggedMeta.body).toBeUndefined()
    }

    vi.restoreAllMocks()
  })
})
