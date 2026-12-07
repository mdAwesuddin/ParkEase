export type PaymentAttemptStatus =
  | 'CREATED'
  | 'PENDING'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'FAILED'
  | 'CANCELLED'
  | 'REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'REQUIRES_REVIEW'

export type PaymentPurpose =
  | 'UPFRONT_BOOKING'
  | 'POST_PARKING_OBLIGATION'
  | 'OVERTIME_BALANCE'

export type RefundStatus = 'PENDING' | 'PROCESSED' | 'FAILED'

export type RefundReasonCategory =
  | 'CUSTOMER_CANCELLATION'
  | 'OWNER_CANCELLATION'
  | 'UNFULFILLABLE_EXPIRED_HOLD'
  | 'OVERPAYMENT_ADJUSTMENT'
  | 'ADMIN_REFUND'

export type LinkedAccountStatus =
  | 'NOT_STARTED'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'NEEDS_CLARIFICATION'
  | 'SUSPENDED'
  | 'REJECTED'

export type OwnerTransferStatus =
  | 'NOT_INITIATED'
  | 'PENDING_HOLD'
  | 'CREATED'
  | 'PROCESSED'
  | 'FAILED'
  | 'REVERSED'
  | 'REVERSAL_PENDING'
  | 'REVERSAL_FAILED'

export type OwnerSettlementStatus =
  | 'NOT_CONFIGURED'
  | 'PENDING'
  | 'ON_HOLD'
  | 'SETTLED'
  | 'FAILED'
  | 'REVERSED'

export type ReconciliationStatus =
  | 'MATCHED'
  | 'RESOLVED'
  | 'EXCEPTION'
  | 'RETRY_PENDING'
  | 'FAILED'

export interface PublicPaymentConfigDto {
  paymentsEnabled: boolean
  provider: string
  mode: 'test' | 'live'
  keyId: string | null
  currency: string
  routeEnabled: boolean
}

export interface RazorpayCheckoutOrderResponse {
  reused: boolean
  paymentRecordId: string
  receiptReference: string | null
  bookingId: string
  bookingReference: string
  obligationId?: string
  checkout: {
    keyId: string
    orderId: string
    amountPaise: number
    amountFormatted: string
    currency: string
    name: string
    description: string
    prefill: {
      name?: string
      email: string
    }
  }
}

export interface PaymentRefundItemDto {
  id: string
  internalRefundReference: string
  paymentRecordId?: string
  bookingId?: string
  bookingReference?: string
  customerEmail?: string
  listingTitle?: string
  razorpayPaymentId?: string | null
  razorpayOrderId?: string | null
  razorpayRefundId: string | null
  initiatorRole?: string
  amountPaise: number
  amountFormatted: string
  currency: string
  status: RefundStatus
  reasonCategory: RefundReasonCategory
  reason: string
  providerStatus: string | null
  transferReversalRequired?: boolean
  transferReversalStatus?: string | null
  failureReason: string | null
  processedAt: string | null
  createdAt: string
}

export interface PaymentRecordDto {
  id: string
  bookingId: string
  bookingReference: string
  bookingStatus: string
  listingId: string
  listingTitle: string
  listingCity: string
  paymentObligationId: string | null
  provider: string
  purpose: PaymentPurpose
  attemptStatus: PaymentAttemptStatus
  status: string
  receiptReference: string | null
  razorpayOrderId: string | null
  razorpayPaymentId: string | null
  razorpaySignatureVerified: boolean
  providerStatus: string | null
  paymentMethod: string | null
  paymentMethodDetail: string | null
  amountPaise: number
  amountFormatted: string
  currency: string
  gatewayFeePaise: number | null
  gatewayTaxPaise: number | null
  refundedAmountPaise: number
  refundedAmountFormatted: string
  refundableRemainingPaise: number
  failureReason: string | null
  authorizedAt: string | null
  capturedAt: string | null
  failedAt: string | null
  lastReconciledAt: string | null
  createdAt: string
  updatedAt: string
  customer?: {
    id: string
    email: string
    displayName: string | null
  }
  owner?: {
    id: string
    email: string
    businessName: string | null
  }
  refunds: PaymentRefundItemDto[]
  reconciliationHistory?: Array<{
    id: string
    triggerSource: string
    previousState: string
    providerState: string
    resultingState: string
    status: ReconciliationStatus
    discrepancyCode: string | null
    discrepancyDetails: string | null
    resolutionAction: string | null
    createdAt: string
  }>
}

export interface PaymentObligationItemDto {
  id: string
  bookingId: string
  bookingReference: string
  bookingStatus: string
  selectedPaymentMode: string
  listingTitle: string
  listingCity: string
  currency: string
  estimatedAmountPaise: number
  estimatedFormatted: string
  finalAmountPaise: number | null
  finalFormatted: string | null
  paidAmountPaise: number
  paidFormatted: string
  dueAmountPaise: number
  dueFormatted: string
  status: string
  payable: boolean
  dueAt: string | null
  notes: string | null
  updatedAt: string
}

export interface OwnerEarningsEntryDto {
  id: string
  bookingId: string
  bookingReference: string
  bookingStatus: string
  listingTitle: string
  paymentRecordId: string
  razorpayPaymentId: string | null
  grossAmountPaise: number
  grossFormatted: string
  commissionAmountPaise: number
  commissionFormatted: string
  commissionLabel: string | null
  gatewayFeePaise: number
  gatewayTaxPaise: number
  refundDeductionPaise: number
  netEarningsPaise: number
  netEarningsFormatted: string
  transferStatus: OwnerTransferStatus
  settlementStatus: OwnerSettlementStatus
  eligibleForTransferAt: string | null
  latestSettlement: {
    id: string
    internalSettlementRef: string
    razorpayTransferId: string | null
    transferStatus: OwnerTransferStatus
    settlementStatus: OwnerSettlementStatus
    settledAt: string | null
  } | null
  notes: string | null
  createdAt: string
}

export interface OwnerEarningsResponseDto {
  routeEnabled: boolean
  routeStatusMessage: string
  commissionConfigured: boolean
  commissionSummary: string
  linkedAccount: {
    id: string
    razorpayAccountId: string | null
    status: LinkedAccountStatus
    legalBusinessName: string | null
    businessType: string | null
    statusReason: string | null
    lastSyncedAt: string | null
  } | null
  summary: {
    currency: string
    grossCapturedPaise: number
    grossCapturedFormatted: string
    totalCommissionPaise: number
    totalCommissionFormatted: string
    totalGatewayFeesPaise: number
    totalGatewayFeesFormatted: string
    totalRefundDeductionsPaise: number
    totalRefundDeductionsFormatted: string
    netEarningsPaise: number
    netEarningsFormatted: string
    pendingEarningsPaise: number
    pendingEarningsFormatted: string
    transferredAmountPaise: number
    transferredAmountFormatted: string
    settledAmountPaise: number
    settledAmountFormatted: string
  }
  entries: OwnerEarningsEntryDto[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface OwnerSettlementItemDto {
  id: string
  internalSettlementRef: string
  earningsLedgerId: string
  bookingId: string
  bookingReference: string
  listingTitle: string
  ownerEmail?: string
  ownerBusinessName?: string | null
  amountPaise: number
  amountFormatted: string
  currency: string
  razorpayTransferId: string | null
  razorpaySettlementId: string | null
  razorpayReversalId: string | null
  linkedAccountStatus: LinkedAccountStatus
  transferStatus: OwnerTransferStatus
  settlementStatus: OwnerSettlementStatus
  onHoldUntil?: string | null
  settledAt: string | null
  reversedAt?: string | null
  failureReason: string | null
  createdAt: string
}

export interface AdminPaymentsListResponseDto {
  summary: {
    paymentsEnabled: boolean
    mode: 'test' | 'live'
    routeEnabled: boolean
    capturedCount: number
    capturedTotalPaise: number
    capturedTotalFormatted: string
    pendingCount: number
    failedCount: number
    pendingRefundCount: number
    processedRefundCount: number
    processedRefundTotalPaise: number
    processedRefundTotalFormatted: string
    outstandingObligationsCount: number
    outstandingObligationsPaise: number
    outstandingObligationsFormatted: string
    pendingOwnerEarningsPaise: number
    pendingOwnerEarningsFormatted: string
  }
  payments: PaymentRecordDto[]
  pagination: { page: number; limit: number; total: number; totalPages: number }
}

export interface AdminReconciliationResponseDto {
  summary: {
    exceptionCount: number
    retryPendingCount: number
    failedOrDeadLetterWebhooks: number
    paymentsEnabled: boolean
  }
  records: Array<{
    id: string
    paymentRecordId: string | null
    refundId: string | null
    settlementId: string | null
    bookingId: string | null
    bookingReference: string | null
    razorpayOrderId: string | null
    razorpayPaymentId: string | null
    amountFormatted: string | null
    triggerSource: string
    previousState: string
    providerState: string
    resultingState: string
    status: ReconciliationStatus
    discrepancyCode: string | null
    discrepancyDetails: string | null
    resolutionAction: string | null
    retryCount: number
    createdAt: string
  }>
  failedWebhooks: Array<{
    id: string
    eventId: string
    eventType: string
    razorpayOrderId: string | null
    razorpayPaymentId: string | null
    status: string
    attempts: number
    lastError: string | null
    receivedAt: string
  }>
  pagination: { page: number; limit: number; total: number; totalPages: number }
}
