import type { Prisma, PrismaClient } from '@prisma/client'

export type AuditTxClient = PrismaClient | Prisma.TransactionClient

export interface RecordAdminAuditInput {
  actorUserId?: string | null
  action: string
  entityType: string
  entityId: string
  correlationId?: string | null
  reason?: string | null
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
}

const REDACTED_KEYS = new Set([
  'otp',
  'otphash',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'password',
  'signature',
  'storagekey',
  'buffer',
  'documentbytes',
])

function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeAuditValue(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]'
      } else {
        out[key] = sanitizeAuditValue(val, depth + 1)
      }
    }
    return out
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}…`
  }
  return value
}

/**
 * Append-only operational audit service for administrative accountability.
 * Complements Phase 5 PaymentAuditLog without duplicating financial audit trails.
 * Audit entries are immutable through all regular APIs.
 */
export class AdminAuditService {
  private readonly prisma: PrismaClient

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  async record(input: RecordAdminAuditInput, tx?: AuditTxClient) {
    const db = tx ?? this.prisma
    return db.adminAuditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        correlationId: input.correlationId ?? null,
        reason: input.reason ?? null,
        beforeJson: input.before
          ? (sanitizeAuditValue(input.before) as Prisma.InputJsonValue)
          : undefined,
        afterJson: input.after
          ? (sanitizeAuditValue(input.after) as Prisma.InputJsonValue)
          : undefined,
      },
    })
  }

  async listAuditLogs(query: {
    action?: string
    entityType?: string
    entityId?: string
    actorUserId?: string
    dateFrom?: string
    dateTo?: string
    page: number
    limit: number
  }) {
    const where: Prisma.AdminAuditLogWhereInput = {
      ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            createdAt: {
              ...(query.dateFrom ? { gte: new Date(`${query.dateFrom}T00:00:00.000Z`) } : {}),
              ...(query.dateTo ? { lte: new Date(`${query.dateTo}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    }

    const skip = (query.page - 1) * query.limit
    const [logs, total] = await Promise.all([
      this.prisma.adminAuditLog.findMany({
        where,
        include: {
          actor: {
            select: {
              id: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.adminAuditLog.count({ where }),
    ])

    return {
      logs: logs.map((log) => ({
        id: log.id,
        actorUserId: log.actorUserId,
        actorEmail: log.actor?.email ?? null,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        correlationId: log.correlationId,
        reason: log.reason,
        before: log.beforeJson,
        after: log.afterJson,
        createdAt: log.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    }
  }
}
