import crypto from 'node:crypto'
import type { AppEnv } from '../../config/env.js'

const QR_PREFIX = 'pq1.'

export interface GeneratedQrCredential {
  rawToken: string
  tokenHash: string
  tokenEncrypted: string
}

/**
 * Cryptographic QR booking access credential service.
 * - Uses 32-byte CSPRNG tokens (never sequential IDs, zero customer PII in payload).
 * - Stores HMAC-SHA256 hash for constant-time verification lookup.
 * - Stores AES-256-GCM encrypted copy strictly while credential is ACTIVE so only the
 *   authenticated customer can view their QR code; cleared immediately on use/revocation.
 */
export class QrCredentialService {
  private readonly hmacSecret: string
  private readonly encryptionKey: Buffer

  constructor(config: AppEnv) {
    this.hmacSecret = config.QR_TOKEN_SECRET ?? config.OTP_HASH_SECRET
    this.encryptionKey = crypto
      .createHash('sha256')
      .update(`parqorbit-qr-aes:${this.hmacSecret}`)
      .digest()
  }

  generate(): GeneratedQrCredential {
    const rawToken = `${QR_PREFIX}${crypto.randomBytes(32).toString('base64url')}`
    const tokenHash = this.hashToken(rawToken)
    const tokenEncrypted = this.encryptToken(rawToken)
    return { rawToken, tokenHash, tokenEncrypted }
  }

  hashToken(rawToken: string): string {
    return crypto
      .createHmac('sha256', this.hmacSecret)
      .update(rawToken.trim())
      .digest('hex')
  }

  hashesEqual(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8')
    const bufB = Buffer.from(b, 'utf8')
    if (bufA.length !== bufB.length) return false
    return crypto.timingSafeEqual(bufA, bufB)
  }

  encryptToken(rawToken: string): string {
    const iv = crypto.randomBytes(12)
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv)
    const encrypted = Buffer.concat([cipher.update(rawToken, 'utf8'), cipher.final()])
    const tag = cipher.getAuthTag()
    return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`
  }

  decryptToken(payload: string): string | null {
    try {
      const [ivB64, tagB64, dataB64] = payload.split('.')
      if (!ivB64 || !tagB64 || !dataB64) return null
      const iv = Buffer.from(ivB64, 'base64url')
      const tag = Buffer.from(tagB64, 'base64url')
      const data = Buffer.from(dataB64, 'base64url')
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv)
      decipher.setAuthTag(tag)
      return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
    } catch {
      return null
    }
  }
}
