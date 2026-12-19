import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { AppError } from '../../utils/AppError.js'

export interface StoredMediaObject {
  storageKey: string
  publicUrl: string
  mimeType: string
  fileSizeBytes: number
}

/**
 * Storage provider abstraction so local disk storage in development can be replaced
 * cleanly by S3, Cloudflare R2, or Cloudinary in production without changing controllers.
 */
export interface MediaStorageProvider {
  saveListingImage(input: {
    listingId: string
    buffer: Buffer
    mimeType: string
    extension: string
  }): Promise<StoredMediaObject>
  deleteObject(storageKey: string): Promise<void>
  getRootDir(): string
}

const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]+$/
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp'])

export function assertSafeStorageKey(storageKey: string): string {
  const normalized = path.posix.normalize(storageKey).replace(/^\/+/, '')
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.includes('\\') ||
    normalized.startsWith('/')
  ) {
    throw new AppError(400, 'INVALID_STORAGE_KEY', 'Invalid media storage key.')
  }
  return normalized
}

export class LocalDiskStorageProvider implements MediaStorageProvider {
  private readonly rootDir: string
  private readonly publicPrefix: string

  constructor(rootDir: string, publicPrefix = '/uploads') {
    this.rootDir = path.resolve(rootDir)
    this.publicPrefix = publicPrefix.replace(/\/+$/, '')
  }

  getRootDir(): string {
    return this.rootDir
  }

  async saveListingImage(input: {
    listingId: string
    buffer: Buffer
    mimeType: string
    extension: string
  }): Promise<StoredMediaObject> {
    if (!SAFE_SEGMENT_RE.test(input.listingId)) {
      throw new AppError(400, 'INVALID_LISTING_ID', 'Invalid listing identifier for media upload.')
    }

    const cleanExt = input.extension.toLowerCase().replace(/^\./, '')
    if (!ALLOWED_EXTENSIONS.has(cleanExt)) {
      throw new AppError(400, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported image file extension.')
    }

    const filename = `${crypto.randomUUID()}.${cleanExt}`
    const storageKey = assertSafeStorageKey(`listings/${input.listingId}/${filename}`)
    const targetDir = path.resolve(this.rootDir, 'listings', input.listingId)
    const targetPath = path.resolve(this.rootDir, storageKey)

    // Defense-in-depth path traversal check
    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Resolved storage path escapes upload root.')
    }

    await fs.mkdir(targetDir, { recursive: true })
    await fs.writeFile(targetPath, input.buffer)

    return {
      storageKey,
      publicUrl: `${this.publicPrefix}/${storageKey}`,
      mimeType: input.mimeType,
      fileSizeBytes: input.buffer.length,
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    const safeKey = assertSafeStorageKey(storageKey)
    const targetPath = path.resolve(this.rootDir, safeKey)

    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Resolved storage path escapes upload root.')
    }

    try {
      await fs.unlink(targetPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      if (code !== 'ENOENT') {
        throw error
      }
    }
  }
}

export interface S3MediaStorageConfig {
  region: string
  bucket: string
  publicCdnUrl?: string
  endpoint?: string
  accessKeyId?: string
  secretAccessKey?: string
  forcePathStyle?: boolean
}

/**
 * Production S3-compatible object storage provider for public approved listing images.
 * Uses IAM task role credentials by default when static keys are omitted.
 */
export class S3MediaStorageProvider implements MediaStorageProvider {
  private readonly client: S3Client
  private readonly bucket: string
  private readonly region: string
  private readonly publicBaseUrl: string

  constructor(config: S3MediaStorageConfig, client?: S3Client) {
    if (!config.bucket || !config.region) {
      throw new Error('S3MediaStorageProvider requires both bucket and region.')
    }
    this.bucket = config.bucket
    this.region = config.region
    const cdn = config.publicCdnUrl?.trim().replace(/\/+$/, '')
    this.publicBaseUrl = cdn || `https://${this.bucket}.s3.${this.region}.amazonaws.com`
    this.client =
      client ??
      new S3Client({
        region: config.region,
        ...(config.endpoint ? { endpoint: config.endpoint } : {}),
        ...(config.forcePathStyle ? { forcePathStyle: true } : {}),
        ...(config.accessKeyId && config.secretAccessKey
          ? {
              credentials: {
                accessKeyId: config.accessKeyId,
                secretAccessKey: config.secretAccessKey,
              },
            }
          : {}),
      })
  }

  getRootDir(): string {
    return `s3://${this.bucket}`
  }

  async saveListingImage(input: {
    listingId: string
    buffer: Buffer
    mimeType: string
    extension: string
  }): Promise<StoredMediaObject> {
    if (!SAFE_SEGMENT_RE.test(input.listingId)) {
      throw new AppError(400, 'INVALID_LISTING_ID', 'Invalid listing identifier for media upload.')
    }

    const cleanExt = input.extension.toLowerCase().replace(/^\./, '')
    if (!ALLOWED_EXTENSIONS.has(cleanExt)) {
      throw new AppError(400, 'UNSUPPORTED_MEDIA_TYPE', 'Unsupported image file extension.')
    }

    const filename = `${crypto.randomUUID()}.${cleanExt}`
    const storageKey = assertSafeStorageKey(`listings/${input.listingId}/${filename}`)

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: input.buffer,
        ContentType: input.mimeType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    )

    return {
      storageKey,
      publicUrl: `${this.publicBaseUrl}/${storageKey}`,
      mimeType: input.mimeType,
      fileSizeBytes: input.buffer.length,
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    const safeKey = assertSafeStorageKey(storageKey)
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    )
  }
}
