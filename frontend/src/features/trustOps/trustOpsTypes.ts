import type { AccountStatus, OwnerVerificationStatus, Role } from '@/features/auth/authTypes'

export type DocumentCategory =
  | 'BUSINESS_REGISTRATION'
  | 'BUSINESS_LICENSE'
  | 'ADDRESS_PROOF'
  | 'IDENTITY_PROOF'
  | 'TAX_REGISTRATION'
  | 'OTHER'

export type DocumentReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REPLACEMENT_REQUESTED'
export type ReviewStatus = 'PENDING_MODERATION' | 'PUBLISHED' | 'HIDDEN' | 'REJECTED'
export type ReportTargetType = 'LISTING' | 'OWNER' | 'CUSTOMER' | 'REVIEW' | 'BOOKING'
export type ReportCategory =
  | 'INCORRECT_LISTING_INFO'
  | 'FRAUD_OR_SUSPICIOUS'
  | 'UNSAFE_LOCATION'
  | 'MISLEADING_PRICING'
  | 'ABUSIVE_BEHAVIOR'
  | 'FAKE_REVIEW'
  | 'SPAM'
  | 'OTHER'
export type ReportStatus = 'NEW' | 'UNDER_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'DISMISSED'
export type SupportTicketCategory =
  | 'BOOKING_ISSUE'
  | 'PAYMENT_ISSUE'
  | 'REFUND_ISSUE'
  | 'PARKING_LOCATION_ISSUE'
  | 'OWNER_ISSUE'
  | 'CUSTOMER_ISSUE'
  | 'VERIFICATION_ISSUE'
  | 'TECHNICAL_ISSUE'
  | 'OTHER'
export type SupportTicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'
export type SupportTicketStatus =
  | 'OPEN'
  | 'IN_PROGRESS'
  | 'WAITING_FOR_USER'
  | 'WAITING_FOR_SUPPORT'
  | 'RESOLVED'
  | 'CLOSED'
export type DisputeReason =
  | 'SPACE_UNAVAILABLE'
  | 'OWNER_DENIED_ACCESS'
  | 'CUSTOMER_NO_SHOW'
  | 'INCORRECT_DURATION'
  | 'OVERTIME_DISAGREEMENT'
  | 'INCORRECT_CHARGES'
  | 'UNRESOLVED_OBLIGATION'
  | 'REFUND_ISSUE'
  | 'CANCELLATION_DISAGREEMENT'
  | 'MISREPRESENTED_LISTING'
  | 'OTHER'
export type DisputeStatus = 'OPEN' | 'UNDER_REVIEW' | 'WAITING_FOR_INFO' | 'RESOLVED' | 'DISMISSED'
export type RiskSeverity = 'LOW' | 'MEDIUM' | 'HIGH'
export type RiskFlagStatus = 'OPEN' | 'REVIEWED' | 'ESCALATED' | 'DISMISSED'

export interface PaginationDto {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface OwnerDocumentDto {
  id: string
  ownerId: string
  category: DocumentCategory
  label: string | null
  originalFileName: string
  mimeType: string
  fileSizeBytes: number
  reviewStatus: DocumentReviewStatus
  reviewReason: string | null
  reviewedByEmail: string | null
  reviewedAt: string | null
  isActive: boolean
  replacedByDocumentId: string | null
  createdAt: string
}

export interface OwnerVerificationHistoryDto {
  id: string
  action: string
  previousStatus: OwnerVerificationStatus
  newStatus: OwnerVerificationStatus
  reason: string | null
  actorEmail: string | null
  createdAt: string
}

export interface AdminOwnerRowDto {
  ownerId: string
  email: string
  displayName: string | null
  phone: string | null
  businessName: string | null
  businessType: string | null
  city: string | null
  verificationStatus: OwnerVerificationStatus
  accountStatus: AccountStatus
  listingsCount: number
  bookingsCount: number
  activeDocumentsCount: number
  submittedAt: string | null
  lastActiveAt: string
  createdAt: string
}

export interface AdminOwnersListResponseDto {
  owners: AdminOwnerRowDto[]
  summary: {
    pendingReview: number
    informationRequested: number
    approved: number
    rejected: number
    suspended: number
  }
  pagination: PaginationDto
}

export interface AdminOwnerDetailDto {
  ownerId: string
  email: string
  emailVerified: boolean
  roles: Role[]
  accountStatus: AccountStatus
  suspendedAt: string | null
  suspensionReason: string | null
  lastActiveAt: string
  createdAt: string
  profile: {
    id: string
    displayName: string | null
    phone: string | null
    businessName: string | null
    businessType: string | null
    businessEmail: string | null
    businessPhone: string | null
    addressLine1: string | null
    addressLine2: string | null
    city: string | null
    state: string | null
    country: string | null
    postalCode: string | null
    businessRegistrationNumber: string | null
    verificationStatus: OwnerVerificationStatus
    submittedAt: string | null
    reviewedAt: string | null
    reviewedByEmail: string | null
    rejectionReason: string | null
    informationRequestMessage: string | null
  } | null
  requiredDocumentCategories: DocumentCategory[]
  documents: OwnerDocumentDto[]
  reviewHistory: OwnerVerificationHistoryDto[]
  accountActions: Array<{
    id: string
    actionType: string
    previousStatus: AccountStatus
    newStatus: AccountStatus
    reason: string
    actorEmail: string | null
    createdAt: string
  }>
  marketplace: {
    listings: Array<{
      id: string
      title: string
      city: string
      status: string
      bookingsCount: number
      reviewCount: number
      averageRating: number | null
      createdAt: string
    }>
    listingsByStatus: {
      approved: number
      pending: number
      rejected: number
      suspended: number
      draft: number
    }
    totalBookings: number
    completedSessions: number
    activeFutureConfirmedBookings: number
    obligationsCount: number
    outstandingObligationsFormatted: string
    grossEarningsFormatted: string
    netEarningsFormatted: string
    settlementsCount: number
    recentSettlements: Array<{
      id: string
      internalSettlementRef: string
      amountFormatted: string
      transferStatus: string
      settlementStatus: string
      createdAt: string
    }>
  }
}

export interface AdminCustomerRowDto {
  customerId: string
  email: string
  displayName: string | null
  phone: string | null
  accountStatus: AccountStatus
  bookingsCount: number
  completedBookingsCount: number
  cancelledBookingsCount: number
  reportsCount: number
  lastActiveAt: string
  createdAt: string
}

export interface AdminCustomerDetailDto {
  customerId: string
  email: string
  displayName: string | null
  phone: string | null
  accountStatus: AccountStatus
  suspendedAt: string | null
  suspensionReason: string | null
  lastActiveAt: string
  createdAt: string
  paymentSummary: {
    capturedCount: number
    capturedTotalFormatted: string
    refundedCount: number
    refundedTotalFormatted: string
  }
  bookings: Array<{
    id: string
    bookingReference: string
    listingTitle: string
    status: string
    paymentStatus: string
    totalFormatted: string
    cancellationReason: string | null
    createdAt: string
  }>
  supportTickets: Array<{
    id: string
    ticketReference: string
    subject: string
    category: SupportTicketCategory
    status: SupportTicketStatus
    priority: SupportTicketPriority
    createdAt: string
  }>
  disputes: Array<{
    id: string
    disputeReference: string
    bookingReference: string
    reason: DisputeReason
    status: DisputeStatus
    createdAt: string
  }>
  reportsAgainst: Array<{
    id: string
    category: ReportCategory
    status: ReportStatus
    description: string | null
    createdAt: string
  }>
  accountActions: Array<{
    id: string
    actionType: string
    previousStatus: AccountStatus
    newStatus: AccountStatus
    reason: string
    actorEmail: string | null
    createdAt: string
  }>
}

export interface CustomerReviewDto {
  id: string
  bookingId: string
  bookingReference: string | null
  listingId: string
  listingTitle: string | null
  listingCity: string | null
  rating: number
  title: string | null
  comment: string
  status: ReviewStatus
  authorName: string
  customerEmail?: string | null
  moderationReason?: string | null
  reportsCount?: number
  ownerResponse: {
    id: string
    body: string
    status: ReviewStatus
    moderationReason?: string | null
    createdAt: string
  } | null
  editedAt: string | null
  createdAt: string
}

export interface RatingSummaryDto {
  reviewCount: number
  averageRating: number | null
  distribution: Record<1 | 2 | 3 | 4 | 5, number>
}

export interface AdminReportRowDto {
  id: string
  targetType: ReportTargetType
  targetId: string
  category: ReportCategory
  description: string | null
  status: ReportStatus
  reporterEmail: string
  reportedUserId: string | null
  reportedUserEmail: string | null
  reportedUserStatus: AccountStatus | null
  listingId: string | null
  listingTitle: string | null
  bookingReference: string | null
  reviewId: string | null
  reviewSnippet: string | null
  assignedAdminEmail: string | null
  resolutionNote: string | null
  resolvedByEmail: string | null
  resolvedAt: string | null
  createdAt: string
}

export interface SupportTicketSummaryDto {
  id: string
  ticketReference: string
  creatorEmail?: string
  creatorRole?: Role
  assignedAdminEmail?: string | null
  bookingId?: string | null
  bookingReference: string | null
  category: SupportTicketCategory
  priority: SupportTicketPriority
  subject: string
  status: SupportTicketStatus
  messagesCount: number
  attachmentsCount: number
  resolutionSummary?: string | null
  createdAt: string
  updatedAt: string
}

export interface SupportTicketDetailDto {
  id: string
  ticketReference: string
  creatorUserId: string
  creatorEmail: string
  creatorRole: Role
  assignedAdminEmail: string | null
  bookingId: string | null
  bookingReference: string | null
  category: SupportTicketCategory
  priority: SupportTicketPriority
  subject: string
  description: string
  status: SupportTicketStatus
  resolutionSummary: string | null
  resolvedAt: string | null
  createdAt: string
  messages: Array<{
    id: string
    senderEmail: string
    senderRole: Role
    body: string
    isInternalNote: boolean
    createdAt: string
  }>
  attachments: Array<{
    id: string
    originalFileName: string
    mimeType: string
    fileSizeBytes: number
    createdAt: string
  }>
}

export interface BookingDisputeRowDto {
  id: string
  disputeReference: string
  bookingId: string
  bookingReference: string
  listingTitle: string
  customerEmail?: string
  ownerEmail?: string
  raisedByEmail?: string
  raisedByRole?: Role
  reason: DisputeReason
  status: DisputeStatus
  bookingStatus?: string
  paymentStatus?: string
  bookingAmountFormatted?: string
  resolutionSummary?: string | null
  resolutionOutcome?: string | null
  evidenceCount: number
  createdAt: string
}

export interface BookingDisputeDetailDto {
  id: string
  disputeReference: string
  reason: DisputeReason
  description: string
  status: DisputeStatus
  raisedByEmail: string
  raisedByRole: Role
  assignedAdminEmail: string | null
  resolutionSummary: string | null
  resolutionOutcome: string | null
  linkedRefundId: string | null
  resolvedByEmail: string | null
  resolvedAt: string | null
  createdAt: string
  booking: {
    id: string
    bookingReference: string
    status: string
    paymentStatus: string
    startTime: string
    endTime: string
    totalFormatted: string
    finalAmountFormatted: string | null
    customerEmail: string
    ownerEmail: string
    listingTitle: string
    parkingSession: {
      status: string
      checkedInAt: string
      checkedOutAt: string | null
      actualDurationMinutes: number | null
      overtimeMinutes: number
    } | null
    paymentObligation: {
      id: string
      status: string
      dueAmountFormatted: string
      paidAmountFormatted: string
    } | null
    payments: Array<{
      id: string
      attemptStatus: string
      amountPaise: number
      amountFormatted: string
      refundedAmountPaise: number
      refundedAmountFormatted: string
      refundablePaise: number
      razorpayOrderId: string | null
      razorpayPaymentId: string | null
      refunds: Array<{
        id: string
        internalRefundRef: string
        amountFormatted: string
        status: string
        reason: string
      }>
    }>
  }
  messages: Array<{
    id: string
    senderEmail: string
    senderRole: Role
    body: string
    isInternalNote: boolean
    createdAt: string
  }>
  evidence: Array<{
    id: string
    originalFileName: string
    mimeType: string
    fileSizeBytes: number
    caption: string | null
    uploaderEmail: string
    createdAt: string
  }>
  statusHistory: Array<{
    id: string
    previousStatus: DisputeStatus
    newStatus: DisputeStatus
    note: string | null
    actorEmail: string | null
    createdAt: string
  }>
}

export interface AdminAuditLogDto {
  id: string
  actorUserId: string | null
  actorEmail: string | null
  action: string
  entityType: string
  entityId: string
  correlationId: string | null
  reason: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  createdAt: string
}

export interface OperationalRiskFlagDto {
  id: string
  entityType: string
  entityId: string
  userId: string | null
  userEmail: string | null
  userAccountStatus: AccountStatus | null
  listingId: string | null
  listingTitle: string | null
  signalType: string
  severity: RiskSeverity
  status: RiskFlagStatus
  score: number
  summary: string
  reviewedByEmail: string | null
  reviewNote: string | null
  reviewedAt: string | null
  createdAt: string
}
