import type { NextFunction, Request, Response } from 'express'
import type { JwtService } from '../modules/sessions/jwt.service.js'
import { AppError } from '../utils/AppError.js'

export function createAuthenticateMiddleware(jwtService: JwtService) {
  return function authenticate(req: Request, _res: Response, next: NextFunction): void {
    try {
      const header = req.headers.authorization
      if (!header || !header.startsWith('Bearer ')) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.')
      }

      const token = header.slice('Bearer '.length).trim()
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required.')
      }

      const payload = jwtService.verifyAccessToken(token)
      req.auth = {
        userId: payload.sub,
        roles: payload.roles,
      }
      next()
    } catch (error) {
      next(error)
    }
  }
}

export function createOptionalAuthenticateMiddleware(jwtService: JwtService) {
  return function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): void {
    const header = req.headers.authorization
    if (!header || !header.startsWith('Bearer ')) {
      next()
      return
    }

    const token = header.slice('Bearer '.length).trim()
    if (!token) {
      next()
      return
    }

    try {
      const payload = jwtService.verifyAccessToken(token)
      req.auth = {
        userId: payload.sub,
        roles: payload.roles,
      }
    } catch {
      req.auth = undefined
    }
    next()
  }
}
