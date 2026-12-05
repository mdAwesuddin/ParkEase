import type { NextFunction, Request, RequestHandler, Response } from 'express'
import multer from 'multer'
import { AppError } from '../../utils/AppError.js'

export interface ValidatedImageBinary {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  extension: 'jpg' | 'png' | 'webp'
}

const ALLOWED_DECLARED_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])

/**
 * Inspects actual file header magic bytes so disguised HTML/SVG/scripts cannot bypass
 * MIME checks by forging Content-Type headers.
 */
export function detectImageMagicBytes(buffer: Buffer): ValidatedImageBinary | null {
  if (buffer.length < 12) return null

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

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: 'image/webp', extension: 'webp' }
  }

  return null
}

export function validateUploadedImageBuffer(
  buffer: Buffer,
  declaredMimeType: string,
  maxBytes: number,
): ValidatedImageBinary {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded image file is empty.')
  }

  if (buffer.length > maxBytes) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      `Image exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    )
  }

  const normalizedDeclared = declaredMimeType.trim().toLowerCase()
  if (!ALLOWED_DECLARED_MIMES.has(normalizedDeclared)) {
    throw new AppError(
      400,
      'UNSUPPORTED_MEDIA_TYPE',
      'Only JPEG, PNG, and WebP images are supported.',
    )
  }

  const detected = detectImageMagicBytes(buffer)
  if (!detected) {
    throw new AppError(
      400,
      'INVALID_IMAGE_BINARY',
      'File signature does not match a valid JPEG, PNG, or WebP image.',
    )
  }

  return detected
}

export function createImageUploadMiddleware(maxFileSizeBytes: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
  }).single('image')

  return function handleUpload(req: Request, res: Response, next: NextFunction): void {
    upload(req, res, (err: unknown) => {
      if (!err) {
        next()
        return
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          next(
            new AppError(
              400,
              'FILE_TOO_LARGE',
              `Image exceeds maximum allowed size of ${Math.round(maxFileSizeBytes / (1024 * 1024))} MB.`,
            ),
          )
          return
        }
        next(new AppError(400, 'UPLOAD_ERROR', err.message))
        return
      }
      next(err)
    })
  }
}
