import crypto from 'node:crypto'
import { AccountStatus, type PrismaClient } from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { logger } from '../../utils/logger.js'
import { parseDurationToSeconds } from './jwt.service.js'

export interface SessionMeta {
  userAgent?: string
  ipAddress?: string
}

export class SessionService {
  private readonly prisma: PrismaClient
  private readonly refreshSecret: string
  private readonly refreshTtlMs: number

  constructor(prisma: PrismaClient, config: AppEnv) {
    this.prisma = prisma
    this.refreshSecret = config.JWT_REFRESH_SECRET
    this.refreshTtlMs = parseDurationToSeconds(config.JWT_REFRESH_EXPIRES_IN) * 1000
  }

  getRefreshTtlMs(): number {
    return this.refreshTtlMs
  }

  hashToken(rawToken: string): string {
    return crypto.createHmac('sha256', this.refreshSecret).update(rawToken).digest('hex')
  }

  private generateRawToken(): string {
    return crypto.randomBytes(48).toString('base64url')
  }

  async createSession(
    userId: string,
    meta: SessionMeta = {},
    existingFamily?: string,
  ): Promise<{ rawRefreshToken: string; tokenId: string; expiresAt: Date }> {
    const rawRefreshToken = this.generateRawToken()
    const tokenHash = this.hashToken(rawRefreshToken)
    const tokenFamily = existingFamily ?? crypto.randomUUID()
    const expiresAt = new Date(Date.now() + this.refreshTtlMs)

    const created = await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        tokenFamily,
        expiresAt,
        userAgent: meta.userAgent?.slice(0, 512),
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    })

    return {
      rawRefreshToken,
      tokenId: created.id,
      expiresAt,
    }
  }

  async rotateSession(rawRefreshToken: string, meta: SessionMeta = {}) {
    const tokenHash = this.hashToken(rawRefreshToken)
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            roles: true,
            customerProfile: true,
            ownerProfile: true,
          },
        },
      },
    })

    if (!existing) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid refresh session.')
    }

    // Reuse detection: previously revoked or rotated token presented again -> revoke entire family
    if (existing.revokedAt !== null || existing.replacedByTokenId !== null) {
      await this.prisma.refreshToken.updateMany({
        where: {
          tokenFamily: existing.tokenFamily,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      })
      logger.warn('Refresh token reuse detected; revoked entire token family', {
        userId: existing.userId,
        tokenFamily: existing.tokenFamily,
      })
      throw new AppError(
        401,
        'REFRESH_TOKEN_REUSE_DETECTED',
        'Session security alert: refresh token reuse detected. Please sign in again.',
      )
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      await this.prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date() },
      })
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh session expired.')
    }

    if (existing.user.accountStatus !== AccountStatus.ACTIVE) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'Account is not active.')
    }

    const nextRawToken = this.generateRawToken()
    const nextTokenHash = this.hashToken(nextRawToken)
    const nextExpiresAt = new Date(Date.now() + this.refreshTtlMs)

    const rotated = await this.prisma.$transaction(async (tx) => {
      // Guard against concurrent rotation of the exact same refresh token
      const locked = await tx.refreshToken.updateMany({
        where: {
          id: existing.id,
          revokedAt: null,
          replacedByTokenId: null,
        },
        data: {
          revokedAt: new Date(),
        },
      })

      if (locked.count !== 1) {
        await tx.refreshToken.updateMany({
          where: { tokenFamily: existing.tokenFamily, revokedAt: null },
          data: { revokedAt: new Date() },
        })
        throw new AppError(
          401,
          'REFRESH_TOKEN_REUSE_DETECTED',
          'Session security alert: refresh token reuse detected. Please sign in again.',
        )
      }

      const nextToken = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: nextTokenHash,
          tokenFamily: existing.tokenFamily,
          expiresAt: nextExpiresAt,
          userAgent: meta.userAgent?.slice(0, 512),
          ipAddress: meta.ipAddress?.slice(0, 64),
        },
      })

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { replacedByTokenId: nextToken.id },
      })

      return nextToken
    })

    return {
      rawRefreshToken: nextRawToken,
      tokenId: rotated.id,
      user: existing.user,
    }
  }

  async revokeByRawToken(rawRefreshToken: string): Promise<void> {
    const tokenHash = this.hashToken(rawRefreshToken)
    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    })
  }

  async revokeAllUserSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
  }

  async purgeExpiredTokens(): Promise<number> {
    const result = await this.prisma.refreshToken.deleteMany({
      where: {
        expiresAt: { lt: new Date() },
      },
    })
    return result.count
  }
}
