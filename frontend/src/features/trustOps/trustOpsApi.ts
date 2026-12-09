import { authApi } from '@/features/auth/authApi'
import type { AccountStatus, ApiSuccessEnvelope, OwnerVerificationStatus } from '@/features/auth/authTypes'
import type {
  AdminAuditLogDto,
  AdminCustomerDetailDto,
  AdminCustomerRowDto,
  AdminOwnerDetailDto,
  AdminOwnersListResponseDto,
  AdminReportRowDto,
  BookingDisputeDetailDto,
  BookingDisputeRowDto,
  CustomerReviewDto,
  DisputeReason,
  DisputeStatus,
  OperationalRiskFlagDto,
  OwnerDocumentDto,
  PaginationDto,
  RatingSummaryDto,
  ReportCategory,
  ReportStatus,
  ReportTargetType,
  ReviewStatus,
  RiskFlagStatus,
  RiskSeverity,
  SupportTicketCategory,
  SupportTicketDetailDto,
  SupportTicketPriority,
  SupportTicketStatus,
  SupportTicketSummaryDto,
} from './trustOpsTypes'

export const trustOpsApi = authApi.injectEndpoints({
  endpoints: (builder) => ({
    // ===== OWNER SELF-SERVICE DOCUMENTS & REVIEWS =====
    listMyOwnerDocuments: builder.query<OwnerDocumentDto[], void>({
      query: () => '/owners/documents',
      transformResponse: (res: ApiSuccessEnvelope<{ documents: OwnerDocumentDto[] }>) =>
        res.data.documents,
      providesTags: ['OwnerDocuments'],
    }),

    uploadOwnerDocument: builder.mutation<OwnerDocumentDto, FormData>({
      query: (body) => ({
        url: '/owners/documents',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ document: OwnerDocumentDto }>) =>
        res.data.document,
      invalidatesTags: ['OwnerDocuments', 'OwnerProfile', 'AdminOwners'],
    }),

    listOwnerReviews: builder.query<
      { reviews: CustomerReviewDto[]; pagination: PaginationDto },
      { page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/owners/reviews${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{ reviews: CustomerReviewDto[]; pagination: PaginationDto }>,
      ) => res.data,
      providesTags: ['Reviews'],
    }),

    // ===== ADMIN OWNER MANAGEMENT & VERIFICATION =====
    listAdminOwners: builder.query<
      AdminOwnersListResponseDto,
      {
        search?: string
        verificationStatus?: OwnerVerificationStatus
        accountStatus?: AccountStatus
        dateFrom?: string
        dateTo?: string
        sortBy?: 'createdAt' | 'businessName' | 'submittedAt' | 'lastActiveAt'
        sortOrder?: 'asc' | 'desc'
        page?: number
        limit?: number
      } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.search) sp.set('search', params.search)
        if (params?.verificationStatus) sp.set('verificationStatus', params.verificationStatus)
        if (params?.accountStatus) sp.set('accountStatus', params.accountStatus)
        if (params?.dateFrom) sp.set('dateFrom', params.dateFrom)
        if (params?.dateTo) sp.set('dateTo', params.dateTo)
        if (params?.sortBy) sp.set('sortBy', params.sortBy)
        if (params?.sortOrder) sp.set('sortOrder', params.sortOrder)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/owners${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminOwnersListResponseDto>) => res.data,
      providesTags: ['AdminOwners'],
    }),

    listAdminVerificationQueue: builder.query<
      AdminOwnersListResponseDto,
      {
        status?: 'PENDING_REVIEW' | 'INFORMATION_REQUESTED' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'ALL'
        search?: string
        page?: number
        limit?: number
      } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.search) sp.set('search', params.search)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/owners/verification${qs ? `?${qs}` : ''}`
      },
      transformResponse: (res: ApiSuccessEnvelope<AdminOwnersListResponseDto>) => res.data,
      providesTags: ['AdminOwners'],
    }),

    getAdminOwnerDetail: builder.query<AdminOwnerDetailDto, string>({
      query: (ownerId) => `/admin/owners/${ownerId}`,
      transformResponse: (res: ApiSuccessEnvelope<{ owner: AdminOwnerDetailDto }>) =>
        res.data.owner,
      providesTags: ['AdminOwners'],
    }),

    adminApproveOwner: builder.mutation<unknown, { ownerId: string; note?: string }>({
      query: ({ ownerId, note }) => ({
        url: `/admin/owners/${ownerId}/approve`,
        method: 'POST',
        body: note ? { note } : {},
      }),
      invalidatesTags: ['AdminOwners', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminRejectOwner: builder.mutation<unknown, { ownerId: string; reason: string }>({
      query: ({ ownerId, reason }) => ({
        url: `/admin/owners/${ownerId}/reject`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminOwners', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminRequestOwnerInfo: builder.mutation<unknown, { ownerId: string; message: string }>({
      query: ({ ownerId, message }) => ({
        url: `/admin/owners/${ownerId}/request-information`,
        method: 'POST',
        body: { message },
      }),
      invalidatesTags: ['AdminOwners', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminSuspendOwner: builder.mutation<
      { operationalNotice: string | null },
      { ownerId: string; reason: string }
    >({
      query: ({ ownerId, reason }) => ({
        url: `/admin/owners/${ownerId}/suspend`,
        method: 'POST',
        body: { reason },
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ operationalNotice: string | null }>) =>
        res.data,
      invalidatesTags: ['AdminOwners', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminReactivateOwner: builder.mutation<unknown, { ownerId: string; reason: string }>({
      query: ({ ownerId, reason }) => ({
        url: `/admin/owners/${ownerId}/reactivate`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminOwners', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminApproveDocument: builder.mutation<unknown, { documentId: string; reason?: string }>({
      query: ({ documentId, reason }) => ({
        url: `/admin/owner-documents/${documentId}/approve`,
        method: 'POST',
        body: reason ? { reason } : {},
      }),
      invalidatesTags: ['AdminOwners', 'AdminAuditLogs'],
    }),

    adminRejectDocument: builder.mutation<
      unknown,
      { documentId: string; reason: string; requestReplacement?: boolean }
    >({
      query: ({ documentId, reason, requestReplacement }) => ({
        url: `/admin/owner-documents/${documentId}/reject`,
        method: 'POST',
        body: { reason, requestReplacement },
      }),
      invalidatesTags: ['AdminOwners', 'AdminAuditLogs'],
    }),

    // ===== ADMIN CUSTOMER MANAGEMENT =====
    listAdminCustomers: builder.query<
      {
        customers: AdminCustomerRowDto[]
        summary: { total: number; active: number; suspended: number }
        pagination: PaginationDto
      },
      { search?: string; accountStatus?: AccountStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.search) sp.set('search', params.search)
        if (params?.accountStatus) sp.set('accountStatus', params.accountStatus)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/customers${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          customers: AdminCustomerRowDto[]
          summary: { total: number; active: number; suspended: number }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminCustomers'],
    }),

    getAdminCustomerDetail: builder.query<AdminCustomerDetailDto, string>({
      query: (customerId) => `/admin/customers/${customerId}`,
      transformResponse: (res: ApiSuccessEnvelope<{ customer: AdminCustomerDetailDto }>) =>
        res.data.customer,
      providesTags: ['AdminCustomers'],
    }),

    adminSuspendCustomer: builder.mutation<unknown, { customerId: string; reason: string }>({
      query: ({ customerId, reason }) => ({
        url: `/admin/customers/${customerId}/suspend`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminCustomers', 'AdminOverview', 'AdminAuditLogs'],
    }),

    adminReactivateCustomer: builder.mutation<unknown, { customerId: string; reason: string }>({
      query: ({ customerId, reason }) => ({
        url: `/admin/customers/${customerId}/reactivate`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminCustomers', 'AdminOverview', 'AdminAuditLogs'],
    }),

    // ===== LISTING MODERATION EXTENSIONS =====
    adminRequestListingCorrections: builder.mutation<unknown, { id: string; reason: string }>({
      query: ({ id, reason }) => ({
        url: `/admin/parking-listings/${id}/request-corrections`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminListings', 'AdminAuditLogs'],
    }),

    adminReinstateListing: builder.mutation<unknown, { id: string; reason: string }>({
      query: ({ id, reason }) => ({
        url: `/admin/parking-listings/${id}/reinstate`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: ['AdminListings', 'AdminAuditLogs'],
    }),

    // ===== REVIEWS & MODERATION =====
    listPublicReviews: builder.query<
      { reviews: CustomerReviewDto[]; ratingSummary: RatingSummaryDto | null; pagination: PaginationDto },
      { listingId?: string; mine?: boolean; page?: number; limit?: number }
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params.listingId) sp.set('listingId', params.listingId)
        if (params.mine) sp.set('mine', 'true')
        if (params.page) sp.set('page', String(params.page))
        if (params.limit) sp.set('limit', String(params.limit))
        return `/reviews?${sp.toString()}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          reviews: CustomerReviewDto[]
          ratingSummary: RatingSummaryDto | null
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['Reviews'],
    }),

    createCustomerReview: builder.mutation<
      CustomerReviewDto,
      { bookingId: string; rating: number; title?: string; comment: string }
    >({
      query: (body) => ({
        url: '/reviews',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ review: CustomerReviewDto }>) =>
        res.data.review,
      invalidatesTags: ['Reviews', 'PublicListings', 'AdminReviews'],
    }),

    respondToReview: builder.mutation<unknown, { reviewId: string; body: string }>({
      query: ({ reviewId, body }) => ({
        url: `/reviews/${reviewId}/response`,
        method: 'POST',
        body: { body },
      }),
      invalidatesTags: ['Reviews', 'AdminReviews'],
    }),

    listAdminReviews: builder.query<
      {
        reviews: CustomerReviewDto[]
        summary: { pendingModeration: number; published: number; hiddenOrRejected: number; reported: number }
        pagination: PaginationDto
      },
      { status?: ReviewStatus; reportedOnly?: boolean; search?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.reportedOnly) sp.set('reportedOnly', 'true')
        if (params?.search) sp.set('search', params.search)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/reviews${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          reviews: CustomerReviewDto[]
          summary: { pendingModeration: number; published: number; hiddenOrRejected: number; reported: number }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminReviews'],
    }),

    adminModerateReview: builder.mutation<
      unknown,
      { reviewId: string; targetPart?: 'REVIEW' | 'OWNER_RESPONSE'; status: ReviewStatus; reason: string }
    >({
      query: ({ reviewId, ...body }) => ({
        url: `/admin/reviews/${reviewId}/moderate`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminReviews', 'Reviews', 'AdminAuditLogs', 'AdminOverview'],
    }),

    // ===== MARKETPLACE REPORTS =====
    submitMarketplaceReport: builder.mutation<
      unknown,
      { targetType: ReportTargetType; targetId: string; category: ReportCategory; description?: string }
    >({
      query: (body) => ({
        url: '/reports',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminReports', 'AdminOverview'],
    }),

    listAdminReports: builder.query<
      {
        reports: AdminReportRowDto[]
        summary: { new: number; underReview: number; escalated: number; resolvedOrDismissed: number }
        pagination: PaginationDto
      },
      { status?: ReportStatus; targetType?: ReportTargetType; search?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.targetType) sp.set('targetType', params.targetType)
        if (params?.search) sp.set('search', params.search)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/reports${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          reports: AdminReportRowDto[]
          summary: { new: number; underReview: number; escalated: number; resolvedOrDismissed: number }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminReports'],
    }),

    adminResolveReport: builder.mutation<
      unknown,
      { reportId: string; status: Exclude<ReportStatus, 'NEW'>; resolutionNote: string }
    >({
      query: ({ reportId, ...body }) => ({
        url: `/admin/reports/${reportId}/resolve`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminReports', 'AdminOverview', 'AdminAuditLogs'],
    }),

    // ===== SUPPORT TICKETS =====
    createSupportTicket: builder.mutation<
      SupportTicketSummaryDto,
      {
        category: SupportTicketCategory
        priority?: SupportTicketPriority
        subject: string
        description: string
        bookingId?: string
      }
    >({
      query: (body) => ({
        url: '/support/tickets',
        method: 'POST',
        body,
      }),
      transformResponse: (res: ApiSuccessEnvelope<{ ticket: SupportTicketSummaryDto }>) =>
        res.data.ticket,
      invalidatesTags: ['SupportTickets', 'AdminSupportTickets', 'AdminOverview'],
    }),

    listUserSupportTickets: builder.query<
      { tickets: SupportTicketSummaryDto[]; pagination: PaginationDto },
      { status?: SupportTicketStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/support/tickets${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{ tickets: SupportTicketSummaryDto[]; pagination: PaginationDto }>,
      ) => res.data,
      providesTags: ['SupportTickets'],
    }),

    getSupportTicketDetail: builder.query<SupportTicketDetailDto, string>({
      query: (ticketId) => `/support/tickets/${ticketId}`,
      transformResponse: (res: ApiSuccessEnvelope<{ ticket: SupportTicketDetailDto }>) =>
        res.data.ticket,
      providesTags: ['SupportTickets', 'AdminSupportTickets'],
    }),

    replyToSupportTicket: builder.mutation<unknown, { ticketId: string; body: string }>({
      query: ({ ticketId, body }) => ({
        url: `/support/tickets/${ticketId}/messages`,
        method: 'POST',
        body: { body },
      }),
      invalidatesTags: ['SupportTickets', 'AdminSupportTickets'],
    }),

    uploadSupportAttachment: builder.mutation<unknown, { ticketId: string; formData: FormData }>({
      query: ({ ticketId, formData }) => ({
        url: `/support/tickets/${ticketId}/attachments`,
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['SupportTickets', 'AdminSupportTickets'],
    }),

    listAdminSupportTickets: builder.query<
      {
        tickets: SupportTicketSummaryDto[]
        summary: { openOrInProgress: number; waitingForSupport: number; resolvedOrClosed: number }
        pagination: PaginationDto
      },
      {
        search?: string
        status?: SupportTicketStatus
        priority?: SupportTicketPriority
        category?: SupportTicketCategory
        page?: number
        limit?: number
      } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.search) sp.set('search', params.search)
        if (params?.status) sp.set('status', params.status)
        if (params?.priority) sp.set('priority', params.priority)
        if (params?.category) sp.set('category', params.category)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/support/tickets${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          tickets: SupportTicketSummaryDto[]
          summary: { openOrInProgress: number; waitingForSupport: number; resolvedOrClosed: number }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminSupportTickets'],
    }),

    adminAssignSupportTicket: builder.mutation<
      unknown,
      { ticketId: string; priority?: SupportTicketPriority }
    >({
      query: ({ ticketId, priority }) => ({
        url: `/admin/support/tickets/${ticketId}/assign`,
        method: 'POST',
        body: priority ? { priority } : {},
      }),
      invalidatesTags: ['AdminSupportTickets', 'AdminAuditLogs'],
    }),

    adminReplySupportTicket: builder.mutation<
      unknown,
      { ticketId: string; body: string; isInternalNote?: boolean }
    >({
      query: ({ ticketId, body, isInternalNote = false }) => ({
        url: `/admin/support/tickets/${ticketId}/reply`,
        method: 'POST',
        body: { body, isInternalNote },
      }),
      invalidatesTags: ['AdminSupportTickets', 'SupportTickets'],
    }),

    adminResolveSupportTicket: builder.mutation<
      unknown,
      { ticketId: string; status: 'RESOLVED' | 'CLOSED' | 'OPEN'; resolutionSummary: string }
    >({
      query: ({ ticketId, ...body }) => ({
        url: `/admin/support/tickets/${ticketId}/resolve`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminSupportTickets', 'SupportTickets', 'AdminOverview', 'AdminAuditLogs'],
    }),

    // ===== BOOKING DISPUTES =====
    createBookingDispute: builder.mutation<
      unknown,
      { bookingId: string; reason: DisputeReason; description: string }
    >({
      query: ({ bookingId, ...body }) => ({
        url: `/bookings/${bookingId}/disputes`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Disputes', 'AdminDisputes', 'AdminOverview'],
    }),

    listUserDisputes: builder.query<
      { disputes: BookingDisputeRowDto[]; pagination: PaginationDto },
      { status?: DisputeStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/disputes${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{ disputes: BookingDisputeRowDto[]; pagination: PaginationDto }>,
      ) => res.data,
      providesTags: ['Disputes'],
    }),

    listAdminDisputes: builder.query<
      {
        disputes: BookingDisputeRowDto[]
        summary: { open: number; underReview: number; resolvedOrDismissed: number }
        pagination: PaginationDto
      },
      { search?: string; status?: DisputeStatus; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.search) sp.set('search', params.search)
        if (params?.status) sp.set('status', params.status)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/disputes${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          disputes: BookingDisputeRowDto[]
          summary: { open: number; underReview: number; resolvedOrDismissed: number }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminDisputes'],
    }),

    getDisputeDetail: builder.query<BookingDisputeDetailDto, string>({
      query: (disputeId) => `/disputes/${disputeId}`,
      transformResponse: (res: ApiSuccessEnvelope<{ dispute: BookingDisputeDetailDto }>) =>
        res.data.dispute,
      providesTags: ['Disputes', 'AdminDisputes'],
    }),

    addDisputeMessage: builder.mutation<
      unknown,
      { disputeId: string; body: string; isInternalNote?: boolean }
    >({
      query: ({ disputeId, body, isInternalNote = false }) => ({
        url: `/disputes/${disputeId}/messages`,
        method: 'POST',
        body: { body, isInternalNote },
      }),
      invalidatesTags: ['Disputes', 'AdminDisputes'],
    }),

    uploadDisputeEvidence: builder.mutation<unknown, { disputeId: string; formData: FormData }>({
      query: ({ disputeId, formData }) => ({
        url: `/disputes/${disputeId}/evidence`,
        method: 'POST',
        body: formData,
      }),
      invalidatesTags: ['Disputes', 'AdminDisputes'],
    }),

    adminResolveDispute: builder.mutation<
      unknown,
      {
        disputeId: string
        status: 'RESOLVED' | 'DISMISSED'
        resolutionOutcome:
          | 'NO_FINANCIAL_ADJUSTMENT'
          | 'REFUND_INITIATED'
          | 'OBLIGATION_UPHELD'
          | 'PARTIAL_REFUND_INITIATED'
          | 'DISMISSED'
        resolutionSummary: string
        triggerRefundPaymentId?: string
        refundAmountPaise?: number
      }
    >({
      query: ({ disputeId, ...body }) => ({
        url: `/admin/disputes/${disputeId}/resolve`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminDisputes', 'Disputes', 'AdminPayments', 'AdminRefunds', 'AdminAuditLogs', 'AdminOverview'],
    }),

    // ===== AUDIT LOGS & RISK FLAGS =====
    listAdminAuditLogs: builder.query<
      { logs: AdminAuditLogDto[]; pagination: PaginationDto },
      { action?: string; entityType?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.action) sp.set('action', params.action)
        if (params?.entityType) sp.set('entityType', params.entityType)
        if (params?.dateFrom) sp.set('dateFrom', params.dateFrom)
        if (params?.dateTo) sp.set('dateTo', params.dateTo)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/audit-logs${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{ logs: AdminAuditLogDto[]; pagination: PaginationDto }>,
      ) => res.data,
      providesTags: ['AdminAuditLogs'],
    }),

    listAdminRiskFlags: builder.query<
      {
        flags: OperationalRiskFlagDto[]
        summary: {
          open: number
          escalated: number
          highSeverityActive: number
          thresholds: {
            cancellations30d: number
            failedPayments30d: number
            reports30d: number
            noShows30d: number
          }
        }
        pagination: PaginationDto
      },
      { status?: RiskFlagStatus; severity?: RiskSeverity; page?: number; limit?: number } | void
    >({
      query: (params) => {
        const sp = new URLSearchParams()
        if (params?.status) sp.set('status', params.status)
        if (params?.severity) sp.set('severity', params.severity)
        if (params?.page) sp.set('page', String(params.page))
        if (params?.limit) sp.set('limit', String(params.limit))
        const qs = sp.toString()
        return `/admin/operational-risk-flags${qs ? `?${qs}` : ''}`
      },
      transformResponse: (
        res: ApiSuccessEnvelope<{
          flags: OperationalRiskFlagDto[]
          summary: {
            open: number
            escalated: number
            highSeverityActive: number
            thresholds: {
              cancellations30d: number
              failedPayments30d: number
              reports30d: number
              noShows30d: number
            }
          }
          pagination: PaginationDto
        }>,
      ) => res.data,
      providesTags: ['AdminRiskFlags'],
    }),

    adminReviewRiskFlag: builder.mutation<
      unknown,
      { flagId: string; status: 'REVIEWED' | 'ESCALATED' | 'DISMISSED'; note: string }
    >({
      query: ({ flagId, ...body }) => ({
        url: `/admin/operational-risk-flags/${flagId}/review`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AdminRiskFlags', 'AdminOverview', 'AdminAuditLogs'],
    }),
  }),
})

export const {
  useListMyOwnerDocumentsQuery,
  useUploadOwnerDocumentMutation,
  useListOwnerReviewsQuery,
  useListAdminOwnersQuery,
  useListAdminVerificationQueueQuery,
  useGetAdminOwnerDetailQuery,
  useAdminApproveOwnerMutation,
  useAdminRejectOwnerMutation,
  useAdminRequestOwnerInfoMutation,
  useAdminSuspendOwnerMutation,
  useAdminReactivateOwnerMutation,
  useAdminApproveDocumentMutation,
  useAdminRejectDocumentMutation,
  useListAdminCustomersQuery,
  useGetAdminCustomerDetailQuery,
  useAdminSuspendCustomerMutation,
  useAdminReactivateCustomerMutation,
  useAdminRequestListingCorrectionsMutation,
  useAdminReinstateListingMutation,
  useListPublicReviewsQuery,
  useCreateCustomerReviewMutation,
  useRespondToReviewMutation,
  useListAdminReviewsQuery,
  useAdminModerateReviewMutation,
  useSubmitMarketplaceReportMutation,
  useListAdminReportsQuery,
  useAdminResolveReportMutation,
  useCreateSupportTicketMutation,
  useListUserSupportTicketsQuery,
  useGetSupportTicketDetailQuery,
  useReplyToSupportTicketMutation,
  useUploadSupportAttachmentMutation,
  useListAdminSupportTicketsQuery,
  useAdminAssignSupportTicketMutation,
  useAdminReplySupportTicketMutation,
  useAdminResolveSupportTicketMutation,
  useCreateBookingDisputeMutation,
  useListUserDisputesQuery,
  useListAdminDisputesQuery,
  useGetDisputeDetailQuery,
  useAddDisputeMessageMutation,
  useUploadDisputeEvidenceMutation,
  useAdminResolveDisputeMutation,
  useListAdminAuditLogsQuery,
  useListAdminRiskFlagsQuery,
  useAdminReviewRiskFlagMutation,
} = trustOpsApi
