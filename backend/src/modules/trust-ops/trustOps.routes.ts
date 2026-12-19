import { Role } from '@prisma/client'
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import multer from 'multer'
import { z } from 'zod'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import type { AdminAuditService } from './audit.service.js'
import type { OwnerAndCustomerManagementService } from './ownerManagement.service.js'
import type { ReviewsAndReportsService } from './reviewsAndReports.service.js'
import type { OperationalRiskService } from './risk.service.js'
import type { SupportAndDisputesService } from './supportAndDisputes.service.js'
import {
  adminApproveOwnerSchema,
  adminAssignTicketSchema,
  adminAuditLogsQuerySchema,
  adminCustomersQuerySchema,
  adminDisputesQuerySchema,
  adminDocumentReviewSchema,
  adminModerateReviewSchema,
  adminOwnersQuerySchema,
  adminReasonSchema,
  adminReplyTicketSchema,
  adminReportsQuerySchema,
  adminRequestInfoSchema,
  adminResolveDisputeSchema,
  adminResolveReportSchema,
  adminResolveTicketSchema,
  adminReviewRiskFlagSchema,
  adminReviewsQuerySchema,
  adminRiskFlagsQuerySchema,
  adminSupportTicketsQuerySchema,
  adminUpdateDisputeSchema,
  adminVerificationQueueQuerySchema,
  createBookingDisputeSchema,
  createReportSchema,
  createReviewSchema,
  createSupportTicketSchema,
  createTicketMessageSchema,
  listReviewsQuerySchema,
  ownerReviewResponseSchema,
  updateReviewSchema,
  userDisputesQuerySchema,
  userSupportTicketsQuerySchema,
} from './trustOps.validators.js'

type AuthorizeFn = (...roles: Role[]) => RequestHandler

function createPrivateDocMulter(maxBytes: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxBytes,
      files: 1,
    },
  })
}

function handleSingleFileUpload(uploadMiddleware: RequestHandler): RequestHandler {
  return (req, res, next) => {
    uploadMiddleware(req, res, (err: unknown) => {
      if (!err) {
        next()
        return
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(400, 'FILE_TOO_LARGE', 'Uploaded file exceeds maximum allowed size.'))
        return
      }
      next(new AppError(400, 'UPLOAD_ERROR', 'Unable to process uploaded document.'))
    })
  }
}

function sendPrivateDownload(
  res: Response,
  file: { buffer: Buffer; mimeType: string; originalFileName: string },
  inlinePreview: boolean,
) {
  res.setHeader('Content-Type', file.mimeType)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  if (inlinePreview) {
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
  }
  const disposition = inlinePreview ? 'inline' : 'attachment'
  const safeName = file.originalFileName.replace(/["\\\r\n]/g, '_')
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`)
  res.status(200).send(file.buffer)
}

/**
 * Public + Customer + Owner Review Routes (/api/v1/reviews)
 */
export function createReviewsRouter(deps: {
  service: ReviewsAndReportsService
  authenticate: RequestHandler
  optionalAuthenticate?: RequestHandler
  authorize: AuthorizeFn
}): Router {
  const router = Router()

  router.get(
    '/',
    validateQuery(listReviewsQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof listReviewsQuerySchema>
        if (query.mine) {
          deps.authenticate(req, res, async (authErr?: unknown) => {
            if (authErr) {
              next(authErr)
              return
            }
            try {
              const data = await deps.service.listReviews(query, req.auth?.userId)
              res.status(200).json({ success: true, data })
            } catch (error) {
              next(error)
            }
          })
          return
        }
        const data = await deps.service.listReviews(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateBody(createReviewSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.service.createCustomerReview(
          req.auth!.userId,
          req.body as z.infer<typeof createReviewSchema>,
        )
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.patch(
    '/:reviewId',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER),
    validateBody(updateReviewSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.service.updateCustomerReview(
          req.auth!.userId,
          String(req.params.reviewId),
          req.body as z.infer<typeof updateReviewSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:reviewId/response',
    deps.authenticate,
    deps.authorize(Role.OWNER),
    validateBody(ownerReviewResponseSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { body } = req.body as z.infer<typeof ownerReviewResponseSchema>
        const data = await deps.service.respondToReview(
          req.auth!.userId,
          String(req.params.reviewId),
          body,
        )
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Authenticated Reporting Routes (/api/v1/reports)
 */
export function createReportsRouter(deps: {
  service: ReviewsAndReportsService
  authenticate: RequestHandler
  authorize: AuthorizeFn
  reportRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.post(
    '/',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER, Role.ADMIN),
    deps.reportRateLimiter,
    validateBody(createReportSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.service.submitReport(
          req.auth!.userId,
          req.body as z.infer<typeof createReportSchema>,
        )
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Customer & Owner Support Ticket Routes (/api/v1/support)
 */
export function createSupportRouter(deps: {
  service: SupportAndDisputesService
  authenticate: RequestHandler
  authorize: AuthorizeFn
  supportRateLimiter: RequestHandler
  maxDocumentBytes: number
}): Router {
  const router = Router()
  const upload = createPrivateDocMulter(deps.maxDocumentBytes)

  router.use(deps.authenticate, deps.authorize(Role.CUSTOMER, Role.OWNER, Role.ADMIN))

  router.post(
    '/tickets',
    deps.supportRateLimiter,
    validateBody(createSupportTicketSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const roles = req.auth!.roles
        const creatorRole = roles.includes(Role.OWNER) && !roles.includes(Role.CUSTOMER)
          ? Role.OWNER
          : roles.includes(Role.CUSTOMER)
            ? Role.CUSTOMER
            : Role.ADMIN
        const data = await deps.service.createSupportTicket({
          userId: req.auth!.userId,
          creatorRole,
          input: req.body as z.infer<typeof createSupportTicketSchema>,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/tickets',
    validateQuery(userSupportTicketsQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof userSupportTicketsQuerySchema>
        const data = await deps.service.listUserSupportTickets(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/tickets/:ticketId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.service.getSupportTicketDetail({
        ticketId: String(req.params.ticketId),
        actorUserId: req.auth!.userId,
        isAdmin: req.auth!.roles.includes(Role.ADMIN),
      })
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/tickets/:ticketId/messages',
    deps.supportRateLimiter,
    validateBody(createTicketMessageSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { body } = req.body as z.infer<typeof createTicketMessageSchema>
        const senderRole = req.auth!.roles.includes(Role.OWNER) && !req.auth!.roles.includes(Role.CUSTOMER)
          ? Role.OWNER
          : Role.CUSTOMER
        const data = await deps.service.addUserTicketMessage({
          ticketId: String(req.params.ticketId),
          userId: req.auth!.userId,
          senderRole,
          body,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/tickets/:ticketId/attachments',
    deps.supportRateLimiter,
    handleSingleFileUpload(upload.single('file')),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'FILE_REQUIRED', 'Please attach a document or image file.')
        }
        const data = await deps.service.uploadTicketAttachment({
          ticketId: String(req.params.ticketId),
          actorUserId: req.auth!.userId,
          isAdmin: req.auth!.roles.includes(Role.ADMIN),
          file: req.file,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/attachments/:attachmentId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await deps.service.downloadTicketAttachment({
        attachmentId: String(req.params.attachmentId),
        actorUserId: req.auth!.userId,
        isAdmin: req.auth!.roles.includes(Role.ADMIN),
      })
      sendPrivateDownload(res, file, req.query.preview === 'true')
    } catch (error) {
      next(error)
    }
  })

  return router
}

/**
 * Booking-Scoped Dispute Creation Sub-Router (/api/v1/bookings/:bookingId/disputes)
 */
export function createBookingDisputesSubRouter(deps: {
  service: SupportAndDisputesService
  authenticate: RequestHandler
  authorize: AuthorizeFn
  supportRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.post(
    '/:bookingId/disputes',
    deps.authenticate,
    deps.authorize(Role.CUSTOMER, Role.OWNER),
    deps.supportRateLimiter,
    validateBody(createBookingDisputeSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.service.createBookingDispute({
          bookingId: String(req.params.bookingId),
          userId: req.auth!.userId,
          userRoles: req.auth!.roles,
          input: req.body as z.infer<typeof createBookingDisputeSchema>,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Customer & Owner Disputes Routes (/api/v1/disputes)
 */
export function createDisputesRouter(deps: {
  service: SupportAndDisputesService
  authenticate: RequestHandler
  authorize: AuthorizeFn
  supportRateLimiter: RequestHandler
  maxDocumentBytes: number
}): Router {
  const router = Router()
  const upload = createPrivateDocMulter(deps.maxDocumentBytes)

  router.use(deps.authenticate, deps.authorize(Role.CUSTOMER, Role.OWNER, Role.ADMIN))

  router.get(
    '/',
    validateQuery(userDisputesQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof userDisputesQuerySchema>
        const data = await deps.service.listUserDisputes(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/:disputeId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.service.getDisputeDetail({
        disputeId: String(req.params.disputeId),
        actorUserId: req.auth!.userId,
        isAdmin: req.auth!.roles.includes(Role.ADMIN),
      })
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/:disputeId/messages',
    deps.supportRateLimiter,
    validateBody(adminUpdateDisputeSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isAdmin = req.auth!.roles.includes(Role.ADMIN)
        const senderRole = isAdmin
          ? Role.ADMIN
          : req.auth!.roles.includes(Role.OWNER) && !req.auth!.roles.includes(Role.CUSTOMER)
            ? Role.OWNER
            : Role.CUSTOMER
        const data = await deps.service.addDisputeMessage({
          disputeId: String(req.params.disputeId),
          actorUserId: req.auth!.userId,
          senderRole,
          isAdmin,
          input: req.body as z.infer<typeof adminUpdateDisputeSchema>,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/:disputeId/evidence',
    deps.supportRateLimiter,
    handleSingleFileUpload(upload.single('file')),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          throw new AppError(400, 'FILE_REQUIRED', 'Please attach an evidence document or image.')
        }
        const parsedCaption = z.string().trim().max(300).optional().safeParse(
          typeof req.body?.caption === 'string' && req.body.caption.trim() !== ''
            ? req.body.caption
            : undefined,
        )
        if (!parsedCaption.success) {
          throw new AppError(400, 'VALIDATION_ERROR', 'Caption must be 300 characters or fewer.')
        }
        const caption = parsedCaption.data
        const data = await deps.service.uploadDisputeEvidence({
          disputeId: String(req.params.disputeId),
          actorUserId: req.auth!.userId,
          isAdmin: req.auth!.roles.includes(Role.ADMIN),
          caption,
          file: req.file,
        })
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/evidence/:evidenceId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await deps.service.downloadDisputeEvidence({
        evidenceId: String(req.params.evidenceId),
        actorUserId: req.auth!.userId,
        isAdmin: req.auth!.roles.includes(Role.ADMIN),
      })
      sendPrivateDownload(res, file, req.query.preview === 'true')
    } catch (error) {
      next(error)
    }
  })

  return router
}

/**
 * Admin Trust & Operations Router (/api/v1/admin/...)
 */
export function createAdminTrustOpsRouter(deps: {
  ownerManagementService: OwnerAndCustomerManagementService
  reviewsAndReportsService: ReviewsAndReportsService
  supportAndDisputesService: SupportAndDisputesService
  auditService: AdminAuditService
  riskService: OperationalRiskService
  authenticate: RequestHandler
  authorize: AuthorizeFn
}): Router {
  const router = Router()
  router.use(deps.authenticate, deps.authorize(Role.ADMIN))

  // ----- Owner Management & Verification Queue -----
  router.get(
    '/owners',
    validateQuery(adminOwnersQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminOwnersQuerySchema>
        const data = await deps.ownerManagementService.listAdminOwners(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // IMPORTANT: /owners/verification MUST be mounted BEFORE /owners/:ownerId
  router.get(
    '/owners/verification',
    validateQuery(adminVerificationQueueQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminVerificationQueueQuerySchema>
        const data = await deps.ownerManagementService.listVerificationQueue(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/owners/:ownerId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.ownerManagementService.getAdminOwnerDetail(String(req.params.ownerId))
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.get(
    '/owners/:ownerId/verification',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.ownerManagementService.getAdminOwnerDetail(String(req.params.ownerId))
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owners/:ownerId/approve',
    validateBody(adminApproveOwnerSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { note } = req.body as z.infer<typeof adminApproveOwnerSchema>
        const data = await deps.ownerManagementService.approveOwner(
          req.auth!.userId,
          String(req.params.ownerId),
          note,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owners/:ownerId/reject',
    validateBody(adminReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminReasonSchema>
        const data = await deps.ownerManagementService.rejectOwner(
          req.auth!.userId,
          String(req.params.ownerId),
          reason,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owners/:ownerId/request-information',
    validateBody(adminRequestInfoSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { message } = req.body as z.infer<typeof adminRequestInfoSchema>
        const data = await deps.ownerManagementService.requestOwnerInformation(
          req.auth!.userId,
          String(req.params.ownerId),
          message,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owners/:ownerId/suspend',
    validateBody(adminReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminReasonSchema>
        const data = await deps.ownerManagementService.suspendUserAccount({
          adminUserId: req.auth!.userId,
          targetUserId: String(req.params.ownerId),
          targetRole: Role.OWNER,
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owners/:ownerId/reactivate',
    validateBody(adminReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminReasonSchema>
        const data = await deps.ownerManagementService.reactivateUserAccount({
          adminUserId: req.auth!.userId,
          targetUserId: String(req.params.ownerId),
          targetRole: Role.OWNER,
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Owner Document Review -----
  router.get('/owners/:ownerId/documents', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const documents = await deps.ownerManagementService.listOwnerDocuments(
        String(req.params.ownerId),
      )
      res.status(200).json({ success: true, data: { documents } })
    } catch (error) {
      next(error)
    }
  })

  router.get('/owner-documents/:documentId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await deps.ownerManagementService.downloadOwnerDocument({
        documentId: String(req.params.documentId),
        actorUserId: req.auth!.userId,
        isAdmin: true,
      })
      sendPrivateDownload(res, file, req.query.preview === 'true')
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/owner-documents/:documentId/approve',
    validateBody(adminDocumentReviewSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminDocumentReviewSchema>
        const data = await deps.ownerManagementService.reviewOwnerDocument({
          adminUserId: req.auth!.userId,
          documentId: String(req.params.documentId),
          decision: 'APPROVED',
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/owner-documents/:documentId/reject',
    validateBody(adminDocumentReviewSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason, requestReplacement } = req.body as z.infer<typeof adminDocumentReviewSchema>
        const data = await deps.ownerManagementService.reviewOwnerDocument({
          adminUserId: req.auth!.userId,
          documentId: String(req.params.documentId),
          decision: requestReplacement ? 'REPLACEMENT_REQUESTED' : 'REJECTED',
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Customer Management -----
  router.get(
    '/customers',
    validateQuery(adminCustomersQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminCustomersQuerySchema>
        const data = await deps.ownerManagementService.listAdminCustomers(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/customers/:customerId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.ownerManagementService.getAdminCustomerDetail(
        String(req.params.customerId),
      )
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/customers/:customerId/suspend',
    validateBody(adminReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminReasonSchema>
        const data = await deps.ownerManagementService.suspendUserAccount({
          adminUserId: req.auth!.userId,
          targetUserId: String(req.params.customerId),
          targetRole: Role.CUSTOMER,
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/customers/:customerId/reactivate',
    validateBody(adminReasonSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const { reason } = req.body as z.infer<typeof adminReasonSchema>
        const data = await deps.ownerManagementService.reactivateUserAccount({
          adminUserId: req.auth!.userId,
          targetUserId: String(req.params.customerId),
          targetRole: Role.CUSTOMER,
          reason,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Review Moderation -----
  router.get(
    '/reviews',
    validateQuery(adminReviewsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminReviewsQuerySchema>
        const data = await deps.reviewsAndReportsService.listAdminReviews(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/reviews/:reviewId/moderate',
    validateBody(adminModerateReviewSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.reviewsAndReportsService.moderateReview(
          req.auth!.userId,
          String(req.params.reviewId),
          req.body as z.infer<typeof adminModerateReviewSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Marketplace Reports -----
  router.get(
    '/reports',
    validateQuery(adminReportsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminReportsQuerySchema>
        const data = await deps.reviewsAndReportsService.listAdminReports(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/reports/:reportId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.reviewsAndReportsService.getAdminReportById(String(req.params.reportId))
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/reports/:reportId/resolve',
    validateBody(adminResolveReportSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.reviewsAndReportsService.resolveAdminReport(
          req.auth!.userId,
          String(req.params.reportId),
          req.body as z.infer<typeof adminResolveReportSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Support Tickets (Admin) -----
  router.get(
    '/support/tickets',
    validateQuery(adminSupportTicketsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminSupportTicketsQuerySchema>
        const data = await deps.supportAndDisputesService.listAdminSupportTickets(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/support/tickets/:ticketId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.supportAndDisputesService.getSupportTicketDetail({
          ticketId: String(req.params.ticketId),
          actorUserId: req.auth!.userId,
          isAdmin: true,
        })
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/support/tickets/:ticketId/assign',
    validateBody(adminAssignTicketSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.supportAndDisputesService.assignSupportTicket(
          req.auth!.userId,
          String(req.params.ticketId),
          req.body as z.infer<typeof adminAssignTicketSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/support/tickets/:ticketId/reply',
    validateBody(adminReplyTicketSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.supportAndDisputesService.adminReplySupportTicket(
          req.auth!.userId,
          String(req.params.ticketId),
          req.body as z.infer<typeof adminReplyTicketSchema>,
        )
        res.status(201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/support/tickets/:ticketId/resolve',
    validateBody(adminResolveTicketSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.supportAndDisputesService.resolveSupportTicket(
          req.auth!.userId,
          String(req.params.ticketId),
          req.body as z.infer<typeof adminResolveTicketSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Booking Disputes (Admin) -----
  router.get(
    '/disputes',
    validateQuery(adminDisputesQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminDisputesQuerySchema>
        const data = await deps.supportAndDisputesService.listAdminDisputes(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/disputes/:disputeId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.supportAndDisputesService.getDisputeDetail({
        disputeId: String(req.params.disputeId),
        actorUserId: req.auth!.userId,
        isAdmin: true,
      })
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/disputes/:disputeId/resolve',
    validateBody(adminResolveDisputeSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.supportAndDisputesService.resolveBookingDispute(
          req.auth!.userId,
          String(req.params.disputeId),
          req.body as z.infer<typeof adminResolveDisputeSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // ----- Audit Logs & Operational Risk Flags -----
  router.get(
    '/audit-logs',
    validateQuery(adminAuditLogsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminAuditLogsQuerySchema>
        const data = await deps.auditService.listAuditLogs(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/operational-risk-flags',
    validateQuery(adminRiskFlagsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminRiskFlagsQuerySchema>
        const data = await deps.riskService.listFlags(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/operational-risk-flags/:flagId/review',
    validateBody(adminReviewRiskFlagSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.riskService.reviewFlag(
          req.auth!.userId,
          String(req.params.flagId),
          req.body as z.infer<typeof adminReviewRiskFlagSchema>,
        )
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
