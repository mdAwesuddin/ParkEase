import {
  AccountStatus,
  DisputeReason,
  DisputeStatus,
  DocumentCategory,
  DocumentReviewStatus,
  OwnerVerificationStatus,
  ReportCategory,
  ReportStatus,
  ReportTargetType,
  ReviewStatus,
  RiskFlagStatus,
  RiskSeverity,
  RiskSignalType,
  Role,
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '@prisma/client'
import { z } from 'zod'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_RE.test(value)
}

export function formatPaiseInr(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0
  return `₹${(safe / 100).toFixed(2)}`
}

const dateFilter = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD.')
  .optional()

// ============================================================================
// OWNER PROFILE, VERIFICATION & DOCUMENT VALIDATORS
// ============================================================================

export const ownerProfileExtendedUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Display name is required.').max(120).optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    businessName: z.string().trim().min(1, 'Business name is required.').max(180).optional(),
    businessType: z.string().trim().max(80).nullable().optional(),
    businessEmail: z.string().trim().email('Invalid business email.').max(320).nullable().optional().or(z.literal('')),
    businessPhone: z.string().trim().max(32).nullable().optional(),
    addressLine1: z.string().trim().max(240).nullable().optional(),
    addressLine2: z.string().trim().max(240).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    state: z.string().trim().max(120).nullable().optional(),
    country: z.string().trim().max(100).nullable().optional(),
    postalCode: z.string().trim().max(24).nullable().optional(),
    businessRegistrationNumber: z.string().trim().max(120).nullable().optional(),
    submitForReview: z.boolean().optional(),
  })
  .strict()

export const uploadOwnerDocumentSchema = z.object({
  category: z.nativeEnum(DocumentCategory),
  label: z.string().trim().max(160).optional(),
  replacesDocumentId: z.string().uuid().optional(),
})

export const adminOwnersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  verificationStatus: z.nativeEnum(OwnerVerificationStatus).optional(),
  accountStatus: z.nativeEnum(AccountStatus).optional(),
  dateFrom: dateFilter,
  dateTo: dateFilter,
  sortBy: z.enum(['createdAt', 'businessName', 'submittedAt', 'lastActiveAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminVerificationQueueQuerySchema = z.object({
  status: z.enum(['PENDING_REVIEW', 'INFORMATION_REQUESTED', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ALL']).default('PENDING_REVIEW'),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminApproveOwnerSchema = z
  .object({
    note: z.string().trim().max(1000).optional(),
  })
  .strict()

export const adminReasonSchema = z
  .object({
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters.').max(1500),
  })
  .strict()

export const adminRequestInfoSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(5, 'Please provide clear instructions explaining what information is needed.')
      .max(1500),
  })
  .strict()

export const adminDocumentReviewSchema = z
  .object({
    reason: z.string().trim().min(5, 'Review reason is required.').max(1000).optional(),
    requestReplacement: z.boolean().optional(),
  })
  .strict()

// ============================================================================
// CUSTOMER MANAGEMENT VALIDATORS
// ============================================================================

export const adminCustomersQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  accountStatus: z.nativeEnum(AccountStatus).optional(),
  dateFrom: dateFilter,
  dateTo: dateFilter,
  sortBy: z.enum(['createdAt', 'lastActiveAt', 'email']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

// ============================================================================
// REVIEWS & MODERATION VALIDATORS
// ============================================================================

export const createReviewSchema = z
  .object({
    bookingId: z.string().uuid('Valid bookingId is required.'),
    rating: z.number().int().min(1, 'Rating must be between 1 and 5.').max(5, 'Rating must be between 1 and 5.'),
    title: z.string().trim().max(160).optional(),
    comment: z.string().trim().min(5, 'Review comment must be at least 5 characters.').max(2000),
  })
  .strict()

export const updateReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    title: z.string().trim().max(160).nullable().optional(),
    comment: z.string().trim().min(5).max(2000).optional(),
  })
  .strict()

export const listReviewsQuerySchema = z.object({
  listingId: z.string().uuid().optional(),
  mine: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const ownerReviewResponseSchema = z
  .object({
    body: z.string().trim().min(3, 'Response must be at least 3 characters.').max(1500),
  })
  .strict()

export const adminReviewsQuerySchema = z.object({
  status: z.nativeEnum(ReviewStatus).optional(),
  reportedOnly: z
    .union([z.boolean(), z.string()])
    .transform((v) => v === true || v === 'true')
    .optional(),
  listingId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminModerateReviewSchema = z
  .object({
    targetPart: z.enum(['REVIEW', 'OWNER_RESPONSE']).default('REVIEW'),
    status: z.nativeEnum(ReviewStatus),
    reason: z.string().trim().min(5, 'Moderation reason is required.').max(1000),
  })
  .strict()

// ============================================================================
// MARKETPLACE REPORTING VALIDATORS
// ============================================================================

export const createReportSchema = z
  .object({
    targetType: z.nativeEnum(ReportTargetType),
    targetId: z.string().uuid('Valid targetId is required.'),
    category: z.nativeEnum(ReportCategory),
    description: z.string().trim().max(2000).optional(),
  })
  .strict()

export const adminReportsQuerySchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  targetType: z.nativeEnum(ReportTargetType).optional(),
  category: z.nativeEnum(ReportCategory).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminResolveReportSchema = z
  .object({
    status: z.enum([
      ReportStatus.UNDER_REVIEW,
      ReportStatus.ESCALATED,
      ReportStatus.RESOLVED,
      ReportStatus.DISMISSED,
    ]),
    assignedAdminId: z.string().uuid().nullable().optional(),
    resolutionNote: z.string().trim().min(5, 'Action note must be at least 5 characters.').max(1500),
  })
  .strict()

// ============================================================================
// SUPPORT TICKETS VALIDATORS
// ============================================================================

export const createSupportTicketSchema = z
  .object({
    category: z.nativeEnum(SupportTicketCategory),
    priority: z.nativeEnum(SupportTicketPriority).default(SupportTicketPriority.MEDIUM),
    subject: z.string().trim().min(4, 'Subject is required.').max(200),
    description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(4000),
    bookingId: z.string().uuid().optional(),
  })
  .strict()

export const userSupportTicketsQuerySchema = z.object({
  status: z.nativeEnum(SupportTicketStatus).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const createTicketMessageSchema = z
  .object({
    body: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
  })
  .strict()

export const adminSupportTicketsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  creatorRole: z.nativeEnum(Role).optional(),
  category: z.nativeEnum(SupportTicketCategory).optional(),
  status: z.nativeEnum(SupportTicketStatus).optional(),
  priority: z.nativeEnum(SupportTicketPriority).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminAssignTicketSchema = z
  .object({
    assignedAdminId: z.string().uuid().nullable().optional(),
    priority: z.nativeEnum(SupportTicketPriority).optional(),
  })
  .strict()

export const adminReplyTicketSchema = z
  .object({
    body: z.string().trim().min(1, 'Reply body is required.').max(4000),
    isInternalNote: z.boolean().default(false),
    nextStatus: z
      .enum([
        SupportTicketStatus.IN_PROGRESS,
        SupportTicketStatus.WAITING_FOR_USER,
        SupportTicketStatus.WAITING_FOR_SUPPORT,
      ])
      .optional(),
  })
  .strict()

export const adminResolveTicketSchema = z
  .object({
    status: z.enum([SupportTicketStatus.RESOLVED, SupportTicketStatus.CLOSED, SupportTicketStatus.OPEN]),
    resolutionSummary: z.string().trim().min(5, 'Resolution summary is required.').max(2000),
  })
  .strict()

// ============================================================================
// BOOKING DISPUTES VALIDATORS
// ============================================================================

export const createBookingDisputeSchema = z
  .object({
    reason: z.nativeEnum(DisputeReason),
    description: z.string().trim().min(10, 'Dispute explanation must be at least 10 characters.').max(4000),
  })
  .strict()

export const userDisputesQuerySchema = z.object({
  status: z.nativeEnum(DisputeStatus).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminDisputesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.nativeEnum(DisputeStatus).optional(),
  reason: z.nativeEnum(DisputeReason).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminUpdateDisputeSchema = z
  .object({
    body: z.string().trim().min(1).max(4000),
    isInternalNote: z.boolean().default(false),
    nextStatus: z
      .enum([DisputeStatus.UNDER_REVIEW, DisputeStatus.WAITING_FOR_INFO])
      .optional(),
  })
  .strict()

export const adminResolveDisputeSchema = z
  .object({
    status: z.enum([DisputeStatus.RESOLVED, DisputeStatus.DISMISSED]),
    resolutionOutcome: z
      .enum([
        'NO_FINANCIAL_ADJUSTMENT',
        'REFUND_INITIATED',
        'OBLIGATION_UPHELD',
        'PARTIAL_REFUND_INITIATED',
        'DISMISSED',
      ])
      .default('NO_FINANCIAL_ADJUSTMENT'),
    resolutionSummary: z.string().trim().min(5, 'Resolution summary is required.').max(2000),
    triggerRefundPaymentId: z.string().uuid().optional(),
    refundAmountPaise: z.number().int().positive().optional(),
    refundIdempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict()

// ============================================================================
// AUDIT LOGS, RISK FLAGS & ADMIN ANALYTICS VALIDATORS
// ============================================================================

export const adminAuditLogsQuerySchema = z.object({
  action: z.string().trim().max(64).optional(),
  entityType: z.string().trim().max(48).optional(),
  entityId: z.string().trim().max(64).optional(),
  actorUserId: z.string().uuid().optional(),
  dateFrom: dateFilter,
  dateTo: dateFilter,
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(25),
})

export const adminRiskFlagsQuerySchema = z.object({
  status: z.nativeEnum(RiskFlagStatus).optional(),
  severity: z.nativeEnum(RiskSeverity).optional(),
  signalType: z.nativeEnum(RiskSignalType).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export const adminReviewRiskFlagSchema = z
  .object({
    status: z.enum([RiskFlagStatus.REVIEWED, RiskFlagStatus.ESCALATED, RiskFlagStatus.DISMISSED]),
    note: z.string().trim().min(5, 'Review note is required.').max(1500),
  })
  .strict()

export const adminOverviewQuerySchema = z.object({
  dateFrom: dateFilter,
  dateTo: dateFilter,
})

export function parseRequiredDocCategories(raw: string): DocumentCategory[] {
  if (!raw || !raw.trim()) return []
  const valid = new Set(Object.values(DocumentCategory))
  return raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s): s is DocumentCategory => valid.has(s as DocumentCategory))
}

export function formatDocumentSummary(doc: {
  id: string
  ownerId: string
  category: DocumentCategory
  label: string | null
  originalFileName: string
  mimeType: string
  fileSizeBytes: number
  reviewStatus: DocumentReviewStatus
  reviewReason: string | null
  reviewedAt: Date | null
  isActive: boolean
  replacedByDocumentId: string | null
  createdAt: Date
  reviewedBy?: { id: string; email: string } | null
}) {
  return {
    id: doc.id,
    ownerId: doc.ownerId,
    category: doc.category,
    label: doc.label,
    originalFileName: doc.originalFileName,
    mimeType: doc.mimeType,
    fileSizeBytes: doc.fileSizeBytes,
    reviewStatus: doc.reviewStatus,
    reviewReason: doc.reviewReason,
    reviewedByEmail: doc.reviewedBy?.email ?? null,
    reviewedAt: doc.reviewedAt?.toISOString() ?? null,
    isActive: doc.isActive,
    replacedByDocumentId: doc.replacedByDocumentId,
    createdAt: doc.createdAt.toISOString(),
  }
}
