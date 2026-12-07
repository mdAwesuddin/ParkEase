export type Role = 'CUSTOMER' | 'OWNER' | 'ADMIN'

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED'

export type OwnerVerificationStatus =
  | 'INCOMPLETE'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'

export interface CustomerProfileDto {
  id: string
  displayName: string | null
  createdAt: string
  updatedAt: string
}

export interface OwnerProfileDto {
  id: string
  displayName: string | null
  businessName: string | null
  ownerVerificationStatus: OwnerVerificationStatus
  createdAt: string
  updatedAt: string
}

export interface AuthUser {
  id: string
  email: string
  emailVerified: boolean
  accountStatus: AccountStatus
  roles: Role[]
  customerProfile: CustomerProfileDto | null
  ownerProfile: OwnerProfileDto | null
  createdAt: string
  updatedAt: string
}

export interface ApiSuccessEnvelope<T> {
  success: true
  data: T
}

export interface ApiErrorEnvelope {
  success: false
  error: {
    code: string
    message: string
    details?: {
      retryAfterSeconds?: number
      remainingAttempts?: number
      issues?: Array<{ field: string; message: string }>
    }
  }
}

export interface RequestOtpResponse {
  message: string
  expiresInSeconds: number
  resendCooldownSeconds: number
}

export interface VerifyOtpResponse {
  accessToken: string
  expiresInSeconds: number
  activeRole: Role
  isNewUser: boolean
  user: AuthUser
}

export interface RefreshResponse {
  accessToken: string
  expiresInSeconds: number
  user: AuthUser
}

export interface AdminOverviewResponse {
  adminUserId: string
  roles: Role[]
  rbacVerified: boolean
  summary: {
    totalUsers: number
    pendingOwnerReviews: number
    pendingListingReviews?: number
    approvedListings?: number
    totalBookings?: number
    activeSessions?: number
    capturedPayments?: number
    pendingRefunds?: number
    reconciliationExceptions?: number
  }
}
