import type { NextFunction, Request, Response } from 'express'
import type { ZodSchema } from 'zod'
import { AppError } from '../utils/AppError.js'

export function validateBody<T>(schema: ZodSchema<T>) {
  return function validateMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) {
      const fieldErrors = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }))
      return next(
        new AppError(400, 'VALIDATION_ERROR', fieldErrors[0]?.message ?? 'Invalid request payload.', {
          issues: fieldErrors,
        }),
      )
    }
    req.body = parsed.data
    next()
  }
}

export function validateQuery<T>(schema: ZodSchema<T>) {
  return function validateQueryMiddleware(req: Request, res: Response, next: NextFunction): void {
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) {
      const fieldErrors = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'query',
        message: issue.message,
      }))
      return next(
        new AppError(400, 'VALIDATION_ERROR', fieldErrors[0]?.message ?? 'Invalid query parameters.', {
          issues: fieldErrors,
        }),
      )
    }
    res.locals.validatedQuery = parsed.data
    next()
  }
}
