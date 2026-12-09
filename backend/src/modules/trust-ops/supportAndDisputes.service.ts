import crypto from 'node:crypto'
import {
  DisputeStatus,
  Role,
  SupportTicketStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import {
  sanitizeDocumentFileName,
  type PrivateDocumentStorageProvider,
} from '../media/privateDocument.storage.js'
import type { RefundService } from '../payments/refund.service.js'
import type { RealtimeService } from '../realtime/socket.service.js'
import type { AdminAuditService } from './audit.service.js'
import {
  adminAssignTicketSchema,
  adminDisputesQuerySchema,
  adminReplyTicketSchema,
  adminResolveDisputeSchema,
  adminResolveTicketSchema,
  adminSupportTicketsQuerySchema,
  adminUpdateDisputeSchema,
  createBookingDisputeSchema,
  createSupportTicketSchema,
  formatPaiseInr,
  isUuid,
  userDisputesQuerySchema,
  userSupportTicketsQuerySchema,
} from './trustOps.validators.js'

type CreateTicketInput = z.infer<typeof createSupportTicketSchema>
type UserTicketsQuery = z.infer<typeof userSupportTicketsQuerySchema>
type AdminTicketsQuery = z.infer<typeof adminSupportTicketsQuerySchema>
type AdminAssignTicketInput = z.infer<typeof adminAssignTicketSchema>
type AdminReplyTicketInput = z.infer<typeof adminReplyTicketSchema>
type AdminResolveTicketInput = z.infer<typeof adminResolveTicketSchema>
type CreateDisputeInput = z.infer<typeof createBookingDisputeSchema>
type UserDisputesQuery = z.infer<typeof userDisputesQuerySchema>
type AdminDisputesQuery = z.infer<typeof adminDisputesQuerySchema>
type AdminUpdateDisputeInput = z.infer<typeof adminUpdateDisputeSchema>
type AdminResolveDisputeInput = z.infer<typeof adminResolveDisputeSchema>

function generateHumanRef(prefix: 'TKT' | 'DSP'): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `${prefix}-${datePart}-${rand}`
}

export class SupportAndDisputesService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly privateStorage: PrivateDocumentStorageProvider
  private readonly refundService: RefundService
  private readonly audit: AdminAuditService
  private readonly emailService: EmailService
  private readonly realtimeService: RealtimeService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    privateStorage: PrivateDocumentStorageProvider
    refundService: RefundService
    audit: AdminAuditService
    emailService: EmailService
    realtimeService: RealtimeService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.privateStorage = deps.privateStorage
    this.refundService = deps.refundService
    this.audit = deps.audit
    this.emailService = deps.emailService
    this.realtimeService = deps.realtimeService
  }

  private assertUuid(id: string, label: string): void {
    if (!isUuid(id)) {
      throw new AppError(404, 'NOT_FOUND', `${label} not found.`)
    }
  }

  // ==========================================================================
  // SUPPORT TICKETS (CUSTOMER, OWNER & ADMIN)
  // ==========================================================================

  async createSupportTicket(params: {
    userId: string
    creatorRole: Role
    input: CreateTicketInput
  }) {
    if (params.input.bookingId) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: params.input.bookingId },
        select: { id: true, customerId: true, listing: { select: { ownerId: true } } },
      })
      if (!booking) {
        throw new AppError(404, 'NOT_FOUND', 'Associated booking not found.')
      }
      const isParticipant =
        booking.customerId === params.userId || booking.listing.ownerId === params.userId
      if (!isParticipant) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only associate a support ticket with your own bookings.',
        )
      }
    }

    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
      select: { email: true },
    })

    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketReference: generateHumanRef('TKT'),
          creatorUserId: params.userId,
          creatorRole: params.creatorRole,
          bookingId: params.input.bookingId ?? null,
          category: params.input.category,
          priority: params.input.priority,
          subject: params.input.subject,
          description: params.input.description,
          status: SupportTicketStatus.OPEN,
        },
        include: {
          booking: { select: { bookingReference: true } },
        },
      })

      await tx.supportTicketMessage.create({
        data: {
          ticketId: created.id,
          senderUserId: params.userId,
          senderRole: params.creatorRole,
          body: params.input.description,
          isInternalNote: false,
        },
      })

      return created
    })

    if (user?.email) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: user.email,
        eventType: 'SUPPORT_TICKET_CREATED',
        details: {
          subject: `Support Ticket Created (${ticket.ticketReference})`,
          heading: 'We received your support request',
          summary: `Your ticket "${ticket.subject}" has been logged and assigned reference ${ticket.ticketReference}.`,
          reference: ticket.ticketReference,
          status: ticket.status,
        },
      })
    }

    if (this.config.ADMIN_ALERT_EMAIL) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: this.config.ADMIN_ALERT_EMAIL,
        eventType: 'ADMIN_NEW_SUPPORT_TICKET',
        details: {
          subject: `New Support Ticket (${ticket.ticketReference})`,
          heading: 'New support ticket requires attention',
          summary: `${params.creatorRole} opened "${ticket.subject}" (${ticket.category} / ${ticket.priority}).`,
          reference: ticket.ticketReference,
          status: ticket.status,
        },
      })
    }

    this.realtimeService.emitTrustOpsEvent({
      event: 'support.ticket.updated',
      userIds: [params.userId],
      notifyAdmins: true,
      payload: {
        entityType: 'SUPPORT_TICKET',
        entityId: ticket.id,
        reference: ticket.ticketReference,
        status: ticket.status,
        occurredAt: ticket.createdAt.toISOString(),
      },
    })

    return {
      ticket: {
        id: ticket.id,
        ticketReference: ticket.ticketReference,
        category: ticket.category,
        priority: ticket.priority,
        subject: ticket.subject,
        description: ticket.description,
        status: ticket.status,
        bookingId: ticket.bookingId,
        bookingReference: ticket.booking?.bookingReference ?? null,
        createdAt: ticket.createdAt.toISOString(),
      },
    }
  }

  async listUserSupportTickets(userId: string, query: UserTicketsQuery) {
    const where: Prisma.SupportTicketWhereInput = {
      creatorUserId: userId,
      ...(query.status ? { status: query.status } : {}),
    }
    const skip = (query.page - 1) * query.limit
    const [tickets, total] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        include: {
          booking: { select: { bookingReference: true } },
          _count: { select: { messages: { where: { isInternalNote: false } }, attachments: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.supportTicket.count({ where }),
    ])

    return {
      tickets: tickets.map((t) => ({
        id: t.id,
        ticketReference: t.ticketReference,
        category: t.category,
        priority: t.priority,
        subject: t.subject,
        status: t.status,
        bookingId: t.bookingId,
        bookingReference: t.booking?.bookingReference ?? null,
        messagesCount: t._count.messages,
        attachmentsCount: t._count.attachments,
        resolutionSummary: t.resolutionSummary,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getSupportTicketDetail(params: {
    ticketId: string
    actorUserId: string
    isAdmin: boolean
  }) {
    this.assertUuid(params.ticketId, 'Support ticket')
    const ticket = await this.prisma.supportTicket.findUnique({
      where: { id: params.ticketId },
      include: {
        creator: { select: { id: true, email: true } },
        assignedAdmin: { select: { id: true, email: true } },
        booking: { select: { id: true, bookingReference: true, status: true } },
        messages: {
          where: params.isAdmin ? undefined : { isInternalNote: false },
          include: { sender: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'asc' },
        },
        attachments: {
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!ticket) {
      throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')
    }
    if (!params.isAdmin && ticket.creatorUserId !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this support ticket.')
    }

    return {
      ticket: {
        id: ticket.id,
        ticketReference: ticket.ticketReference,
        creatorUserId: ticket.creatorUserId,
        creatorEmail: ticket.creator.email,
        creatorRole: ticket.creatorRole,
        assignedAdminId: ticket.assignedAdminId,
        assignedAdminEmail: ticket.assignedAdmin?.email ?? null,
        bookingId: ticket.bookingId,
        bookingReference: ticket.booking?.bookingReference ?? null,
        category: ticket.category,
        priority: ticket.priority,
        subject: ticket.subject,
        description: ticket.description,
        status: ticket.status,
        resolutionSummary: ticket.resolutionSummary,
        resolvedAt: ticket.resolvedAt?.toISOString() ?? null,
        createdAt: ticket.createdAt.toISOString(),
        updatedAt: ticket.updatedAt.toISOString(),
        messages: ticket.messages.map((m) => ({
          id: m.id,
          senderUserId: m.senderUserId,
          senderEmail: m.sender.email,
          senderRole: m.senderRole,
          body: m.body,
          // Strictly strip internal notes from non-admin viewers at DB query AND serialization layers
          isInternalNote: params.isAdmin ? m.isInternalNote : false,
          createdAt: m.createdAt.toISOString(),
        })),
        attachments: ticket.attachments.map((a) => ({
          id: a.id,
          originalFileName: a.originalFileName,
          mimeType: a.mimeType,
          fileSizeBytes: a.fileSizeBytes,
          createdAt: a.createdAt.toISOString(),
        })),
      },
    }
  }

  async addUserTicketMessage(params: {
    ticketId: string
    userId: string
    senderRole: Role
    body: string
  }) {
    this.assertUuid(params.ticketId, 'Support ticket')
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: params.ticketId } })
    if (!ticket) throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')
    if (ticket.creatorUserId !== params.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only reply to your own support tickets.')
    }
    if (ticket.status === SupportTicketStatus.CLOSED) {
      throw new AppError(409, 'TICKET_CLOSED', 'This support ticket is closed.')
    }

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicketMessage.create({
        data: {
          ticketId: ticket.id,
          senderUserId: params.userId,
          senderRole: params.senderRole,
          body: params.body,
          isInternalNote: false,
        },
      })
      await tx.supportTicket.update({
        where: { id: ticket.id },
        data: { status: SupportTicketStatus.WAITING_FOR_SUPPORT },
      })
      return created
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'support.ticket.updated',
      userIds: [ticket.creatorUserId],
      notifyAdmins: true,
      payload: {
        entityType: 'SUPPORT_TICKET',
        entityId: ticket.id,
        reference: ticket.ticketReference,
        status: SupportTicketStatus.WAITING_FOR_SUPPORT,
        occurredAt: message.createdAt.toISOString(),
      },
    })

    return {
      message: {
        id: message.id,
        body: message.body,
        senderRole: message.senderRole,
        createdAt: message.createdAt.toISOString(),
      },
    }
  }

  async uploadTicketAttachment(params: {
    ticketId: string
    actorUserId: string
    isAdmin: boolean
    file: { buffer: Buffer; originalname: string; mimetype: string }
  }) {
    this.assertUuid(params.ticketId, 'Support ticket')
    const ticket = await this.prisma.supportTicket.findUnique({ where: { id: params.ticketId } })
    if (!ticket) throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')
    if (!params.isAdmin && ticket.creatorUserId !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to upload attachments to this ticket.')
    }

    const stored = await this.privateStorage.savePrivateDocument({
      namespace: 'support-attachments',
      ownerScopeId: ticket.id,
      buffer: params.file.buffer,
      originalFileName: params.file.originalname,
      claimedMimeType: params.file.mimetype,
      maxBytes: this.config.MAX_PRIVATE_DOCUMENT_BYTES,
    })

    try {
      const attachment = await this.prisma.supportTicketAttachment.create({
        data: {
          ticketId: ticket.id,
          uploaderUserId: params.actorUserId,
          originalFileName: sanitizeDocumentFileName(params.file.originalname),
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
        },
      })

      return {
        attachment: {
          id: attachment.id,
          originalFileName: attachment.originalFileName,
          mimeType: attachment.mimeType,
          fileSizeBytes: attachment.fileSizeBytes,
          createdAt: attachment.createdAt.toISOString(),
        },
      }
    } catch (error) {
      await this.privateStorage.deletePrivateDocument(stored.storageKey)
      throw error
    }
  }

  async downloadTicketAttachment(params: {
    attachmentId: string
    actorUserId: string
    isAdmin: boolean
  }) {
    this.assertUuid(params.attachmentId, 'Support attachment')
    const att = await this.prisma.supportTicketAttachment.findUnique({
      where: { id: params.attachmentId },
      include: { ticket: { select: { creatorUserId: true } } },
    })
    if (!att) throw new AppError(404, 'NOT_FOUND', 'Support attachment not found.')
    if (!params.isAdmin && att.ticket.creatorUserId !== params.actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to access this attachment.')
    }

    const buffer = await this.privateStorage.readPrivateDocument(att.storageKey)
    return {
      buffer,
      mimeType: att.mimeType,
      originalFileName: att.originalFileName,
    }
  }

  async listAdminSupportTickets(query: AdminTicketsQuery) {
    const where: Prisma.SupportTicketWhereInput = {
      ...(query.creatorRole ? { creatorRole: query.creatorRole } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.search
        ? {
            OR: [
              { ticketReference: { contains: query.search, mode: 'insensitive' } },
              { subject: { contains: query.search, mode: 'insensitive' } },
              { creator: { email: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [tickets, total, openCount, waitingSupportCount, resolvedCount] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        include: {
          creator: { select: { id: true, email: true } },
          assignedAdmin: { select: { id: true, email: true } },
          booking: { select: { bookingReference: true } },
          _count: { select: { messages: true, attachments: true } },
        },
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.count({
        where: { status: { in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS] } },
      }),
      this.prisma.supportTicket.count({
        where: { status: SupportTicketStatus.WAITING_FOR_SUPPORT },
      }),
      this.prisma.supportTicket.count({
        where: { status: { in: [SupportTicketStatus.RESOLVED, SupportTicketStatus.CLOSED] } },
      }),
    ])

    return {
      tickets: tickets.map((t) => ({
        id: t.id,
        ticketReference: t.ticketReference,
        creatorEmail: t.creator.email,
        creatorRole: t.creatorRole,
        assignedAdminEmail: t.assignedAdmin?.email ?? null,
        bookingReference: t.booking?.bookingReference ?? null,
        category: t.category,
        priority: t.priority,
        subject: t.subject,
        status: t.status,
        messagesCount: t._count.messages,
        attachmentsCount: t._count.attachments,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      summary: {
        openOrInProgress: openCount,
        waitingForSupport: waitingSupportCount,
        resolvedOrClosed: resolvedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async assignSupportTicket(
    adminUserId: string,
    ticketId: string,
    input: AdminAssignTicketInput,
  ) {
    this.assertUuid(ticketId, 'Support ticket')
    const existing = await this.prisma.supportTicket.findUnique({ where: { id: ticketId } })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')

    const targetAdminId =
      input.assignedAdminId === undefined ? adminUserId : input.assignedAdminId

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          assignedAdminId: targetAdminId,
          priority: input.priority ?? existing.priority,
          status:
            existing.status === SupportTicketStatus.OPEN
              ? SupportTicketStatus.IN_PROGRESS
              : existing.status,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'SUPPORT_TICKET_ASSIGNED',
          entityType: 'SUPPORT_TICKET',
          entityId: ticketId,
          correlationId: existing.ticketReference,
          before: { assignedAdminId: existing.assignedAdminId, priority: existing.priority },
          after: { assignedAdminId: next.assignedAdminId, priority: next.priority },
        },
        tx,
      )
      return next
    })

    return {
      ticket: {
        id: updated.id,
        assignedAdminId: updated.assignedAdminId,
        priority: updated.priority,
        status: updated.status,
      },
    }
  }

  async adminReplySupportTicket(
    adminUserId: string,
    ticketId: string,
    input: AdminReplyTicketInput,
  ) {
    this.assertUuid(ticketId, 'Support ticket')
    const existing = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { creator: { select: { email: true } } },
    })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')

    const nextStatus = input.isInternalNote
      ? existing.status
      : (input.nextStatus ?? SupportTicketStatus.WAITING_FOR_USER)

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicketMessage.create({
        data: {
          ticketId: existing.id,
          senderUserId: adminUserId,
          senderRole: Role.ADMIN,
          body: input.body,
          isInternalNote: input.isInternalNote,
        },
      })

      if (!input.isInternalNote) {
        await tx.supportTicket.update({
          where: { id: existing.id },
          data: {
            assignedAdminId: existing.assignedAdminId ?? adminUserId,
            status: nextStatus,
          },
        })
      }
      return created
    })

    // Never email or push internal notes to the customer/owner!
    if (!input.isInternalNote) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: existing.creator.email,
        eventType: 'SUPPORT_TICKET_REPLY',
        details: {
          subject: `New Reply on Support Ticket ${existing.ticketReference}`,
          heading: 'Parqorbit Support replied to your ticket',
          summary: `There is a new response on "${existing.subject}". Sign in to your Parqorbit portal to view and reply.`,
          reference: existing.ticketReference,
          status: nextStatus,
        },
      })

      this.realtimeService.emitTrustOpsEvent({
        event: 'support.ticket.updated',
        userIds: [existing.creatorUserId],
        notifyAdmins: true,
        payload: {
          entityType: 'SUPPORT_TICKET',
          entityId: existing.id,
          reference: existing.ticketReference,
          status: nextStatus,
          occurredAt: message.createdAt.toISOString(),
        },
      })
    }

    return {
      message: {
        id: message.id,
        body: message.body,
        isInternalNote: message.isInternalNote,
        createdAt: message.createdAt.toISOString(),
      },
      ticketStatus: nextStatus,
    }
  }

  async resolveSupportTicket(
    adminUserId: string,
    ticketId: string,
    input: AdminResolveTicketInput,
  ) {
    this.assertUuid(ticketId, 'Support ticket')
    const existing = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      include: { creator: { select: { email: true } } },
    })
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Support ticket not found.')

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: input.status,
          resolutionSummary: input.resolutionSummary,
          resolvedAt:
            input.status === SupportTicketStatus.RESOLVED ||
            input.status === SupportTicketStatus.CLOSED
              ? now
              : null,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action:
            input.status === SupportTicketStatus.OPEN
              ? 'SUPPORT_TICKET_REOPENED'
              : 'SUPPORT_TICKET_RESOLVED',
          entityType: 'SUPPORT_TICKET',
          entityId: ticketId,
          correlationId: existing.ticketReference,
          reason: input.resolutionSummary,
          before: { status: existing.status },
          after: { status: next.status },
        },
        tx,
      )

      return next
    })

    await this.emailService.sendTrustOpsNotificationSafe({
      to: existing.creator.email,
      eventType: 'SUPPORT_TICKET_RESOLVED',
      details: {
        subject: `Support Ticket ${existing.ticketReference} Updated (${updated.status})`,
        heading: `Support ticket ${updated.status.toLowerCase()}`,
        summary: input.resolutionSummary,
        reference: existing.ticketReference,
        status: updated.status,
      },
    })

    this.realtimeService.emitTrustOpsEvent({
      event: 'support.ticket.updated',
      userIds: [existing.creatorUserId],
      notifyAdmins: true,
      payload: {
        entityType: 'SUPPORT_TICKET',
        entityId: existing.id,
        reference: existing.ticketReference,
        status: updated.status,
        occurredAt: now.toISOString(),
      },
    })

    return {
      ticket: {
        id: updated.id,
        status: updated.status,
        resolutionSummary: updated.resolutionSummary,
        resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      },
    }
  }

  // ==========================================================================
  // BOOKING DISPUTES (CUSTOMER, OWNER & ADMIN + PHASE 5 REFUND INTEGRATION)
  // ==========================================================================

  async createBookingDispute(params: {
    bookingId: string
    userId: string
    userRoles: Role[]
    input: CreateDisputeInput
  }) {
    this.assertUuid(params.bookingId, 'Booking')
    const booking = await this.prisma.booking.findUnique({
      where: { id: params.bookingId },
      include: {
        listing: { select: { id: true, title: true, ownerId: true, owner: { select: { email: true } } } },
        customer: { select: { id: true, email: true } },
      },
    })
    if (!booking) {
      throw new AppError(404, 'NOT_FOUND', 'Booking not found.')
    }

    const isCustomer = booking.customerId === params.userId
    const isOwner = booking.listing.ownerId === params.userId
    if (!isCustomer && !isOwner) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Only the booking customer or listing owner can raise a dispute for this booking.',
      )
    }

    const existingOpen = await this.prisma.bookingDispute.findFirst({
      where: {
        bookingId: booking.id,
        raisedByUserId: params.userId,
        status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.WAITING_FOR_INFO] },
      },
    })
    if (existingOpen) {
      throw new AppError(
        409,
        'DISPUTE_NOT_ELIGIBLE',
        `An active dispute (${existingOpen.disputeReference}) is already open for this booking.`,
      )
    }

    const raisedByRole = isCustomer ? Role.CUSTOMER : Role.OWNER
    const dispute = await this.prisma.$transaction(async (tx) => {
      const created = await tx.bookingDispute.create({
        data: {
          disputeReference: generateHumanRef('DSP'),
          bookingId: booking.id,
          raisedByUserId: params.userId,
          raisedByRole,
          reason: params.input.reason,
          description: params.input.description,
          status: DisputeStatus.OPEN,
        },
      })

      await tx.disputeMessage.create({
        data: {
          disputeId: created.id,
          senderUserId: params.userId,
          senderRole: raisedByRole,
          body: params.input.description,
          isInternalNote: false,
        },
      })

      await tx.disputeStatusHistory.create({
        data: {
          disputeId: created.id,
          actorUserId: params.userId,
          previousStatus: DisputeStatus.OPEN,
          newStatus: DisputeStatus.OPEN,
          note: 'Dispute opened.',
        },
      })

      return created
    })

    const notifyTargets = [booking.customer.email, booking.listing.owner.email]
    for (const email of notifyTargets) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: email,
        eventType: 'DISPUTE_CREATED',
        details: {
          subject: `Booking Dispute Opened (${dispute.disputeReference})`,
          heading: 'A booking dispute has been filed',
          summary: `Dispute ${dispute.disputeReference} was opened for booking ${booking.bookingReference} (${dispute.reason}).`,
          reference: dispute.disputeReference,
          status: dispute.status,
        },
      })
    }

    if (this.config.ADMIN_ALERT_EMAIL) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: this.config.ADMIN_ALERT_EMAIL,
        eventType: 'ADMIN_NEW_DISPUTE',
        details: {
          subject: `New Booking Dispute (${dispute.disputeReference})`,
          heading: 'Booking dispute awaits admin review',
          summary: `${raisedByRole} opened dispute ${dispute.disputeReference} for booking ${booking.bookingReference} (${dispute.reason}).`,
          reference: dispute.disputeReference,
          status: dispute.status,
        },
      })
    }

    this.realtimeService.emitTrustOpsEvent({
      event: 'dispute.updated',
      userIds: [booking.customerId, booking.listing.ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'BOOKING_DISPUTE',
        entityId: dispute.id,
        reference: dispute.disputeReference,
        status: dispute.status,
        occurredAt: dispute.createdAt.toISOString(),
      },
    })

    return {
      dispute: {
        id: dispute.id,
        disputeReference: dispute.disputeReference,
        bookingId: dispute.bookingId,
        bookingReference: booking.bookingReference,
        reason: dispute.reason,
        description: dispute.description,
        status: dispute.status,
        createdAt: dispute.createdAt.toISOString(),
      },
    }
  }

  async listUserDisputes(userId: string, query: UserDisputesQuery) {
    const where: Prisma.BookingDisputeWhereInput = {
      OR: [
        { raisedByUserId: userId },
        { booking: { customerId: userId } },
        { booking: { listing: { ownerId: userId } } },
      ],
      ...(query.status ? { status: query.status } : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [disputes, total] = await Promise.all([
      this.prisma.bookingDispute.findMany({
        where,
        include: {
          booking: {
            select: {
              id: true,
              bookingReference: true,
              status: true,
              listing: { select: { title: true } },
            },
          },
          _count: { select: { evidence: true, messages: { where: { isInternalNote: false } } } },
        },
        orderBy: { updatedAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.bookingDispute.count({ where }),
    ])

    return {
      disputes: disputes.map((d) => ({
        id: d.id,
        disputeReference: d.disputeReference,
        bookingId: d.bookingId,
        bookingReference: d.booking.bookingReference,
        listingTitle: d.booking.listing.title,
        reason: d.reason,
        status: d.status,
        resolutionSummary: d.resolutionSummary,
        resolutionOutcome: d.resolutionOutcome,
        evidenceCount: d._count.evidence,
        messagesCount: d._count.messages,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async listAdminDisputes(query: AdminDisputesQuery) {
    const where: Prisma.BookingDisputeWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.reason ? { reason: query.reason } : {}),
      ...(query.search
        ? {
            OR: [
              { disputeReference: { contains: query.search, mode: 'insensitive' } },
              { booking: { bookingReference: { contains: query.search, mode: 'insensitive' } } },
              { raisedBy: { email: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [disputes, total, openCount, reviewCount, resolvedCount] = await Promise.all([
      this.prisma.bookingDispute.findMany({
        where,
        include: {
          raisedBy: { select: { id: true, email: true } },
          booking: {
            select: {
              id: true,
              bookingReference: true,
              status: true,
              paymentStatus: true,
              totalAmountPaise: true,
              finalAmountPaise: true,
              customer: { select: { email: true } },
              listing: { select: { title: true, owner: { select: { email: true } } } },
            },
          },
          _count: { select: { evidence: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.bookingDispute.count({ where }),
      this.prisma.bookingDispute.count({ where: { status: DisputeStatus.OPEN } }),
      this.prisma.bookingDispute.count({
        where: { status: { in: [DisputeStatus.UNDER_REVIEW, DisputeStatus.WAITING_FOR_INFO] } },
      }),
      this.prisma.bookingDispute.count({
        where: { status: { in: [DisputeStatus.RESOLVED, DisputeStatus.DISMISSED] } },
      }),
    ])

    return {
      disputes: disputes.map((d) => ({
        id: d.id,
        disputeReference: d.disputeReference,
        bookingId: d.bookingId,
        bookingReference: d.booking.bookingReference,
        listingTitle: d.booking.listing.title,
        customerEmail: d.booking.customer.email,
        ownerEmail: d.booking.listing.owner.email,
        raisedByEmail: d.raisedBy.email,
        raisedByRole: d.raisedByRole,
        reason: d.reason,
        status: d.status,
        bookingStatus: d.booking.status,
        paymentStatus: d.booking.paymentStatus,
        bookingAmountFormatted: formatPaiseInr(
          d.booking.finalAmountPaise ?? d.booking.totalAmountPaise,
        ),
        evidenceCount: d._count.evidence,
        createdAt: d.createdAt.toISOString(),
      })),
      summary: {
        open: openCount,
        underReview: reviewCount,
        resolvedOrDismissed: resolvedCount,
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async getDisputeDetail(params: {
    disputeId: string
    actorUserId: string
    isAdmin: boolean
  }) {
    this.assertUuid(params.disputeId, 'Dispute')
    const dispute = await this.prisma.bookingDispute.findUnique({
      where: { id: params.disputeId },
      include: {
        raisedBy: { select: { id: true, email: true } },
        assignedAdmin: { select: { id: true, email: true } },
        resolvedBy: { select: { id: true, email: true } },
        booking: {
          include: {
            customer: { select: { id: true, email: true } },
            listing: {
              select: {
                id: true,
                title: true,
                city: true,
                ownerId: true,
                owner: { select: { id: true, email: true } },
              },
            },
            parkingSession: true,
            paymentRecords: {
              include: { refunds: true },
              orderBy: { createdAt: 'desc' },
            },
            paymentObligation: true,
          },
        },
        messages: {
          where: params.isAdmin ? undefined : { isInternalNote: false },
          include: { sender: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'asc' },
        },
        evidence: {
          include: { uploader: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
        },
        statusHistory: {
          include: { actor: { select: { id: true, email: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!dispute) throw new AppError(404, 'NOT_FOUND', 'Booking dispute not found.')

    const isParticipant =
      dispute.raisedByUserId === params.actorUserId ||
      dispute.booking.customerId === params.actorUserId ||
      dispute.booking.listing.ownerId === params.actorUserId

    if (!params.isAdmin && !isParticipant) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this dispute.')
    }

    return {
      dispute: {
        id: dispute.id,
        disputeReference: dispute.disputeReference,
        reason: dispute.reason,
        description: dispute.description,
        status: dispute.status,
        raisedByEmail: dispute.raisedBy.email,
        raisedByRole: dispute.raisedByRole,
        assignedAdminEmail: dispute.assignedAdmin?.email ?? null,
        resolutionSummary: dispute.resolutionSummary,
        resolutionOutcome: dispute.resolutionOutcome,
        linkedRefundId: dispute.linkedRefundId,
        resolvedByEmail: dispute.resolvedBy?.email ?? null,
        resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
        createdAt: dispute.createdAt.toISOString(),
        booking: {
          id: dispute.booking.id,
          bookingReference: dispute.booking.bookingReference,
          status: dispute.booking.status,
          paymentStatus: dispute.booking.paymentStatus,
          startTime: dispute.booking.startTime.toISOString(),
          endTime: dispute.booking.endTime.toISOString(),
          totalAmountPaise: dispute.booking.totalAmountPaise,
          totalFormatted: formatPaiseInr(dispute.booking.totalAmountPaise),
          finalAmountPaise: dispute.booking.finalAmountPaise,
          finalAmountFormatted:
            dispute.booking.finalAmountPaise !== null
              ? formatPaiseInr(dispute.booking.finalAmountPaise)
              : null,
          customerEmail: dispute.booking.customer.email,
          ownerEmail: dispute.booking.listing.owner.email,
          listingTitle: dispute.booking.listing.title,
          parkingSession: dispute.booking.parkingSession
            ? {
                status: dispute.booking.parkingSession.status,
                checkedInAt: dispute.booking.parkingSession.checkedInAt.toISOString(),
                checkedOutAt: dispute.booking.parkingSession.checkedOutAt?.toISOString() ?? null,
                actualDurationMinutes: dispute.booking.parkingSession.actualDurationMinutes,
                overtimeMinutes: dispute.booking.parkingSession.overtimeMinutes,
              }
            : null,
          paymentObligation: dispute.booking.paymentObligation
            ? {
                id: dispute.booking.paymentObligation.id,
                status: dispute.booking.paymentObligation.status,
                dueAmountFormatted: formatPaiseInr(dispute.booking.paymentObligation.dueAmountPaise),
                paidAmountFormatted: formatPaiseInr(dispute.booking.paymentObligation.paidAmountPaise),
              }
            : null,
          payments: dispute.booking.paymentRecords.map((p) => ({
            id: p.id,
            attemptStatus: p.attemptStatus,
            amountPaise: p.amountPaise,
            amountFormatted: formatPaiseInr(p.amountPaise),
            refundedAmountPaise: p.refundedAmountPaise,
            refundedAmountFormatted: formatPaiseInr(p.refundedAmountPaise),
            refundablePaise: Math.max(0, p.amountPaise - p.refundedAmountPaise),
            razorpayOrderId: p.razorpayOrderId,
            razorpayPaymentId: p.razorpayPaymentId,
            refunds: p.refunds.map((rf) => ({
              id: rf.id,
              internalRefundRef: rf.razorpayRefundId ?? rf.id,
              amountFormatted: formatPaiseInr(rf.amountPaise),
              status: rf.status,
              reason: rf.reason,
            })),
          })),
        },
        messages: dispute.messages.map((m) => ({
          id: m.id,
          senderEmail: m.sender.email,
          senderRole: m.senderRole,
          body: m.body,
          isInternalNote: params.isAdmin ? m.isInternalNote : false,
          createdAt: m.createdAt.toISOString(),
        })),
        evidence: dispute.evidence.map((e) => ({
          id: e.id,
          originalFileName: e.originalFileName,
          mimeType: e.mimeType,
          fileSizeBytes: e.fileSizeBytes,
          caption: e.caption,
          uploaderEmail: e.uploader.email,
          createdAt: e.createdAt.toISOString(),
        })),
        statusHistory: dispute.statusHistory.map((h) => ({
          id: h.id,
          previousStatus: h.previousStatus,
          newStatus: h.newStatus,
          note: h.note,
          actorEmail: h.actor?.email ?? null,
          createdAt: h.createdAt.toISOString(),
        })),
      },
    }
  }

  async uploadDisputeEvidence(params: {
    disputeId: string
    actorUserId: string
    isAdmin: boolean
    caption?: string
    file: { buffer: Buffer; originalname: string; mimetype: string }
  }) {
    this.assertUuid(params.disputeId, 'Dispute')
    const dispute = await this.prisma.bookingDispute.findUnique({
      where: { id: params.disputeId },
      include: {
        booking: { select: { customerId: true, listing: { select: { ownerId: true } } } },
      },
    })
    if (!dispute) throw new AppError(404, 'NOT_FOUND', 'Booking dispute not found.')

    const isParticipant =
      dispute.raisedByUserId === params.actorUserId ||
      dispute.booking.customerId === params.actorUserId ||
      dispute.booking.listing.ownerId === params.actorUserId
    if (!params.isAdmin && !isParticipant) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to upload evidence for this dispute.')
    }

    const stored = await this.privateStorage.savePrivateDocument({
      namespace: 'dispute-evidence',
      ownerScopeId: dispute.id,
      buffer: params.file.buffer,
      originalFileName: params.file.originalname,
      claimedMimeType: params.file.mimetype,
      maxBytes: this.config.MAX_PRIVATE_DOCUMENT_BYTES,
    })

    try {
      const evidence = await this.prisma.disputeEvidence.create({
        data: {
          disputeId: dispute.id,
          uploaderUserId: params.actorUserId,
          originalFileName: sanitizeDocumentFileName(params.file.originalname),
          storageKey: stored.storageKey,
          mimeType: stored.mimeType,
          fileSizeBytes: stored.fileSizeBytes,
          caption: params.caption?.trim() || null,
        },
      })
      return {
        evidence: {
          id: evidence.id,
          originalFileName: evidence.originalFileName,
          mimeType: evidence.mimeType,
          fileSizeBytes: evidence.fileSizeBytes,
          caption: evidence.caption,
          createdAt: evidence.createdAt.toISOString(),
        },
      }
    } catch (error) {
      await this.privateStorage.deletePrivateDocument(stored.storageKey)
      throw error
    }
  }

  async downloadDisputeEvidence(params: {
    evidenceId: string
    actorUserId: string
    isAdmin: boolean
  }) {
    this.assertUuid(params.evidenceId, 'Dispute evidence')
    const ev = await this.prisma.disputeEvidence.findUnique({
      where: { id: params.evidenceId },
      include: {
        dispute: {
          include: {
            booking: { select: { customerId: true, listing: { select: { ownerId: true } } } },
          },
        },
      },
    })
    if (!ev) throw new AppError(404, 'NOT_FOUND', 'Dispute evidence not found.')

    const isParticipant =
      ev.dispute.raisedByUserId === params.actorUserId ||
      ev.dispute.booking.customerId === params.actorUserId ||
      ev.dispute.booking.listing.ownerId === params.actorUserId
    if (!params.isAdmin && !isParticipant) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to access this dispute evidence.')
    }

    const buffer = await this.privateStorage.readPrivateDocument(ev.storageKey)
    return {
      buffer,
      mimeType: ev.mimeType,
      originalFileName: ev.originalFileName,
    }
  }

  async addDisputeMessage(params: {
    disputeId: string
    actorUserId: string
    senderRole: Role
    isAdmin: boolean
    input: AdminUpdateDisputeInput
  }) {
    this.assertUuid(params.disputeId, 'Dispute')
    const dispute = await this.prisma.bookingDispute.findUnique({
      where: { id: params.disputeId },
      include: {
        booking: { select: { customerId: true, listing: { select: { ownerId: true } } } },
      },
    })
    if (!dispute) throw new AppError(404, 'NOT_FOUND', 'Booking dispute not found.')

    const isParticipant =
      dispute.raisedByUserId === params.actorUserId ||
      dispute.booking.customerId === params.actorUserId ||
      dispute.booking.listing.ownerId === params.actorUserId
    if (!params.isAdmin && !isParticipant) {
      throw new AppError(403, 'FORBIDDEN', 'Not authorized to comment on this dispute.')
    }

    const isInternalNote = params.isAdmin ? params.input.isInternalNote : false
    const nextStatus =
      params.isAdmin && !isInternalNote && params.input.nextStatus
        ? params.input.nextStatus
        : dispute.status

    const msg = await this.prisma.$transaction(async (tx) => {
      const created = await tx.disputeMessage.create({
        data: {
          disputeId: dispute.id,
          senderUserId: params.actorUserId,
          senderRole: params.senderRole,
          body: params.input.body,
          isInternalNote,
        },
      })

      if (nextStatus !== dispute.status) {
        await tx.bookingDispute.update({
          where: { id: dispute.id },
          data: { status: nextStatus, assignedAdminId: dispute.assignedAdminId ?? params.actorUserId },
        })
        await tx.disputeStatusHistory.create({
          data: {
            disputeId: dispute.id,
            actorUserId: params.actorUserId,
            previousStatus: dispute.status,
            newStatus: nextStatus,
            note: 'Status updated during review.',
          },
        })
      }

      return created
    })

    if (!isInternalNote) {
      this.realtimeService.emitTrustOpsEvent({
        event: 'dispute.updated',
        userIds: [dispute.booking.customerId, dispute.booking.listing.ownerId],
        notifyAdmins: true,
        payload: {
          entityType: 'BOOKING_DISPUTE',
          entityId: dispute.id,
          reference: dispute.disputeReference,
          status: nextStatus,
          occurredAt: msg.createdAt.toISOString(),
        },
      })
    }

    return {
      message: {
        id: msg.id,
        body: msg.body,
        isInternalNote: msg.isInternalNote,
        createdAt: msg.createdAt.toISOString(),
      },
      disputeStatus: nextStatus,
    }
  }

  /**
   * Resolves or dismisses a booking dispute.
   * CRITICAL FINANCIAL SAFETY: Any refund action strictly delegates to Phase 5 RefundService
   * — never directly mutates PaymentRecord status or bypasses Razorpay provider verification!
   */
  async resolveBookingDispute(
    adminUserId: string,
    disputeId: string,
    input: AdminResolveDisputeInput,
  ) {
    this.assertUuid(disputeId, 'Dispute')
    const dispute = await this.prisma.bookingDispute.findUnique({
      where: { id: disputeId },
      include: {
        booking: {
          include: {
            customer: { select: { id: true, email: true } },
            listing: { select: { ownerId: true, owner: { select: { email: true } } } },
          },
        },
      },
    })
    if (!dispute) throw new AppError(404, 'NOT_FOUND', 'Booking dispute not found.')
    if (
      dispute.status === DisputeStatus.RESOLVED ||
      dispute.status === DisputeStatus.DISMISSED
    ) {
      throw new AppError(409, 'DISPUTE_ALREADY_CLOSED', 'This booking dispute is already closed.')
    }

    let linkedRefundId: string | null = null
    let refundResult: unknown = null

    if (input.triggerRefundPaymentId) {
      // Verify the payment belongs to THIS dispute's booking before delegating to Phase 5 RefundService
      const payment = await this.prisma.paymentRecord.findFirst({
        where: { id: input.triggerRefundPaymentId, bookingId: dispute.bookingId },
        select: { id: true },
      })
      if (!payment) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Selected payment record does not belong to this dispute booking.',
        )
      }

      const initiated = await this.refundService.initiateRefund({
        paymentRecordId: payment.id,
        actorUserId: adminUserId,
        actorRole: 'ADMIN',
        input: {
          amountPaise: input.refundAmountPaise,
          reason: `Dispute ${dispute.disputeReference}: ${input.resolutionSummary}`,
          reasonCategory: 'ADMIN_REFUND',
          speed: 'normal',
          idempotencyKey:
            input.refundIdempotencyKey ?? `dispute-${dispute.id}-${payment.id}`.slice(0, 120),
        },
      })
      linkedRefundId = initiated.refund.id
      refundResult = initiated.refund
    }

    const now = new Date()
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.bookingDispute.update({
        where: { id: disputeId },
        data: {
          status: input.status,
          resolutionSummary: input.resolutionSummary,
          resolutionOutcome: input.resolutionOutcome,
          linkedRefundId,
          resolvedByUserId: adminUserId,
          resolvedAt: now,
        },
      })

      await tx.disputeStatusHistory.create({
        data: {
          disputeId: dispute.id,
          actorUserId: adminUserId,
          previousStatus: dispute.status,
          newStatus: input.status,
          note: input.resolutionSummary,
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: input.status === DisputeStatus.RESOLVED ? 'DISPUTE_RESOLVED' : 'DISPUTE_DISMISSED',
          entityType: 'BOOKING_DISPUTE',
          entityId: dispute.id,
          correlationId: dispute.disputeReference,
          reason: input.resolutionSummary,
          before: { status: dispute.status },
          after: {
            status: next.status,
            resolutionOutcome: next.resolutionOutcome,
            linkedRefundId,
          },
        },
        tx,
      )

      return next
    })

    for (const email of [dispute.booking.customer.email, dispute.booking.listing.owner.email]) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: email,
        eventType: 'DISPUTE_RESOLVED',
        details: {
          subject: `Booking Dispute ${dispute.disputeReference} ${updated.status}`,
          heading: `Dispute ${updated.status.toLowerCase()}`,
          summary: input.resolutionSummary,
          reference: dispute.disputeReference,
          status: updated.status,
        },
      })
    }

    this.realtimeService.emitTrustOpsEvent({
      event: 'dispute.updated',
      userIds: [dispute.booking.customerId, dispute.booking.listing.ownerId],
      notifyAdmins: true,
      payload: {
        entityType: 'BOOKING_DISPUTE',
        entityId: dispute.id,
        reference: dispute.disputeReference,
        status: updated.status,
        occurredAt: now.toISOString(),
      },
    })

    return {
      dispute: {
        id: updated.id,
        status: updated.status,
        resolutionSummary: updated.resolutionSummary,
        resolutionOutcome: updated.resolutionOutcome,
        linkedRefundId: updated.linkedRefundId,
        resolvedAt: updated.resolvedAt?.toISOString() ?? null,
      },
      refund: refundResult,
    }
  }
}
