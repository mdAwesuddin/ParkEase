import { Role } from '@prisma/client'
import express, {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import type { z } from 'zod'
import { validateBody, validateQuery } from '../../middlewares/validate.js'
import { AppError } from '../../utils/AppError.js'
import type { OwnerEarningsAndRouteService } from './earnings.service.js'
import type { PaymentService } from './payment.service.js'
import {
  adminPaymentsQuerySchema,
  adminReconciliationQuerySchema,
  commissionConfigSchema,
  createRefundSchema,
  customerObligationsQuerySchema,
  customerPaymentsQuerySchema,
  initiateOwnerTransferSchema,
  onboardLinkedAccountSchema,
  ownerFinanceQuerySchema,
  refundsListQuerySchema,
  verifyCheckoutSchema,
} from './payment.validators.js'
import type { PaymentReconciliationService } from './reconciliation.service.js'
import type { RefundService } from './refund.service.js'
import type { PaymentWebhookService } from './webhook.service.js'

type AuthorizeFactory = (roles: Role[]) => RequestHandler

/**
 * Raw-body Razorpay webhook router.
 * MUST be mounted BEFORE express.json() so HMAC-SHA256 verification uses exact unmodified bytes.
 */
export function createRazorpayWebhookRouter(deps: {
  webhookService: PaymentWebhookService
}): Router {
  const router = Router()

  router.post(
    '/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8')

        const signatureHeader = req.header('x-razorpay-signature')
        const eventIdHeader = req.header('x-razorpay-event-id')

        const result = await deps.webhookService.receiveRazorpayWebhook({
          rawBody,
          signatureHeader,
          eventIdHeader,
        })

        res.status(200).json({
          success: true,
          data: result,
        })
      } catch (error) {
        next(error)
      }
    },
  )

  // Phase 8 Razorpay Subscriptions Webhook (reuses raw-body HMAC + idempotent DB inbox)
  router.post(
    '/razorpay/subscription-webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : '', 'utf8')

        const signatureHeader = req.header('x-razorpay-signature')
        const eventIdHeader = req.header('x-razorpay-event-id')

        const result = await deps.webhookService.receiveRazorpayWebhook({
          rawBody,
          signatureHeader,
          eventIdHeader,
          useSubscriptionSecret: true,
        })

        res.status(200).json({
          success: true,
          data: result,
        })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Customer Payment, Obligation & Refund APIs
 */
export function createCustomerPaymentsRouter(deps: {
  paymentService: PaymentService
  refundService: RefundService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
  paymentRateLimiter: RequestHandler
}): Router {
  const router = Router()

  // Public non-secret checkout configuration (paymentsEnabled, mode, public keyId)
  router.get('/config', (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      data: deps.paymentService.getPublicCheckoutConfig(),
    })
  })

  // Verify Razorpay Standard Checkout callback signature & authoritative capture status
  router.post(
    '/razorpay/verify',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER]),
    deps.paymentRateLimiter,
    validateBody(verifyCheckoutSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await deps.paymentService.verifyCheckoutPayment(
          req.auth!.userId,
          req.body as z.infer<typeof verifyCheckoutSchema>,
        )
        res.status(200).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  // Customer payment history
  router.get(
    '/',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER]),
    validateQuery(customerPaymentsQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof customerPaymentsQuerySchema>
        const data = await deps.paymentService.listCustomerPayments(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  // Customer payment detail & receipt
  router.get(
    '/:id',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER]),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const payment = await deps.paymentService.getCustomerPaymentById(
          req.auth!.userId,
          String(req.params.id),
        )
        res.status(200).json({ success: true, data: { payment } })
      } catch (error) {
        next(error)
      }
    },
  )

  // Customer or Admin refund initiation against a captured payment
  router.post(
    '/:id/refunds',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER, Role.ADMIN]),
    deps.paymentRateLimiter,
    validateBody(createRefundSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isAdmin = req.auth!.roles.includes(Role.ADMIN)
        const result = await deps.refundService.initiateRefund({
          paymentRecordId: String(req.params.id),
          actorUserId: req.auth!.userId,
          actorRole: isAdmin ? 'ADMIN' : 'CUSTOMER',
          input: req.body as z.infer<typeof createRefundSchema>,
        })
        res.status(result.replayed ? 200 : 201).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Booking-scoped Payment Order & History APIs (/api/v1/bookings/:bookingId/...)
 */
export function createBookingPaymentsSubRouter(deps: {
  paymentService: PaymentService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
  paymentRateLimiter: RequestHandler
}): Router {
  const router = Router()

  router.post(
    '/:bookingId/payment/razorpay/order',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER]),
    deps.paymentRateLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.paymentService.createBookingRazorpayOrder(
          req.auth!.userId,
          String(req.params.bookingId),
        )
        res.status(data.reused ? 200 : 201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/:bookingId/payments',
    deps.authenticate,
    deps.authorize([Role.CUSTOMER, Role.OWNER, Role.ADMIN]),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const isAdmin = req.auth!.roles.includes(Role.ADMIN)
        const payments = await deps.paymentService.listBookingPayments(
          req.auth!.userId,
          isAdmin,
          String(req.params.bookingId),
        )
        res.status(200).json({ success: true, data: { payments } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Payment Obligation APIs (/api/v1/payment-obligations)
 */
export function createPaymentObligationsRouter(deps: {
  paymentService: PaymentService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
  paymentRateLimiter: RequestHandler
}): Router {
  const router = Router()
  router.use(deps.authenticate, deps.authorize([Role.CUSTOMER]))

  router.get(
    '/',
    validateQuery(customerObligationsQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof customerObligationsQuerySchema>
        const data = await deps.paymentService.listCustomerObligations(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const obligation = await deps.paymentService.getCustomerObligationById(
        req.auth!.userId,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: { obligation } })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/:id/razorpay/order',
    deps.paymentRateLimiter,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const data = await deps.paymentService.createObligationRazorpayOrder(
          req.auth!.userId,
          String(req.params.id),
        )
        res.status(data.reused ? 200 : 201).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}

/**
 * Customer Refund Query APIs (/api/v1/refunds)
 */
export function createRefundsRouter(deps: {
  refundService: RefundService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
}): Router {
  const router = Router()
  router.use(deps.authenticate, deps.authorize([Role.CUSTOMER, Role.ADMIN]))

  router.get(
    '/',
    validateQuery(refundsListQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof refundsListQuerySchema>
        const isAdmin = req.auth!.roles.includes(Role.ADMIN)
        const data = isAdmin
          ? await deps.refundService.listAdminRefunds(query)
          : await deps.refundService.listCustomerRefunds(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const isAdmin = req.auth!.roles.includes(Role.ADMIN)
      const refund = await deps.refundService.getRefundById(
        req.auth!.userId,
        isAdmin,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: { refund } })
    } catch (error) {
      next(error)
    }
  })

  return router
}

/**
 * Owner Earnings, Settlements & Route Linked-Account APIs (/api/v1/owners/...)
 */
export function createOwnerFinanceRouter(deps: {
  earningsService: OwnerEarningsAndRouteService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
}): Router {
  const router = Router()
  router.use(deps.authenticate, deps.authorize([Role.OWNER]))

  router.get(
    '/earnings',
    validateQuery(ownerFinanceQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerFinanceQuerySchema>
        const data = await deps.earningsService.getOwnerEarnings(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/settlements',
    validateQuery(ownerFinanceQuerySchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerFinanceQuerySchema>
        const data = await deps.earningsService.listOwnerSettlements(req.auth!.userId, query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/settlements/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const settlement = await deps.earningsService.getOwnerSettlementById(
        req.auth!.userId,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: { settlement } })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/route/linked-account',
    validateBody(onboardLinkedAccountSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const account = await deps.earningsService.onboardOwnerLinkedAccount(
          req.auth!.userId,
          req.body as z.infer<typeof onboardLinkedAccountSchema>,
        )
        res.status(201).json({ success: true, data: { linkedAccount: account } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post('/route/linked-account/sync', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const account = await deps.earningsService.syncOwnerLinkedAccount(req.auth!.userId)
      res.status(200).json({ success: true, data: { linkedAccount: account } })
    } catch (error) {
      next(error)
    }
  })

  return router
}

/**
 * Admin Payment, Refund, Settlement, Reconciliation, Webhook & Commission APIs (/api/v1/admin/...)
 */
export function createAdminPaymentsRouter(deps: {
  paymentService: PaymentService
  refundService: RefundService
  earningsService: OwnerEarningsAndRouteService
  reconciliationService: PaymentReconciliationService
  webhookService: PaymentWebhookService
  authenticate: RequestHandler
  authorize: AuthorizeFactory
}): Router {
  const router = Router()
  router.use(deps.authenticate, deps.authorize([Role.ADMIN]))

  router.get(
    '/payments',
    validateQuery(adminPaymentsQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminPaymentsQuerySchema>
        const data = await deps.paymentService.listAdminPayments(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get('/payments/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await deps.paymentService.getAdminPaymentById(String(req.params.id))
      res.status(200).json({ success: true, data })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/payments/:id/refund',
    validateBody(createRefundSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await deps.refundService.initiateRefund({
          paymentRecordId: String(req.params.id),
          actorUserId: req.auth!.userId,
          actorRole: 'ADMIN',
          input: req.body as z.infer<typeof createRefundSchema>,
        })
        res.status(result.replayed ? 200 : 201).json({ success: true, data: result })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post('/payments/:id/reconcile', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const record = await deps.reconciliationService.reconcilePaymentRecord(
        String(req.params.id),
        {
          triggerSource: 'ADMIN_MANUAL',
          actorUserId: req.auth!.userId,
        },
      )
      res.status(200).json({ success: true, data: { reconciliation: record } })
    } catch (error) {
      next(error)
    }
  })

  router.get(
    '/refunds',
    validateQuery(refundsListQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof refundsListQuerySchema>
        const data = await deps.refundService.listAdminRefunds(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/settlements',
    validateQuery(ownerFinanceQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof ownerFinanceQuerySchema>
        const data = await deps.earningsService.listAdminSettlements(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post(
    '/settlements/:earningsLedgerId/transfer',
    validateBody(initiateOwnerTransferSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const settlement = await deps.earningsService.initiateRouteTransferForLedger(
          req.auth!.userId,
          String(req.params.earningsLedgerId),
          req.body as z.infer<typeof initiateOwnerTransferSchema>,
        )
        res.status(201).json({ success: true, data: { settlement } })
      } catch (error) {
        next(error)
      }
    },
  )

  router.get(
    '/reconciliation',
    validateQuery(adminReconciliationQuerySchema),
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const query = res.locals.validatedQuery as z.infer<typeof adminReconciliationQuerySchema>
        const data = await deps.reconciliationService.listAdminReconciliation(query)
        res.status(200).json({ success: true, data })
      } catch (error) {
        next(error)
      }
    },
  )

  router.post('/reconciliation/run', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const summary = await deps.reconciliationService.runScheduledReconciliation()
      res.status(200).json({ success: true, data: { summary } })
    } catch (error) {
      next(error)
    }
  })

  router.post('/reconciliation/:id/retry', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const record = await deps.reconciliationService.retryReconciliationRecord(
        req.auth!.userId,
        String(req.params.id),
      )
      if (!record) {
        throw new AppError(409, 'RECONCILIATION_FAILED', 'No reconciliation action could be executed.')
      }
      res.status(200).json({ success: true, data: { reconciliation: record } })
    } catch (error) {
      next(error)
    }
  })

  router.post('/webhooks/:id/retry', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const webhook = await deps.webhookService.manualRetryWebhook(
        req.auth!.userId,
        String(req.params.id),
      )
      res.status(200).json({ success: true, data: { webhook } })
    } catch (error) {
      next(error)
    }
  })

  router.get('/commissions', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const configs = await deps.earningsService.listCommissionConfigs()
      res.status(200).json({ success: true, data: { commissions: configs } })
    } catch (error) {
      next(error)
    }
  })

  router.post(
    '/commissions',
    validateBody(commissionConfigSchema),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const commission = await deps.earningsService.createCommissionConfig(
          req.auth!.userId,
          req.body as z.infer<typeof commissionConfigSchema>,
        )
        res.status(201).json({ success: true, data: { commission } })
      } catch (error) {
        next(error)
      }
    },
  )

  return router
}
