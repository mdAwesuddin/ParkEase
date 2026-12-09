import {
  BookingStatus,
  PaymentAttemptStatus,
  RiskFlagStatus,
  RiskSeverity,
  RiskSignalType,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { EmailService } from '../email/email.service.js'
import type { AdminAuditService } from './audit.service.js'

/**
 * Rules-based operational risk & fraud flagging service.
 * Strictly advisory for administrator review: NEVER auto-bans or auto-suspends accounts.
 */
export class OperationalRiskService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly audit: AdminAuditService
  private readonly emailService: EmailService

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    audit: AdminAuditService
    emailService: EmailService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.audit = deps.audit
    this.emailService = deps.emailService
  }

  async raiseFlagIfThresholdMet(input: {
    entityType: 'USER' | 'LISTING' | 'BOOKING'
    entityId: string
    userId?: string | null
    listingId?: string | null
    signalType: RiskSignalType
    severity: RiskSeverity
    score: number
    summary: string
    details?: Record<string, unknown>
  }) {
    const existingOpen = await this.prisma.operationalRiskFlag.findFirst({
      where: {
        entityType: input.entityType,
        entityId: input.entityId,
        signalType: input.signalType,
        status: { in: [RiskFlagStatus.OPEN, RiskFlagStatus.ESCALATED] },
      },
    })

    if (existingOpen) {
      return this.prisma.operationalRiskFlag.update({
        where: { id: existingOpen.id },
        data: {
          severity: input.severity,
          score: Math.min(100, Math.max(0, input.score)),
          summary: input.summary,
          detailsJson: (input.details ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      })
    }

    const flag = await this.prisma.operationalRiskFlag.create({
      data: {
        entityType: input.entityType,
        entityId: input.entityId,
        userId: input.userId ?? null,
        listingId: input.listingId ?? null,
        signalType: input.signalType,
        severity: input.severity,
        status: RiskFlagStatus.OPEN,
        score: Math.min(100, Math.max(0, input.score)),
        summary: input.summary,
        detailsJson: (input.details ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    })

    if (input.severity === RiskSeverity.HIGH && this.config.ADMIN_ALERT_EMAIL) {
      await this.emailService.sendTrustOpsNotificationSafe({
        to: this.config.ADMIN_ALERT_EMAIL,
        eventType: 'ADMIN_RISK_FLAG_ELEVATED',
        dedupeKey: `risk:${flag.id}`,
        details: {
          subject: `High-Severity Operational Risk Flag (${input.signalType})`,
          heading: 'Elevated Operational Risk Signal Requires Review',
          summary: input.summary,
          reference: flag.id,
          status: flag.severity,
        },
      })
    }

    return flag
  }

  /**
   * Evaluates configurable rules-based operational thresholds over a 30-day rolling window.
   */
  async evaluateUserOperationalSignals(userId: string) {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const [cancelledCount, noShowCount, failedPaymentCount, reportCount] = await Promise.all([
      this.prisma.booking.count({
        where: { customerId: userId, status: BookingStatus.CANCELLED, updatedAt: { gte: since } },
      }),
      this.prisma.booking.count({
        where: { customerId: userId, status: BookingStatus.NO_SHOW, updatedAt: { gte: since } },
      }),
      this.prisma.paymentRecord.count({
        where: {
          customerId: userId,
          attemptStatus: PaymentAttemptStatus.FAILED,
          createdAt: { gte: since },
        },
      }),
      this.prisma.marketplaceReport.count({
        where: { reportedUserId: userId, createdAt: { gte: since } },
      }),
    ])

    const generated = []

    if (cancelledCount >= this.config.RISK_CANCELLATION_THRESHOLD) {
      generated.push(
        await this.raiseFlagIfThresholdMet({
          entityType: 'USER',
          entityId: userId,
          userId,
          signalType: RiskSignalType.EXCESSIVE_CANCELLATIONS,
          severity:
            cancelledCount >= this.config.RISK_CANCELLATION_THRESHOLD * 2
              ? RiskSeverity.HIGH
              : RiskSeverity.MEDIUM,
          score: Math.min(95, 45 + cancelledCount * 8),
          summary: `User cancelled ${cancelledCount} bookings within the last 30 days (threshold: ${this.config.RISK_CANCELLATION_THRESHOLD}).`,
          details: { cancelledCount, threshold: this.config.RISK_CANCELLATION_THRESHOLD, windowDays: 30 },
        }),
      )
    }

    if (noShowCount >= this.config.RISK_NO_SHOW_THRESHOLD) {
      generated.push(
        await this.raiseFlagIfThresholdMet({
          entityType: 'USER',
          entityId: userId,
          userId,
          signalType: RiskSignalType.REPEATED_NO_SHOWS,
          severity: RiskSeverity.MEDIUM,
          score: Math.min(90, 40 + noShowCount * 12),
          summary: `User recorded ${noShowCount} no-show bookings within 30 days (threshold: ${this.config.RISK_NO_SHOW_THRESHOLD}).`,
          details: { noShowCount, threshold: this.config.RISK_NO_SHOW_THRESHOLD, windowDays: 30 },
        }),
      )
    }

    if (failedPaymentCount >= this.config.RISK_FAILED_PAYMENT_THRESHOLD) {
      generated.push(
        await this.raiseFlagIfThresholdMet({
          entityType: 'USER',
          entityId: userId,
          userId,
          signalType: RiskSignalType.REPEATED_FAILED_PAYMENTS,
          severity:
            failedPaymentCount >= this.config.RISK_FAILED_PAYMENT_THRESHOLD * 2
              ? RiskSeverity.HIGH
              : RiskSeverity.MEDIUM,
          score: Math.min(95, 50 + failedPaymentCount * 7),
          summary: `User has ${failedPaymentCount} failed payment attempts within 30 days (threshold: ${this.config.RISK_FAILED_PAYMENT_THRESHOLD}).`,
          details: { failedPaymentCount, threshold: this.config.RISK_FAILED_PAYMENT_THRESHOLD, windowDays: 30 },
        }),
      )
    }

    if (reportCount >= this.config.RISK_REPORT_THRESHOLD) {
      generated.push(
        await this.raiseFlagIfThresholdMet({
          entityType: 'USER',
          entityId: userId,
          userId,
          signalType: RiskSignalType.MULTIPLE_REPORTS,
          severity: RiskSeverity.HIGH,
          score: Math.min(95, 55 + reportCount * 10),
          summary: `Account received ${reportCount} marketplace reports within 30 days (threshold: ${this.config.RISK_REPORT_THRESHOLD}).`,
          details: { reportCount, threshold: this.config.RISK_REPORT_THRESHOLD, windowDays: 30 },
        }),
      )
    }

    return generated
  }

  async listFlags(query: {
    status?: RiskFlagStatus
    severity?: RiskSeverity
    signalType?: RiskSignalType
    page: number
    limit: number
  }) {
    const where: Prisma.OperationalRiskFlagWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.severity ? { severity: query.severity } : {}),
      ...(query.signalType ? { signalType: query.signalType } : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [flags, total, openCount, escalatedCount, highCount] = await Promise.all([
      this.prisma.operationalRiskFlag.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, accountStatus: true } },
          listing: { select: { id: true, title: true, status: true } },
          reviewedBy: { select: { id: true, email: true } },
        },
        orderBy: [{ status: 'asc' }, { severity: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.operationalRiskFlag.count({ where }),
      this.prisma.operationalRiskFlag.count({ where: { status: RiskFlagStatus.OPEN } }),
      this.prisma.operationalRiskFlag.count({ where: { status: RiskFlagStatus.ESCALATED } }),
      this.prisma.operationalRiskFlag.count({
        where: { status: { in: [RiskFlagStatus.OPEN, RiskFlagStatus.ESCALATED] }, severity: RiskSeverity.HIGH },
      }),
    ])

    return {
      flags: flags.map((f) => ({
        id: f.id,
        entityType: f.entityType,
        entityId: f.entityId,
        userId: f.userId,
        userEmail: f.user?.email ?? null,
        userAccountStatus: f.user?.accountStatus ?? null,
        listingId: f.listingId,
        listingTitle: f.listing?.title ?? null,
        signalType: f.signalType,
        severity: f.severity,
        status: f.status,
        score: f.score,
        summary: f.summary,
        details: f.detailsJson,
        reviewedByEmail: f.reviewedBy?.email ?? null,
        reviewNote: f.reviewNote,
        reviewedAt: f.reviewedAt?.toISOString() ?? null,
        createdAt: f.createdAt.toISOString(),
      })),
      summary: {
        open: openCount,
        escalated: escalatedCount,
        highSeverityActive: highCount,
        thresholds: {
          cancellations30d: this.config.RISK_CANCELLATION_THRESHOLD,
          failedPayments30d: this.config.RISK_FAILED_PAYMENT_THRESHOLD,
          reports30d: this.config.RISK_REPORT_THRESHOLD,
          noShows30d: this.config.RISK_NO_SHOW_THRESHOLD,
        },
      },
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }

  async reviewFlag(
    adminUserId: string,
    flagId: string,
    input: { status: RiskFlagStatus; note: string },
  ) {
    const existing = await this.prisma.operationalRiskFlag.findUnique({ where: { id: flagId } })
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Operational risk flag not found.')
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.operationalRiskFlag.update({
        where: { id: flagId },
        data: {
          status: input.status,
          reviewNote: input.note,
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
      })

      await this.audit.record(
        {
          actorUserId: adminUserId,
          action: 'RISK_FLAG_REVIEWED',
          entityType: 'OPERATIONAL_RISK_FLAG',
          entityId: flagId,
          reason: input.note,
          before: { status: existing.status },
          after: { status: next.status, signalType: existing.signalType },
        },
        tx,
      )

      return next
    })

    return {
      id: updated.id,
      status: updated.status,
      reviewNote: updated.reviewNote,
      reviewedAt: updated.reviewedAt?.toISOString() ?? null,
    }
  }
}
