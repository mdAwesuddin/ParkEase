import type { NextFunction, Request, Response } from 'express'
import { AppError } from '../utils/AppError.js'
import { logger } from '../utils/logger.js'

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Requested endpoint was not found.',
    },
  })
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    })
    return
  }

  if (err instanceof Error && err.message.includes('CORS')) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN',
        message: 'Cross-origin request denied.',
      },
    })
    return
  }

  logger.error('Unhandled application error', {
    errorMessage: err instanceof Error ? err.message : 'Unknown error',
  })

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
    },
  })
}
