import {
  AIFeatureType,
  AIInsightScope,
  BookingStatus,
  DisputeStatus,
  ListingStatus,
  OwnerVerificationStatus,
  PaymentAttemptStatus,
  ReconciliationStatus,
  ReportStatus,
  RiskFlagStatus,
  RiskSeverity,
  RiskSignalType,
  Role,
  SupportTicketStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import type { OperationalRiskService } from '../trust-ops/risk.service.js'
import type { AIPromptService } from './ai.prompts.js'
import type { AIService } from './ai.service.js'
import { llmAnomalyRankOutputSchema, llmInsightSummaryOutputSchema } from './ai.validators.js'

/**
 * Admin AI Operational Insights & Layer-2 Intelligent Anomaly Detection Service.
 * - Aggregates platform metrics strictly without exposing unnecessary PII.
 * - Extends Phase 6 OperationalRiskService with Layer-1 deterministic rules +
 *   Layer-2 statistical deviation scoring and optional AI advisory prioritization.
 * - Strictly advisory: NEVER approves/rejects owners, suspends users, resolves disputes,
 *   or modifies payments/refunds autonomously.
 */
export class AIAdminAnalyticsService {
  private readonly prisma: PrismaClient
  private readonly aiService: AIService
  private readonly promptService: AIPromptService
  private readonly riskService: OperationalRiskService
  private readonly auditService: AdminAuditService

  constructor(deps: {
    prisma: PrismaClient
    aiService: AIService
    promptService: AIPromptService
    riskService: OperationalRiskService
    auditService: AdminAuditService
  }) {
    this.prisma = deps.prisma
    this.aiService = deps.aiService
    this.promptService = deps.promptService
    this.riskService = deps.riskService
    this.auditService = deps.auditService
  }

  async getAdminOperationalInsights(params: {
    adminUserId: string
    dateFrom?: string
    dateTo?: string
    category: 'ALL' | 'BOOKINGS' | 'PAYMENTS' | 'TRUST_OPS' | 'SUPPORT' | 'LISTINGS'
  }) {
    const endDate = params.dateTo ? new Date(`${params.dateTo}T23:59:59.999Z`) : new Date()
    const startDate = params.dateFrom
      ? new Date(`${params.dateFrom}T00:00:00.000Z`)
      : new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000)

    const dateRangeFilter = { gte: startDate, lte: endDate }

    const [
      bookingsByStatus,
      paymentsByAttemptStatus,
      refundsCount,
      reconciliationExceptions,
      pendingOwnersCount,
      infoRequestedOwnersCount,
      pendingListingsCount,
      suspendedListingsCount,
      reportsByCategory,
      openReportsCount,
      ticketsByCategory,
      openTicketsCount,
      openDisputesCount,
      riskFlagsBySignal,
      openRiskFlagsCount,
    ] = await Promise.all([
      this.prisma.booking.groupBy({
        by: ['status'],
        where: { createdAt: dateRangeFilter },
        _count: { _all: true },
      }),
      this.prisma.paymentRecord.groupBy({
        by: ['attemptStatus'],
        where: { createdAt: dateRangeFilter },
        _count: { _all: true },
      }),
      this.prisma.paymentRefund.count({ where: { createdAt: dateRangeFilter } }),
      this.prisma.paymentReconciliationRecord.count({
        where: { status: ReconciliationStatus.EXCEPTION, createdAt: dateRangeFilter },
      }),
      this.prisma.ownerProfile.count({
        where: { ownerVerificationStatus: OwnerVerificationStatus.PENDING_REVIEW },
      }),
      this.prisma.ownerProfile.count({
        where: { ownerVerificationStatus: OwnerVerificationStatus.INFORMATION_REQUESTED },
      }),
      this.prisma.parkingListing.count({ where: { status: ListingStatus.PENDING_REVIEW } }),
      this.prisma.parkingListing.count({ where: { status: ListingStatus.SUSPENDED } }),
      this.prisma.marketplaceReport.groupBy({
        by: ['category'],
        where: { createdAt: dateRangeFilter },
        _count: { _all: true },
      }),
      this.prisma.marketplaceReport.count({
        where: { status: { in: [ReportStatus.NEW, ReportStatus.UNDER_REVIEW, ReportStatus.ESCALATED] } },
      }),
      this.prisma.supportTicket.groupBy({
        by: ['category'],
        where: { createdAt: dateRangeFilter },
        _count: { _all: true },
      }),
      this.prisma.supportTicket.count({
        where: {
          status: {
            in: [
              SupportTicketStatus.OPEN,
              SupportTicketStatus.IN_PROGRESS,
              SupportTicketStatus.WAITING_FOR_SUPPORT,
            ],
          },
        },
      }),
      this.prisma.bookingDispute.count({
        where: {
          status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.WAITING_FOR_INFO] },
        },
      }),
      this.prisma.operationalRiskFlag.groupBy({
        by: ['signalType'],
        where: { createdAt: dateRangeFilter },
        _count: { _all: true },
      }),
      this.prisma.operationalRiskFlag.count({
        where: { status: { in: [RiskFlagStatus.OPEN, RiskFlagStatus.ESCALATED] } },
      }),
    ])

    const bookingCounts = Object.fromEntries(
      bookingsByStatus.map((r) => [r.status, r._count._all]),
    )
    const totalBookings = bookingsByStatus.reduce((s, r) => s + r._count._all, 0)
    const cancelledBookings = bookingCounts[BookingStatus.CANCELLED] ?? 0
    const cancellationRatePct =
      totalBookings > 0 ? Number(((cancelledBookings / totalBookings) * 100).toFixed(1)) : 0

    const paymentCounts = Object.fromEntries(
      paymentsByAttemptStatus.map((r) => [r.attemptStatus, r._count._all]),
    )
    const totalPayments = paymentsByAttemptStatus.reduce((s, r) => s + r._count._all, 0)
    const failedPayments = paymentCounts[PaymentAttemptStatus.FAILED] ?? 0
    const paymentFailureRatePct =
      totalPayments > 0 ? Number(((failedPayments / totalPayments) * 100).toFixed(1)) : 0

    const aggregatedMetrics = {
      period: { from: startDate.toISOString(), to: endDate.toISOString() },
      category: params.category,
      bookings: {
        total: totalBookings,
        completed: bookingCounts[BookingStatus.COMPLETED] ?? 0,
        cancelled: cancelledBookings,
        noShow: bookingCounts[BookingStatus.NO_SHOW] ?? 0,
        cancellationRatePct,
      },
      payments: {
        totalAttempts: totalPayments,
        captured: paymentCounts[PaymentAttemptStatus.CAPTURED] ?? 0,
        failed: failedPayments,
        failureRatePct: paymentFailureRatePct,
        refundsInitiated: refundsCount,
        reconciliationExceptions,
      },
      marketplaceQueues: {
        pendingOwnerVerifications: pendingOwnersCount,
        ownerInfoRequested: infoRequestedOwnersCount,
        pendingListingReviews: pendingListingsCount,
        suspendedListings: suspendedListingsCount,
      },
      supportAndTrust: {
        openSupportTickets: openTicketsCount,
        openDisputes: openDisputesCount,
        openAbuseReports: openReportsCount,
        activeRiskFlags: openRiskFlagsCount,
        topSupportCategories: ticketsByCategory
          .map((t) => ({ category: t.category, count: t._count._all }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
        topReportCategories: reportsByCategory
          .map((r) => ({ category: r.category, count: r._count._all }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
        riskSignalsInPeriod: riskFlagsBySignal
          .map((r) => ({ signalType: r.signalType, count: r._count._all }))
          .sort((a, b) => b.count - a.count),
      },
    }

    // Build deterministic operational highlights (strictly aggregated, zero PII)
    const deterministicHighlights: string[] = []
    if (pendingOwnersCount > 0 || pendingListingsCount > 0) {
      deterministicHighlights.push(
        `Moderation backlog: ${pendingOwnersCount} owner verification(s) and ${pendingListingsCount} parking listing(s) awaiting human admin review.`,
      )
    }
    if (totalBookings > 0) {
      deterministicHighlights.push(
        `Booking activity: ${totalBookings} bookings in period with ${cancellationRatePct}% cancellation rate (${cancelledBookings} cancelled).`,
      )
    } else {
      deterministicHighlights.push('No bookings recorded in the selected date range.')
    }
    if (failedPayments > 0 || reconciliationExceptions > 0) {
      deterministicHighlights.push(
        `Payment operations: ${failedPayments} failed payment attempt(s) (${paymentFailureRatePct}%) and ${reconciliationExceptions} reconciliation exception(s).`,
      )
    }
    if (openTicketsCount > 0 || openDisputesCount > 0) {
      deterministicHighlights.push(
        `Support workload: ${openTicketsCount} open ticket(s) and ${openDisputesCount} active booking dispute(s).`,
      )
    }
    if (openRiskFlagsCount > 0) {
      deterministicHighlights.push(
        `Operational risk queue: ${openRiskFlagsCount} open/escalated risk flag(s) pending human review.`,
      )
    }

    const deterministicSummary = `Aggregated platform review (${startDate.toISOString().slice(0, 10)} to ${endDate.toISOString().slice(0, 10)}): ${totalBookings} bookings (${cancellationRatePct}% cancelled), ${pendingOwnersCount} pending owner verifications, ${pendingListingsCount} pending listings, ${openTicketsCount} open tickets, ${openDisputesCount} open disputes, and ${openRiskFlagsCount} active advisory risk flags.`

    const aiResult = await this.aiService.generateStructuredWithFallback({
      context: {
        feature: AIFeatureType.ADMIN_INSIGHTS,
        userId: params.adminUserId,
        userRole: Role.ADMIN,
        cacheKey: JSON.stringify({
          from: startDate.toISOString().slice(0, 10),
          to: endDate.toISOString().slice(0, 10),
          category: params.category,
          totalBookings,
          openTicketsCount,
          openRiskFlagsCount,
        }),
      },
      systemPrompt: this.promptService.buildInsightSummarySystemPrompt('ADMIN'),
      userPrompt: `Provide an advisory operational summary for Parqorbit Admins from these strictly aggregated (non-PII) metrics:\n${JSON.stringify(aggregatedMetrics)}`,
      schema: llmInsightSummaryOutputSchema,
      fallback: () => ({
        summary: deterministicSummary,
        highlights: deterministicHighlights,
      }),
    })

    const saved = await this.prisma.aIInsightRecord.create({
      data: {
        scope: AIInsightScope.ADMIN,
        category: params.category,
        generatedByUserId: params.adminUserId,
        dateFrom: startDate,
        dateTo: endDate,
        metricsSnapshotJson: aggregatedMetrics as unknown as Prisma.InputJsonValue,
        summaryText: aiResult.data.summary,
        highlightsJson: aiResult.data.highlights as unknown as Prisma.InputJsonValue,
        aiEnhanced: aiResult.aiEnhanced,
        providerUsed: aiResult.providerUsed,
      },
    })

    return {
      id: saved.id,
      period: aggregatedMetrics.period,
      category: params.category,
      metrics: aggregatedMetrics,
      summary: aiResult.data.summary,
      highlights: aiResult.data.highlights,
      aiEnhanced: aiResult.aiEnhanced,
      fallbackUsed: aiResult.fallbackUsed,
      providerUsed: aiResult.providerUsed,
      relatedQueues: [
        { label: 'Owner Verification Queue', path: '/admin/owners/verification', count: pendingOwnersCount },
        { label: 'Listing Moderation Queue', path: '/admin/listings', count: pendingListingsCount },
        { label: 'Open Support Tickets', path: '/admin/support', count: openTicketsCount },
        { label: 'Open Booking Disputes', path: '/admin/disputes', count: openDisputesCount },
        { label: 'Operational Risk Flags', path: '/admin/risk-flags', count: openRiskFlagsCount },
        { label: 'Reconciliation Exceptions', path: '/admin/reconciliation', count: reconciliationExceptions },
      ],
      disclaimer:
        'All insights are aggregated (no personal user data exposed) and strictly advisory. All approvals, suspensions, disputes, and refunds require authorized human Admin action.',
      generatedAt: saved.createdAt.toISOString(),
    }
  }

  exportOperationalInsightsCsv(data: Awaited<ReturnType<AIAdminAnalyticsService['getAdminOperationalInsights']>>): string {
    const rows: Array<[string, string, string | number]> = [
      ['Period', 'From', data.period.from],
      ['Period', 'To', data.period.to],
      ['Bookings', 'Total', data.metrics.bookings.total],
      ['Bookings', 'Completed', data.metrics.bookings.completed],
      ['Bookings', 'Cancelled', data.metrics.bookings.cancelled],
      ['Bookings', 'NoShow', data.metrics.bookings.noShow],
      ['Bookings', 'CancellationRatePct', data.metrics.bookings.cancellationRatePct],
      ['Payments', 'TotalAttempts', data.metrics.payments.totalAttempts],
      ['Payments', 'Captured', data.metrics.payments.captured],
      ['Payments', 'Failed', data.metrics.payments.failed],
      ['Payments', 'FailureRatePct', data.metrics.payments.failureRatePct],
      ['Payments', 'RefundsInitiated', data.metrics.payments.refundsInitiated],
      ['Payments', 'ReconciliationExceptions', data.metrics.payments.reconciliationExceptions],
      ['Queues', 'PendingOwnerVerifications', data.metrics.marketplaceQueues.pendingOwnerVerifications],
      ['Queues', 'PendingListingReviews', data.metrics.marketplaceQueues.pendingListingReviews],
      ['SupportAndTrust', 'OpenSupportTickets', data.metrics.supportAndTrust.openSupportTickets],
      ['SupportAndTrust', 'OpenDisputes', data.metrics.supportAndTrust.openDisputes],
      ['SupportAndTrust', 'OpenAbuseReports', data.metrics.supportAndTrust.openAbuseReports],
      ['SupportAndTrust', 'ActiveRiskFlags', data.metrics.supportAndTrust.activeRiskFlags],
    ]

    const escapeCsvCell = (raw: string | number): string => {
      const str = String(raw)
      const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str
      return `"${neutralized.replace(/"/g, '""')}"`
    }

    const header = 'Domain,Metric,Value'
    const body = rows.map(([d, m, v]) => [escapeCsvCell(d), escapeCsvCell(m), escapeCsvCell(v)].join(',')).join('\n')
    return `${header}\n${body}\n`
  }

  /**
   * Two-layer intelligent anomaly scan extending Phase 6 OperationalRiskService:
   * Layer 1: Deterministic threshold & pattern rules (booking bursts, repeated cancellations/no-shows/failed payments,
   *          unusual listing price swings >2.5x or <0.3x, high-volume duplicate reports).
   * Layer 2: Statistical deviation scoring + optional AI-assisted advisory prioritization.
   * NEVER suspends users or takes punitive action autonomously.
   */
  async runAnomalyScan(params: {
    adminUserId: string
    windowDays: number
    includeAiRanking: boolean
  }) {
    const since = new Date(Date.now() - params.windowDays * 24 * 60 * 60 * 1000)
    const detectedFlags: Array<{
      id: string
      flagKey: string
      entityType: string
      signalType: RiskSignalType
      severity: RiskSeverity
      score: number
      summary: string
      layer: string
    }> = []

    // Layer 1A: Evaluate Phase 6 deterministic user signals for active users with recent bookings/reports
    const recentBookingUsers = await this.prisma.booking.findMany({
      where: { updatedAt: { gte: since } },
      select: { customerId: true },
      distinct: ['customerId'],
      take: 100,
    })

    for (const u of recentBookingUsers) {
      const raised = await this.riskService.evaluateUserOperationalSignals(u.customerId)
      for (const f of raised) {
        detectedFlags.push({
          id: f.id,
          flagKey: `${f.entityType}:${f.signalType}:${f.id.slice(0, 8)}`,
          entityType: f.entityType,
          signalType: f.signalType,
          severity: f.severity,
          score: f.score,
          summary: f.summary,
          layer: 'LAYER_1_DETERMINISTIC_RULES',
        })
      }
    }

    // Layer 1B: Statistical booking burst detection (z-score over 24h vs user cohort)
    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const bookingsLast24hByUser = await this.prisma.booking.groupBy({
      by: ['customerId'],
      where: { createdAt: { gte: last24h } },
      _count: { _all: true },
    })

    if (bookingsLast24hByUser.length > 0) {
      const counts = bookingsLast24hByUser.map((b) => b._count._all)
      const mean = counts.reduce((s, c) => s + c, 0) / counts.length
      const variance = counts.reduce((s, c) => s + (c - mean) ** 2, 0) / counts.length
      const stdDev = Math.sqrt(variance)

      for (const row of bookingsLast24hByUser) {
        const zScore = stdDev > 0 ? (row._count._all - mean) / stdDev : 0
        if (row._count._all >= 6 && (stdDev === 0 || zScore >= 2.0)) {
          const flag = await this.riskService.raiseFlagIfThresholdMet({
            entityType: 'USER',
            entityId: row.customerId,
            userId: row.customerId,
            signalType: RiskSignalType.SUSPICIOUS_RESERVATION_PATTERN,
            severity: row._count._all >= 10 ? RiskSeverity.HIGH : RiskSeverity.MEDIUM,
            score: Math.min(95, Math.round(55 + row._count._all * 3)),
            summary: `Unusual booking burst: ${row._count._all} bookings created within 24 hours (cohort avg ${mean.toFixed(1)}, z-score ${zScore.toFixed(2)}).`,
            details: {
              bookings24h: row._count._all,
              cohortMean: Number(mean.toFixed(2)),
              zScore: Number(zScore.toFixed(2)),
              detectionLayer: 'LAYER_2_STATISTICAL',
            },
          })
          detectedFlags.push({
            id: flag.id,
            flagKey: `USER:BURST:${flag.id.slice(0, 8)}`,
            entityType: flag.entityType,
            signalType: flag.signalType,
            severity: flag.severity,
            score: flag.score,
            summary: flag.summary,
            layer: 'LAYER_2_STATISTICAL',
          })
        }
      }
    }

    // Layer 1C: Unusual listing price swings (>2.5x jump or >70% sudden drop in ListingPricingHistory)
    const priceChanges = await this.prisma.listingPricingHistory.findMany({
      where: {
        createdAt: { gte: since },
        previousHourlyRatePaise: { not: null },
      },
      include: { listing: { select: { id: true, title: true } } },
      take: 100,
    })

    for (const change of priceChanges) {
      const prev = change.previousHourlyRatePaise ?? 0
      if (prev <= 0) continue
      const ratio = change.newHourlyRatePaise / prev
      if (ratio >= 2.5 || ratio <= 0.3) {
        const flag = await this.riskService.raiseFlagIfThresholdMet({
          entityType: 'LISTING',
          entityId: change.listingId,
          listingId: change.listingId,
          signalType: RiskSignalType.UNUSUAL_PRICE_CHANGE,
          severity: ratio >= 4 || ratio <= 0.2 ? RiskSeverity.HIGH : RiskSeverity.MEDIUM,
          score: ratio >= 4 || ratio <= 0.2 ? 82 : 64,
          summary: `Unusual listing price change on "${change.listing.title}": hourly rate changed by ${(ratio * 100 - 100).toFixed(0)}% (previous ${prev} paise -> new ${change.newHourlyRatePaise} paise).`,
          details: {
            pricingHistoryId: change.id,
            previousHourlyRatePaise: prev,
            newHourlyRatePaise: change.newHourlyRatePaise,
            changeRatio: Number(ratio.toFixed(2)),
            source: change.source,
            detectionLayer: 'LAYER_1_DETERMINISTIC_RULES',
          },
        })
        detectedFlags.push({
          id: flag.id,
          flagKey: `LISTING:PRICE:${flag.id.slice(0, 8)}`,
          entityType: flag.entityType,
          signalType: flag.signalType,
          severity: flag.severity,
          score: flag.score,
          summary: flag.summary,
          layer: 'LAYER_1_DETERMINISTIC_RULES',
        })
      }
    }

    // Layer 1D: High-volume duplicate reports on the same target within window
    const groupedReports = await this.prisma.marketplaceReport.groupBy({
      by: ['targetType', 'targetId'],
      where: { createdAt: { gte: since } },
      _count: { _all: true },
    })

    for (const grp of groupedReports) {
      if (grp._count._all >= 3) {
        const isListing = grp.targetType === 'LISTING'
        const flag = await this.riskService.raiseFlagIfThresholdMet({
          entityType: isListing ? 'LISTING' : 'USER',
          entityId: grp.targetId,
          listingId: isListing ? grp.targetId : null,
          userId: !isListing && (grp.targetType === 'OWNER' || grp.targetType === 'CUSTOMER') ? grp.targetId : null,
          signalType: RiskSignalType.HIGH_VOLUME_DUPLICATE_REPORTS,
          severity: grp._count._all >= 5 ? RiskSeverity.HIGH : RiskSeverity.MEDIUM,
          score: Math.min(92, 50 + grp._count._all * 8),
          summary: `High-volume reports detected: ${grp._count._all} reports filed against ${grp.targetType} within ${params.windowDays} days.`,
          details: {
            targetType: grp.targetType,
            reportCount: grp._count._all,
            windowDays: params.windowDays,
            detectionLayer: 'LAYER_1_DETERMINISTIC_RULES',
          },
        })
        detectedFlags.push({
          id: flag.id,
          flagKey: `${grp.targetType}:REPORTS:${flag.id.slice(0, 8)}`,
          entityType: flag.entityType,
          signalType: flag.signalType,
          severity: flag.severity,
          score: flag.score,
          summary: flag.summary,
          layer: 'LAYER_1_DETERMINISTIC_RULES',
        })
      }
    }

    // Layer 2: Optional AI-assisted advisory ranking across open/detected flags (strictly anonymized!)
    let aiPrioritization: Array<{ flagKey: string; priorityRank: number; advisoryNote: string }> = []
    let aiEnhanced = false

    if (params.includeAiRanking && detectedFlags.length > 0) {
      const anonymizedCandidates = detectedFlags.slice(0, 20).map((f) => ({
        flagKey: f.flagKey,
        entityType: f.entityType,
        signalType: f.signalType,
        severity: f.severity,
        score: f.score,
        layer: f.layer,
      }))

      const aiRes = await this.aiService.generateStructuredWithFallback({
        context: {
          feature: AIFeatureType.ANOMALY_DETECTION,
          userId: params.adminUserId,
          userRole: Role.ADMIN,
          useLightweightModel: true,
          bypassCache: true,
        },
        systemPrompt: this.promptService.buildAnomalyRankSystemPrompt(),
        userPrompt: `Prioritize these anonymized operational anomaly alerts for human review:\n${JSON.stringify(anonymizedCandidates)}`,
        schema: llmAnomalyRankOutputSchema,
        fallback: () => ({
          rankedAnomalies: [...detectedFlags]
            .sort((a, b) => b.score - a.score)
            .slice(0, 20)
            .map((f, idx) => ({
              flagKey: f.flagKey,
              priorityRank: idx + 1,
              advisoryNote: `Advisory ${f.severity} signal (${f.signalType}) scored ${f.score}/100 for human admin investigation.`,
            })),
        }),
      })
      aiPrioritization = aiRes.data.rankedAnomalies
      aiEnhanced = aiRes.aiEnhanced
    }

    await this.auditService.record({
      actorUserId: params.adminUserId,
      action: 'AI_ANOMALY_SCAN_EXECUTED',
      entityType: 'OPERATIONAL_RISK_SCAN',
      entityId: `scan-${Date.now()}`,
      reason: `Admin triggered two-layer anomaly scan (${params.windowDays}d window).`,
      after: {
        windowDays: params.windowDays,
        flagsDetectedOrUpdated: detectedFlags.length,
        aiEnhanced,
      },
    })

    return {
      windowDays: params.windowDays,
      flagsDetectedOrUpdated: detectedFlags.length,
      detectedFlags,
      aiPrioritization,
      aiEnhanced,
      advisoryNotice:
        'Anomaly scores are strictly advisory signals for human Admin review. They are never proof of fraud and never trigger automatic account suspension.',
    }
  }
}
