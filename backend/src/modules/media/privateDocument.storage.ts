import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { AppError } from '../../utils/AppError.js'
import { assertSafeStorageKey } from './media.storage.js'

export interface StoredPrivateDocument {
  storageKey: string
  mimeType: string
  extension: string
  fileSizeBytes: number
}

/**
 * Document scanning integration point (malware / virus scanning).
 * Production cloud deployments can inject an ICAP/ClamAV/cloud scanner adapter.
 * No virus scanning is active in local development unless a real adapter is configured.
 */
export interface DocumentScannerAdapter {
  readonly scannerName: string
  scanBuffer(buffer: Buffer, mimeType: string): Promise<{ clean: boolean; detail?: string }>
}

export class NoopDocumentScanner implements DocumentScannerAdapter {
  public readonly scannerName = 'noop-deferred'

  async scanBuffer(): Promise<{ clean: boolean; detail?: string }> {
    return { clean: true, detail: 'Virus scanning is deferred in local development.' }
  }
}

/**
 * Private document storage abstraction.
 * Unlike public listing images (/uploads), private documents (owner KYC/business verification,
 * support attachments, dispute evidence) are NEVER exposed via express.static and must only
 * be read through authenticated, role- and ownership-checked API endpoints.
 */
export interface PrivateDocumentStorageProvider {
  savePrivateDocument(input: {
    namespace: 'owner-documents' | 'support-attachments' | 'dispute-evidence'
    ownerScopeId: string
    buffer: Buffer
    originalFileName: string
    claimedMimeType?: string
    maxBytes: number
  }): Promise<StoredPrivateDocument>
  readPrivateDocument(storageKey: string): Promise<Buffer>
  deletePrivateDocument(storageKey: string): Promise<void>
  getSignedDownloadUrl?(storageKey: string, expiresInSeconds?: number): Promise<string | null>
  getRootDir(): string
}

const SAFE_SCOPE_RE = /^[a-zA-Z0-9_-]+$/

export interface DetectedDocumentType {
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'
  extension: 'pdf' | 'jpg' | 'png' | 'webp'
}

/**
 * Inspects actual file magic bytes rather than trusting client-provided Content-Type headers.
 */
export function detectPrivateDocumentBinary(buffer: Buffer): DetectedDocumentType | null {
  if (buffer.length < 12) return null

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', extension: 'pdf' }
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' }
  }

  // WEBP: "RIFF....WEBP"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' }
  }

  return null
}

const ALLOWED_FILENAME_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp'])

export function sanitizeDocumentFileName(raw: string): string {
  const base = path.basename(raw || 'document').replace(/[^a-zA-Z0-9._ -]/g, '_')
  return base.slice(0, 200) || 'document'
}

export class LocalPrivateDiskStorageProvider implements PrivateDocumentStorageProvider {
  private readonly rootDir: string
  private readonly scanner: DocumentScannerAdapter

  constructor(rootDir: string, scanner: DocumentScannerAdapter = new NoopDocumentScanner()) {
    this.rootDir = path.resolve(rootDir)
    this.scanner = scanner
  }

  getRootDir(): string {
    return this.rootDir
  }

  async savePrivateDocument(input: {
    namespace: 'owner-documents' | 'support-attachments' | 'dispute-evidence'
    ownerScopeId: string
    buffer: Buffer
    originalFileName: string
    claimedMimeType?: string
    maxBytes: number
  }): Promise<StoredPrivateDocument> {
    if (!SAFE_SCOPE_RE.test(input.ownerScopeId)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Invalid document scope identifier.')
    }

    if (!input.buffer || input.buffer.length === 0) {
      throw new AppError(400, 'EMPTY_FILE', 'Uploaded file cannot be empty.')
    }

    if (input.buffer.length > input.maxBytes) {
      throw new AppError(
        400,
        'FILE_TOO_LARGE',
        `Document exceeds maximum allowed size of ${Math.round(input.maxBytes / (1024 * 1024))} MB.`,
      )
    }

    const rawExt = path.extname(input.originalFileName).toLowerCase().replace(/^\./, '')
    if (rawExt && !ALLOWED_FILENAME_EXTENSIONS.has(rawExt)) {
      throw new AppError(
        400,
        'UNSUPPORTED_MEDIA_TYPE',
        'Unsupported document extension. Allowed formats: PDF, JPEG, PNG, WEBP.',
      )
    }

    const detected = detectPrivateDocumentBinary(input.buffer)
    if (!detected) {
      throw new AppError(
        400,
        'INVALID_DOCUMENT_BINARY',
        'File signature does not match a valid PDF, JPEG, PNG, or WEBP document.',
      )
    }

    const scanResult = await this.scanner.scanBuffer(input.buffer, detected.mimeType)
    if (!scanResult.clean) {
      throw new AppError(
        400,
        'INVALID_DOCUMENT_BINARY',
        scanResult.detail || 'Document failed security scan.',
      )
    }

    const filename = `${crypto.randomUUID()}.${detected.extension}`
    const storageKey = assertSafeStorageKey(`${input.namespace}/${input.ownerScopeId}/${filename}`)
    const targetDir = path.resolve(this.rootDir, input.namespace, input.ownerScopeId)
    const targetPath = path.resolve(this.rootDir, storageKey)

    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Resolved storage path escapes private root.')
    }

    await fs.mkdir(targetDir, { recursive: true })
    await fs.writeFile(targetPath, input.buffer, { mode: 0o600 })

    return {
      storageKey,
      mimeType: detected.mimeType,
      extension: detected.extension,
      fileSizeBytes: input.buffer.length,
    }
  }

  async readPrivateDocument(storageKey: string): Promise<Buffer> {
    const safeKey = assertSafeStorageKey(storageKey)
    const targetPath = path.resolve(this.rootDir, safeKey)

    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Resolved storage path escapes private root.')
    }

    try {
      return await fs.readFile(targetPath)
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code
      if (code === 'ENOENT') {
        throw new AppError(404, 'NOT_FOUND', 'Stored document binary was not found.')
      }
      throw error
    }
  }

  async deletePrivateDocument(storageKey: string): Promise<void> {
    const safeKey = assertSafeStorageKey(storageKey)
    const targetPath = path.resolve(this.rootDir, safeKey)

    if (!targetPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Resolved storage path escapes private root.')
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

export interface S3PrivateDocumentStorageConfig {
  region: string
  bucket: string
  signedUrlTtlSeconds?: number
  endpoint?: string
  accessKeyId?: string
  secretAccessKey?: string
  forcePathStyle?: boolean
}

/**
 * Production S3-compatible private document storage provider.
 * Stores owner verification documents, support attachments, and dispute evidence
 * in a private bucket with server-side encryption (AES-256) and no public access.
 * Downloads require prior backend RBAC/ownership authorization before streaming
 * or issuing short-lived presigned URLs.
 */
export class S3PrivateDocumentStorageProvider implements PrivateDocumentStorageProvider {
  private readonly client: S3Client
  private readonly bucket: string
  private readonly signedUrlTtlSeconds: number
  private readonly scanner: DocumentScannerAdapter

  constructor(
    config: S3PrivateDocumentStorageConfig,
    scanner: DocumentScannerAdapter = new NoopDocumentScanner(),
    client?: S3Client,
  ) {
    if (!config.bucket || !config.region) {
      throw new Error('S3PrivateDocumentStorageProvider requires both bucket and region.')
    }
    this.bucket = config.bucket
    this.signedUrlTtlSeconds = config.signedUrlTtlSeconds ?? 180
    this.scanner = scanner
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

  async savePrivateDocument(input: {
    namespace: 'owner-documents' | 'support-attachments' | 'dispute-evidence'
    ownerScopeId: string
    buffer: Buffer
    originalFileName: string
    claimedMimeType?: string
    maxBytes: number
  }): Promise<StoredPrivateDocument> {
    if (!SAFE_SCOPE_RE.test(input.ownerScopeId)) {
      throw new AppError(400, 'INVALID_STORAGE_KEY', 'Invalid document scope identifier.')
    }
    if (!input.buffer || input.buffer.length === 0) {
      throw new AppError(400, 'EMPTY_FILE', 'Uploaded file cannot be empty.')
    }
    if (input.buffer.length > input.maxBytes) {
      throw new AppError(
        400,
        'FILE_TOO_LARGE',
        `Document exceeds maximum allowed size of ${Math.round(input.maxBytes / (1024 * 1024))} MB.`,
      )
    }

    const rawExt = path.extname(input.originalFileName).toLowerCase().replace(/^\./, '')
    if (rawExt && !ALLOWED_FILENAME_EXTENSIONS.has(rawExt)) {
      throw new AppError(
        400,
        'UNSUPPORTED_MEDIA_TYPE',
        'Unsupported document extension. Allowed formats: PDF, JPEG, PNG, WEBP.',
      )
    }

    const detected = detectPrivateDocumentBinary(input.buffer)
    if (!detected) {
      throw new AppError(
        400,
        'INVALID_DOCUMENT_BINARY',
        'File signature does not match a valid PDF, JPEG, PNG, or WEBP document.',
      )
    }

    const scanResult = await this.scanner.scanBuffer(input.buffer, detected.mimeType)
    if (!scanResult.clean) {
      throw new AppError(
        400,
        'INVALID_DOCUMENT_BINARY',
        scanResult.detail || 'Document failed security scan.',
      )
    }

    const filename = `${crypto.randomUUID()}.${detected.extension}`
    const storageKey = assertSafeStorageKey(`${input.namespace}/${input.ownerScopeId}/${filename}`)

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: input.buffer,
        ContentType: detected.mimeType,
        ServerSideEncryption: 'AES256',
        CacheControl: 'private, no-store, max-age=0',
      }),
    )

    return {
      storageKey,
      mimeType: detected.mimeType,
      extension: detected.extension,
      fileSizeBytes: input.buffer.length,
    }
  }

  async readPrivateDocument(storageKey: string): Promise<Buffer> {
    const safeKey = assertSafeStorageKey(storageKey)
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: safeKey,
        }),
      )
      if (!response.Body) {
        throw new AppError(404, 'NOT_FOUND', 'Stored document binary was not found.')
      }
      const bytes = await response.Body.transformToByteArray()
      return Buffer.from(bytes)
    } catch (error) {
      const name = (error as { name?: string })?.name
      if (name === 'NoSuchKey' || name === 'NotFound') {
        throw new AppError(404, 'NOT_FOUND', 'Stored document binary was not found.')
      }
      throw error
    }
  }

  async getSignedDownloadUrl(storageKey: string, expiresInSeconds?: number): Promise<string> {
    const safeKey = assertSafeStorageKey(storageKey)
    const ttl = Math.min(900, Math.max(30, expiresInSeconds ?? this.signedUrlTtlSeconds))
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
      { expiresIn: ttl },
    )
  }

  async deletePrivateDocument(storageKey: string): Promise<void> {
    const safeKey = assertSafeStorageKey(storageKey)
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
      }),
    )
  }
}
