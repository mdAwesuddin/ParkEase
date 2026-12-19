import {
  AccountStatus,
  OtpPurpose,
  OwnerVerificationStatus,
  Role,
  type CustomerProfile,
  type OwnerProfile,
  type PrismaClient,
  type User,
  type UserRole,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { normalizeEmail } from '../../utils/emailNormalize.js'
import type { EmailService } from '../email/email.service.js'
import type { ReferralService } from '../growth/referral.service.js'
import type { JwtService } from '../sessions/jwt.service.js'
import type { SessionMeta, SessionService } from '../sessions/session.service.js'
import { generateNumericOtp, hashOtp, verifyOtpHash } from './otp.crypto.js'

export interface HydratedUser extends User {
  roles: UserRole[]
  customerProfile: CustomerProfile | null
  ownerProfile: OwnerProfile | null
}

export interface SerializedAuthUser {
  id: string
  email: string
  emailVerified: boolean
  accountStatus: AccountStatus
  roles: Role[]
  customerProfile: {
    id: string
    displayName: string | null
    createdAt: string
    updatedAt: string
  } | null
  ownerProfile: {
    id: string
    displayName: string | null
    businessName: string | null
    ownerVerificationStatus: OwnerVerificationStatus
    createdAt: string
    updatedAt: string
  } | null
  createdAt: string
  updatedAt: string
}

export function serializeUser(user: HydratedUser): SerializedAuthUser {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    accountStatus: user.accountStatus,
    roles: user.roles.map((r) => r.role),
    customerProfile: user.customerProfile
      ? {
          id: user.customerProfile.id,
          displayName: user.customerProfile.displayName,
          createdAt: user.customerProfile.createdAt.toISOString(),
          updatedAt: user.customerProfile.updatedAt.toISOString(),
        }
      : null,
    ownerProfile: user.ownerProfile
      ? {
          id: user.ownerProfile.id,
          displayName: user.ownerProfile.displayName,
          businessName: user.ownerProfile.businessName,
          ownerVerificationStatus: user.ownerProfile.ownerVerificationStatus,
          createdAt: user.ownerProfile.createdAt.toISOString(),
          updatedAt: user.ownerProfile.updatedAt.toISOString(),
        }
      : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}

export class AuthService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly emailService: EmailService
  private readonly jwtService: JwtService
  private readonly sessionService: SessionService
  private referralService?: ReferralService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    emailService: EmailService
    jwtService: JwtService
    sessionService: SessionService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.emailService = deps.emailService
    this.jwtService = deps.jwtService
    this.sessionService = deps.sessionService
  }

  setReferralService(service: ReferralService) {
    this.referralService = service
  }

  async requestOtp(params: {
    email: string
    intendedRole: Role
    requestIp?: string
  }): Promise<{
    message: string
    expiresInSeconds: number
    resendCooldownSeconds: number
  }> {
    const trimmedEmail = params.email.trim()
    const normalizedEmail = normalizeEmail(trimmedEmail)
    const now = new Date()
    const expiresInSeconds = this.config.OTP_EXPIRY_MINUTES * 60
    const resendCooldownSeconds = this.config.OTP_RESEND_COOLDOWN_SECONDS

    const genericSuccess = {
      message:
        'If this email is eligible for sign-in, a 6-digit verification code has been sent.',
      expiresInSeconds,
      resendCooldownSeconds,
    }

    // Enforce resend cooldown on the latest active/unconsumed challenge for this normalized email & role
    const latestChallenge = await this.prisma.otpChallenge.findFirst({
      where: {
        normalizedEmail,
        purpose: OtpPurpose.AUTH_LOGIN,
        intendedRole: params.intendedRole,
        consumedAt: null,
        invalidatedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    })

    if (latestChallenge && latestChallenge.resendAvailableAt.getTime() > now.getTime()) {
      const retryAfterSeconds = Math.ceil(
        (latestChallenge.resendAvailableAt.getTime() - now.getTime()) / 1000,
      )
      throw new AppError(
        429,
        'OTP_COOLDOWN',
        'Please wait before requesting another OTP.',
        { retryAfterSeconds },
      )
    }

    // Admin OTP requests strictly require a pre-provisioned ACTIVE user with ADMIN role.
    // Return generic 200 without sending email if ineligible to avoid admin email enumeration.
    if (params.intendedRole === Role.ADMIN) {
      const existingAdmin = await this.prisma.user.findUnique({
        where: { normalizedEmail },
        include: { roles: true },
      })
      const isEligibleAdmin =
        existingAdmin !== null &&
        existingAdmin.accountStatus === AccountStatus.ACTIVE &&
        existingAdmin.roles.some((r) => r.role === Role.ADMIN)

      if (!isEligibleAdmin) {
        return genericSuccess
      }
    }

    const otp = generateNumericOtp(this.config.OTP_LENGTH)
    const otpHash = hashOtp({
      normalizedEmail,
      intendedRole: params.intendedRole,
      otp,
      secret: this.config.OTP_HASH_SECRET,
    })

    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000)
    const resendAvailableAt = new Date(now.getTime() + resendCooldownSeconds * 1000)

    const challenge = await this.prisma.$transaction(async (tx) => {
      // Invalidate any prior active OTP challenges for this email and intended role
      await tx.otpChallenge.updateMany({
        where: {
          normalizedEmail,
          purpose: OtpPurpose.AUTH_LOGIN,
          intendedRole: params.intendedRole,
          consumedAt: null,
          invalidatedAt: null,
        },
        data: {
          invalidatedAt: now,
        },
      })

      return tx.otpChallenge.create({
        data: {
          email: trimmedEmail,
          normalizedEmail,
          otpHash,
          purpose: OtpPurpose.AUTH_LOGIN,
          intendedRole: params.intendedRole,
          attempts: 0,
          expiresAt,
          resendAvailableAt,
          requestIp: params.requestIp?.slice(0, 64),
        },
      })
    }, { maxWait: 5000, timeout: 10000 })

    try {
      await this.emailService.sendOtpEmail({
        to: trimmedEmail,
        otp,
        intendedRole: params.intendedRole,
        expiryMinutes: this.config.OTP_EXPIRY_MINUTES,
      })
    } catch (error) {
      // Roll back usability of the undelivered challenge so the user can retry immediately
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { invalidatedAt: new Date() },
      })
      throw error
    }

    return genericSuccess
  }

  async verifyOtp(params: {
    email: string
    otp: string
    intendedRole: Role
    referralCode?: string
    sessionMeta?: SessionMeta
  }): Promise<{
    accessToken: string
    expiresInSeconds: number
    rawRefreshToken: string
    activeRole: Role
    isNewUser: boolean
    user: SerializedAuthUser
  }> {
    const trimmedEmail = params.email.trim()
    const normalizedEmail = normalizeEmail(trimmedEmail)
    const now = new Date()

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: {
        normalizedEmail,
        purpose: OtpPurpose.AUTH_LOGIN,
        intendedRole: params.intendedRole,
        consumedAt: null,
        invalidatedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    })

    if (!challenge) {
      throw new AppError(400, 'INVALID_OTP', 'Invalid OTP.')
    }

    if (challenge.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(400, 'OTP_EXPIRED', 'OTP expired.')
    }

    if (challenge.attempts >= this.config.OTP_MAX_ATTEMPTS) {
      throw new AppError(429, 'OTP_MAX_ATTEMPTS', 'Too many incorrect attempts.')
    }

    const isMatch = verifyOtpHash({
      normalizedEmail,
      intendedRole: params.intendedRole,
      otp: params.otp.trim(),
      storedHash: challenge.otpHash,
      secret: this.config.OTP_HASH_SECRET,
    })

    if (!isMatch) {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.otpChallenge.updateMany({
          where: {
            id: challenge.id,
            consumedAt: null,
            invalidatedAt: null,
            attempts: { lt: this.config.OTP_MAX_ATTEMPTS },
          },
          data: {
            attempts: { increment: 1 },
          },
        })

        return tx.otpChallenge.findUnique({ where: { id: challenge.id } })
      })

      const attemptsNow = updated?.attempts ?? this.config.OTP_MAX_ATTEMPTS
      if (attemptsNow >= this.config.OTP_MAX_ATTEMPTS) {
        throw new AppError(429, 'OTP_MAX_ATTEMPTS', 'Too many incorrect attempts.')
      }

      throw new AppError(400, 'INVALID_OTP', 'Invalid OTP.', {
        remainingAttempts: Math.max(0, this.config.OTP_MAX_ATTEMPTS - attemptsNow),
      })
    }

    // Atomic single-use OTP consumption guard (prevents concurrent verification replay)
    const consumed = await this.prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
        attempts: { lt: this.config.OTP_MAX_ATTEMPTS },
      },
      data: {
        consumedAt: now,
      },
    })

    if (consumed.count !== 1) {
      throw new AppError(400, 'INVALID_OTP', 'Invalid OTP.')
    }

    // Transactional user / role / profile resolution
    const { user, isNewUser } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { normalizedEmail },
        include: {
          roles: true,
          customerProfile: true,
          ownerProfile: true,
        },
      })

      if (params.intendedRole === Role.ADMIN) {
        if (
          !existing ||
          existing.accountStatus !== AccountStatus.ACTIVE ||
          !existing.roles.some((r) => r.role === Role.ADMIN)
        ) {
          throw new AppError(403, 'FORBIDDEN', 'Admin access is restricted to authorized accounts.')
        }

        const verifiedAdmin = await tx.user.update({
          where: { id: existing.id },
          data: { emailVerified: true },
          include: {
            roles: true,
            customerProfile: true,
            ownerProfile: true,
          },
        })

        return { user: verifiedAdmin, isNewUser: false }
      }

      if (existing && existing.accountStatus !== AccountStatus.ACTIVE) {
        throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is not active.')
      }

      let userRecordId: string
      let createdNewUser = false

      if (!existing) {
        const created = await tx.user.create({
          data: {
            email: trimmedEmail,
            normalizedEmail,
            emailVerified: true,
            accountStatus: AccountStatus.ACTIVE,
          },
        })
        userRecordId = created.id
        createdNewUser = true
      } else {
        userRecordId = existing.id
        if (!existing.emailVerified) {
          await tx.user.update({
            where: { id: existing.id },
            data: { emailVerified: true },
          })
        }
      }

      // Assign CUSTOMER or OWNER role without duplicating existing role assignments
      await tx.userRole.upsert({
        where: {
          userId_role: {
            userId: userRecordId,
            role: params.intendedRole,
          },
        },
        update: {},
        create: {
          userId: userRecordId,
          role: params.intendedRole,
        },
      })

      if (params.intendedRole === Role.CUSTOMER) {
        await tx.customerProfile.upsert({
          where: { userId: userRecordId },
          update: {},
          create: { userId: userRecordId },
        })
      } else if (params.intendedRole === Role.OWNER) {
        await tx.ownerProfile.upsert({
          where: { userId: userRecordId },
          update: {},
          create: {
            userId: userRecordId,
            ownerVerificationStatus: OwnerVerificationStatus.INCOMPLETE,
          },
        })
      }

      if (createdNewUser) {
        await tx.customerAcquisitionEvent.create({
          data: {
            userId: userRecordId,
            eventType:
              params.intendedRole === Role.OWNER ? 'OWNER_REGISTERED' : 'CUSTOMER_REGISTERED',
            source: params.referralCode ? 'REFERRAL' : 'DIRECT',
          },
        })
      }

      const hydrated = await tx.user.findUniqueOrThrow({
        where: { id: userRecordId },
        include: {
          roles: true,
          customerProfile: true,
          ownerProfile: true,
        },
      })

      return { user: hydrated, isNewUser: createdNewUser }
    })

    // Phase 8: Optional referral attribution for genuine new customer signups
    if (
      isNewUser &&
      params.intendedRole === Role.CUSTOMER &&
      params.referralCode &&
      this.referralService
    ) {
      await this.referralService.attributeNewCustomerSignup({
        referredUserId: user.id,
        referredEmail: user.email,
        referralCode: params.referralCode,
      })
    }

    const roleList = user.roles.map((r) => r.role)
    const { rawRefreshToken } = await this.sessionService.createSession(
      user.id,
      params.sessionMeta,
    )
    const { token: accessToken, expiresInSeconds } = this.jwtService.signAccessToken(
      user.id,
      roleList,
    )

    return {
      accessToken,
      expiresInSeconds,
      rawRefreshToken,
      activeRole: params.intendedRole,
      isNewUser,
      user: serializeUser(user),
    }
  }

  async refresh(rawRefreshToken: string, sessionMeta?: SessionMeta): Promise<{
    accessToken: string
    expiresInSeconds: number
    rawRefreshToken: string
    user: SerializedAuthUser
  }> {
    const rotated = await this.sessionService.rotateSession(rawRefreshToken, sessionMeta)
    const roleList = rotated.user.roles.map((r) => r.role)
    const { token: accessToken, expiresInSeconds } = this.jwtService.signAccessToken(
      rotated.user.id,
      roleList,
    )

    return {
      accessToken,
      expiresInSeconds,
      rawRefreshToken: rotated.rawRefreshToken,
      user: serializeUser(rotated.user),
    }
  }

  async logout(rawRefreshToken?: string): Promise<void> {
    if (rawRefreshToken) {
      await this.sessionService.revokeByRawToken(rawRefreshToken)
    }
  }

  async getMe(userId: string): Promise<SerializedAuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: true,
        customerProfile: true,
        ownerProfile: true,
      },
    })

    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'User session is no longer valid.')
    }

    if (user.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is not active.')
    }

    return serializeUser(user)
  }

  async purgeExpiredChallenges(): Promise<number> {
    const result = await this.prisma.otpChallenge.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    })
    return result.count
  }
}
