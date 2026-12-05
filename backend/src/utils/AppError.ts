export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_OTP'
  | 'OTP_EXPIRED'
  | 'OTP_MAX_ATTEMPTS'
  | 'OTP_COOLDOWN'
  | 'EMAIL_DELIVERY_FAILED'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'TOKEN_EXPIRED'
  | 'INVALID_REFRESH_TOKEN'
  | 'REFRESH_TOKEN_REUSE_DETECTED'
  | 'CSRF_INVALID'
  | 'FORBIDDEN'
  | 'ACCOUNT_INACTIVE'
  | 'NOT_FOUND'
  | 'INVALID_AMENITY'
  | 'INVALID_STATUS_TRANSITION'
  | 'INCOMPLETE_LISTING'
  | 'LISTING_SUSPENDED'
  | 'LISTING_NOT_DELETABLE'
  | 'ALREADY_APPROVED'
  | 'ALREADY_SUSPENDED'
  | 'INVALID_STORAGE_KEY'
  | 'INVALID_LISTING_ID'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INVALID_IMAGE_BINARY'
  | 'EMPTY_FILE'
  | 'FILE_REQUIRED'
  | 'FILE_TOO_LARGE'
  | 'MAX_IMAGES_EXCEEDED'
  | 'UPLOAD_ERROR'
  | 'INTERNAL_ERROR'

export class AppError extends Error {
  public readonly statusCode: number
  public readonly code: ErrorCode
  public readonly details?: Record<string, unknown>

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}
