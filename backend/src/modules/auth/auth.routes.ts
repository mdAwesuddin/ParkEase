import { Router, type RequestHandler } from 'express'
import { validateBody } from '../../middlewares/validate.js'
import type { AuthController } from './auth.controller.js'
import {
  adminRequestOtpSchema,
  adminVerifyOtpSchema,
  publicRequestOtpSchema,
  publicVerifyOtpSchema,
} from './auth.validation.js'

export function createAuthRouter(deps: {
  controller: AuthController
  authenticate: RequestHandler
  csrfProtection: RequestHandler
  otpIpLimiter: RequestHandler
  otpEmailLimiter: RequestHandler
}): Router {
  const router = Router()

  // Customer & Owner unified Email OTP routes
  router.post(
    '/email/request-otp',
    deps.otpIpLimiter,
    validateBody(publicRequestOtpSchema),
    deps.otpEmailLimiter,
    deps.controller.requestPublicOtp,
  )

  router.post(
    '/email/verify-otp',
    deps.otpIpLimiter,
    validateBody(publicVerifyOtpSchema),
    deps.otpEmailLimiter,
    deps.controller.verifyPublicOtp,
  )

  // Dedicated Admin Email OTP routes (strictly pre-provisioned ADMIN accounts)
  router.post(
    '/admin/email/request-otp',
    deps.otpIpLimiter,
    validateBody(adminRequestOtpSchema),
    deps.otpEmailLimiter,
    deps.controller.requestAdminOtp,
  )

  router.post(
    '/admin/email/verify-otp',
    deps.otpIpLimiter,
    validateBody(adminVerifyOtpSchema),
    deps.otpEmailLimiter,
    deps.controller.verifyAdminOtp,
  )

  // Cookie-authenticated session routes protected by CSRF + Origin validation
  router.post('/refresh', deps.csrfProtection, deps.controller.refresh)
  router.post('/logout', deps.csrfProtection, deps.controller.logout)

  // Authenticated profile inspection
  router.get('/me', deps.authenticate, deps.controller.me)

  return router
}
