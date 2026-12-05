import crypto from 'node:crypto'
import type { Role } from '@prisma/client'
import jwt, { type SignOptions } from 'jsonwebtoken'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'

export interface AccessTokenPayload {
  sub: string
  roles: Role[]
  type: 'access'
  jti: string
}

export function parseDurationToSeconds(duration: string): number {
  const trimmed = duration.trim()
  const match = /^(\d+)([smhd])$/i.exec(trimmed)
  if (!match) {
    const numeric = Number(trimmed)
    return Number.isFinite(numeric) && numeric > 0 ? numeric : 900
  }
  const value = Number(match[1])
  const unit = match[2].toLowerCase()
  const multiplier: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400,
  }
  return value * multiplier[unit]
}

export class JwtService {
  private readonly accessSecret: string
  private readonly accessExpiresIn: string

  constructor(config: AppEnv) {
    this.accessSecret = config.JWT_ACCESS_SECRET
    this.accessExpiresIn = config.JWT_ACCESS_EXPIRES_IN
  }

  signAccessToken(userId: string, roles: Role[]): { token: string; expiresInSeconds: number } {
    const payload: AccessTokenPayload = {
      sub: userId,
      roles,
      type: 'access',
      jti: crypto.randomUUID(),
    }

    const options: SignOptions = {
      expiresIn: this.accessExpiresIn as SignOptions['expiresIn'],
      algorithm: 'HS256',
      issuer: 'parkease-api',
      audience: 'parkease-web',
    }

    const token = jwt.sign(payload, this.accessSecret, options)
    return {
      token,
      expiresInSeconds: parseDurationToSeconds(this.accessExpiresIn),
    }
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const decoded = jwt.verify(token, this.accessSecret, {
        algorithms: ['HS256'],
        issuer: 'parkease-api',
        audience: 'parkease-web',
      })

      if (
        typeof decoded !== 'object' ||
        decoded === null ||
        decoded.type !== 'access' ||
        typeof decoded.sub !== 'string' ||
        !Array.isArray(decoded.roles)
      ) {
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token.')
      }

      return decoded as AccessTokenPayload
    } catch (error) {
      if (error instanceof AppError) {
        throw error
      }
      if (error instanceof jwt.TokenExpiredError) {
        throw new AppError(401, 'TOKEN_EXPIRED', 'Access token expired.')
      }
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid access token.')
    }
  }
}
