import { Role } from '@prisma/client'
import type { NextFunction, Request, Response } from 'express'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import {
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
} from '../sessions/cookie.utils.js'
import type { SessionService } from '../sessions/session.service.js'
import type { AuthService } from './auth.service.js'
import type {
  AdminRequestOtpInput,
  AdminVerifyOtpInput,
  PublicRequestOtpInput,
  PublicVerifyOtpInput,
} from './auth.validation.js'

export class AuthController {
  private readonly authService: AuthService
  private readonly sessionService: SessionService
  private readonly config: AppEnv

  constructor(deps: {
    authService: AuthService
    sessionService: SessionService
    config: AppEnv
  }) {
    this.authService = deps.authService
    this.sessionService = deps.sessionService
    this.config = deps.config
  }

  requestPublicOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as PublicRequestOtpInput
      const result = await this.authService.requestOtp({
        email: body.email,
        intendedRole: body.intendedRole,
        requestIp: req.ip,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  verifyPublicOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as PublicVerifyOtpInput
      const result = await this.authService.verifyOtp({
        email: body.email,
        otp: body.otp,
        intendedRole: body.intendedRole,
        referralCode: body.referralCode,
        sessionMeta: {
          userAgent: req.get('user-agent'),
          ipAddress: req.ip,
        },
      })

      setAuthCookies(
        res,
        this.config,
        result.rawRefreshToken,
        this.sessionService.getRefreshTtlMs(),
      )

      res.status(200).json({
        success: true,
        data: {
          accessToken: result.accessToken,
          expiresInSeconds: result.expiresInSeconds,
          activeRole: result.activeRole,
          isNewUser: result.isNewUser,
          user: result.user,
        },
      })
    } catch (error) {
      next(error)
    }
  }

  requestAdminOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as AdminRequestOtpInput
      const result = await this.authService.requestOtp({
        email: body.email,
        intendedRole: Role.ADMIN,
        requestIp: req.ip,
      })
      res.status(200).json({ success: true, data: result })
    } catch (error) {
      next(error)
    }
  }

  verifyAdminOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body as AdminVerifyOtpInput
      const result = await this.authService.verifyOtp({
        email: body.email,
        otp: body.otp,
        intendedRole: Role.ADMIN,
        sessionMeta: {
          userAgent: req.get('user-agent'),
          ipAddress: req.ip,
        },
      })

      setAuthCookies(
        res,
        this.config,
        result.rawRefreshToken,
        this.sessionService.getRefreshTtlMs(),
      )

      res.status(200).json({
        success: true,
        data: {
          accessToken: result.accessToken,
          expiresInSeconds: result.expiresInSeconds,
          activeRole: result.activeRole,
          isNewUser: false,
          user: result.user,
        },
      })
    } catch (error) {
      next(error)
    }
  }

  refresh = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined
      if (!rawToken) {
        clearAuthCookies(res, this.config)
        throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session is missing.')
      }

      const result = await this.authService.refresh(rawToken, {
        userAgent: req.get('user-agent'),
        ipAddress: req.ip,
      })

      setAuthCookies(
        res,
        this.config,
        result.rawRefreshToken,
        this.sessionService.getRefreshTtlMs(),
      )

      res.status(200).json({
        success: true,
        data: {
          accessToken: result.accessToken,
          expiresInSeconds: result.expiresInSeconds,
          user: result.user,
        },
      })
    } catch (error) {
      clearAuthCookies(res, this.config)
      next(error)
    }
  }

  logout = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined
      await this.authService.logout(rawToken)
      clearAuthCookies(res, this.config)
      res.status(200).json({
        success: true,
        data: { message: 'Logged out successfully.' },
      })
    } catch (error) {
      clearAuthCookies(res, this.config)
      next(error)
    }
  }

  me = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.auth) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.')
      }
      const user = await this.authService.getMe(req.auth.userId)
      res.status(200).json({ success: true, data: { user } })
    } catch (error) {
      next(error)
    }
  }
}
