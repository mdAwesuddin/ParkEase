export type Role = 'CUSTOMER' | 'OWNER' | 'ADMIN'

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED'

export type OwnerVerificationStatus =
  | 'INCOMPLETE'
  | 'PENDING_REVIEW'
  | 'INFORMATION_REQUESTED'
  | 'APPROVED'
  | 'REJECTED'

export interface CustomerProfileDto {
  id: string
  displayName: string | null
  phone?: string | null
  createdAt: string
  updatedAt: string
}

export interface OwnerProfileDto {
  id: string
  userId?: string
  displayName: string | null
  phone?: string | null
  businessName: string | null
  businessType?: string | null
  businessEmail?: string | null
  businessPhone?: string | null
  addressLine1?: string | null
  addressLine2?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  postalCode?: string | null
  businessRegistrationNumber?: string | null
  ownerVerificationStatus: OwnerVerificationStatus
  submittedAt?: string | null
  reviewedAt?: string | null
  rejectionReason?: string | null
  informationRequestMessage?: string | null
  accountStatus?: AccountStatus
  suspensionReason?: string | null
  requiredDocumentCategories?: string[]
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
  dateRange?: {
    dateFrom: string | null
    dateTo: string | null
  }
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
    customers?: {
      total: number
      newInRange: number
      active: number
      suspended: number
    }
    owners?: {
      total: number
      pendingVerification: number
      informationRequested: number
      approved: number
      rejected: number
      suspended: number
    }
    marketplace?: {
      totalListings: number
      pendingListings: number
      approvedListings: number
      rejectedListings: number
      suspendedListings: number
    }
    bookings?: {
      total: number
      confirmed: number
      activeSessions: number
      completed: number
      cancelled: number
      noShow: number
    }
    payments?: {
      capturedCount: number
      capturedTotalFormatted: string
      pendingCount: number
      failedCount: number
      outstandingObligationsCount: number
      outstandingObligationsFormatted: string
      pendingRefunds: number
      processedRefundsCount: number
      processedRefundsFormatted: string
    }
    trustAndOperations?: {
      openSupportTickets: number
      openDisputes: number
      unreviewedReports: number
      pendingReviewModeration: number
      unresolvedRiskFlags: number
    }
  }
}
