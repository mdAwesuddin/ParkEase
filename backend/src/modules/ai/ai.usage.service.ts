import crypto from 'node:crypto'
import {
  AIFeatureType,
  AIProviderType,
  type Prisma,
  type PrismaClient,
  type Role,
} from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type { RedisService } from '../infra/redis.service.js'
import type { AdminAuditService } from '../trust-ops/audit.service.js'
import {
  ALL_AI_FEATURES,
  type AIFeatureToggleMap,
  type AIProviderName,
  type EffectiveAISettings,
} from './ai.types.js'

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

// Conservative reference token pricing in micro-USD per 1,000 tokens (1 USD = 1_000_000 micros)
const MODEL_COST_PER_1K_TOKENS_MICROS: Record<string, { input: number; output: number }> = {
  'gemini-3.5-flash-lite': { input: 75, output: 300 },
  'gemini-3.5-flash': { input: 150, output: 600 },
  'gemini-2.5-flash': { input: 150, output: 600 },
  'gemini-2.5-flash-lite': { input: 75, output: 300 },
  'gemini-2.0-flash': { input: 100, output: 400 },
  'gemini-2.5-pro': { input: 1250, output: 5000 },
  'gpt-4o-mini': { input: 150, output: 600 },
  'gpt-4o': { input: 2500, output: 10000 },
  'gpt-4.1-mini': { input: 400, output: 1600 },
}

export function estimateCostUsdMicros(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const key = Object.keys(MODEL_COST_PER_1K_TOKENS_MICROS).find((k) =>
    model.toLowerCase().includes(k),
  )
  const rates = key ? MODEL_COST_PER_1K_TOKENS_MICROS[key] : { input: 200, output: 800 }
  const inputMicros = (promptTokens / 1000) * rates.input
  const outputMicros = (completionTokens / 1000) * rates.output
  return Math.max(0, Math.round(inputMicros + outputMicros))
}

export function buildDefaultFeatureToggleMap(enabled = true): AIFeatureToggleMap {
  return ALL_AI_FEATURES.reduce((acc, feature) => {
    acc[feature] = enabled
    return acc
  }, {} as AIFeatureToggleMap)
}

/**
 * Centralized AI settings, quota/usage enforcement, cost tracking, and
 * strictly user-isolated response caching.
 */
export class AIUsageService {
  private readonly prisma: PrismaClient
  private readonly config: AppEnv
  private readonly audit?: AdminAuditService
  private readonly redis?: RedisService
  private readonly cache = new Map<string, CacheEntry<unknown>>()
  private readonly maxCacheEntries = 500

  constructor(deps: {
    prisma: PrismaClient
    config: AppEnv
    audit?: AdminAuditService
    redis?: RedisService
  }) {
    this.prisma = deps.prisma
    this.config = deps.config
    this.audit = deps.audit
    this.redis = deps.redis
  }

  private parseFeatureMap(raw: unknown): AIFeatureToggleMap {
    const defaults = buildDefaultFeatureToggleMap(true)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return defaults
    }
    const obj = raw as Record<string, unknown>
    for (const feature of ALL_AI_FEATURES) {
      if (typeof obj[feature] === 'boolean') {
        defaults[feature] = obj[feature] as boolean
      }
    }
    return defaults
  }

  async getEffectiveSettings(): Promise<EffectiveAISettings> {
    const row = await this.prisma.aISettingsConfig.findUnique({
      where: { configKey: 'default' },
    })

    const provider = (this.config.AI_PROVIDER || 'disabled') as AIProviderName
    const apiKeyConfigured = Boolean(this.config.AI_API_KEY && this.config.AI_API_KEY.length >= 8)

    if (!row) {
      return {
        aiEnabled: this.config.AI_ENABLED,
        provider,
        model: this.config.AI_MODEL || 'none',
        lightweightModel: this.config.AI_LIGHTWEIGHT_MODEL || this.config.AI_MODEL || 'none',
        enabledFeatures: buildDefaultFeatureToggleMap(true),
        dailyGlobalRequestLimit: this.config.AI_MAX_GLOBAL_REQUESTS_PER_DAY,
        dailyPerUserRequestLimit: this.config.AI_MAX_REQUESTS_PER_USER_PER_DAY,
        maxInputChars: this.config.AI_MAX_INPUT_CHARS,
        maxOutputTokens: this.config.AI_MAX_OUTPUT_TOKENS,
        requestTimeoutMs: this.config.AI_REQUEST_TIMEOUT_MS,
        maxRetries: this.config.AI_MAX_RETRIES,
        cacheEnabled: this.config.AI_CACHE_ENABLED,
        cacheTtlSeconds: this.config.AI_CACHE_TTL_SECONDS,
        personalizationEnabled: this.config.AI_PERSONALIZATION_ENABLED,
        conversationRetentionDays: this.config.AI_CONVERSATION_RETENTION_DAYS,
        apiKeyConfigured,
      }
    }

    return {
      aiEnabled: row.aiEnabled,
      provider,
      model: this.config.AI_MODEL || 'none',
      lightweightModel: this.config.AI_LIGHTWEIGHT_MODEL || this.config.AI_MODEL || 'none',
      enabledFeatures: this.parseFeatureMap(row.enabledFeaturesJson),
      dailyGlobalRequestLimit: row.dailyGlobalRequestLimit,
      dailyPerUserRequestLimit: row.dailyPerUserRequestLimit,
      maxInputChars: row.maxInputChars,
      maxOutputTokens: row.maxOutputTokens,
      requestTimeoutMs: row.requestTimeoutMs,
      maxRetries: this.config.AI_MAX_RETRIES,
      cacheEnabled: row.cacheEnabled,
      cacheTtlSeconds: row.cacheTtlSeconds,
      personalizationEnabled: row.personalizationEnabled,
      conversationRetentionDays: row.conversationRetentionDays,
      apiKeyConfigured,
    }
  }

  async updateSettings(
    adminUserId: string,
    input: {
      aiEnabled?: boolean
      enabledFeatures?: Partial<AIFeatureToggleMap>
      dailyGlobalRequestLimit?: number
      dailyPerUserRequestLimit?: number
      maxInputChars?: number
      maxOutputTokens?: number
      requestTimeoutMs?: number
      cacheEnabled?: boolean
      cacheTtlSeconds?: number
      personalizationEnabled?: boolean
      conversationRetentionDays?: number
      reason: string
    },
  ): Promise<EffectiveAISettings> {
    const before = await this.getEffectiveSettings()
    const mergedFeatures: AIFeatureToggleMap = {
      ...before.enabledFeatures,
      ...input.enabledFeatures,
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.aISettingsConfig.upsert({
        where: { configKey: 'default' },
        create: {
          configKey: 'default',
          aiEnabled: input.aiEnabled ?? before.aiEnabled,
          enabledFeaturesJson: mergedFeatures as Prisma.InputJsonValue,
          dailyGlobalRequestLimit: input.dailyGlobalRequestLimit ?? before.dailyGlobalRequestLimit,
          dailyPerUserRequestLimit:
            input.dailyPerUserRequestLimit ?? before.dailyPerUserRequestLimit,
          maxInputChars: input.maxInputChars ?? before.maxInputChars,
          maxOutputTokens: input.maxOutputTokens ?? before.maxOutputTokens,
          requestTimeoutMs: input.requestTimeoutMs ?? before.requestTimeoutMs,
          cacheEnabled: input.cacheEnabled ?? before.cacheEnabled,
          cacheTtlSeconds: input.cacheTtlSeconds ?? before.cacheTtlSeconds,
          personalizationEnabled: input.personalizationEnabled ?? before.personalizationEnabled,
          conversationRetentionDays:
            input.conversationRetentionDays ?? before.conversationRetentionDays,
          updatedByAdminId: adminUserId,
        },
        update: {
          aiEnabled: input.aiEnabled ?? before.aiEnabled,
          enabledFeaturesJson: mergedFeatures as Prisma.InputJsonValue,
          dailyGlobalRequestLimit: input.dailyGlobalRequestLimit ?? before.dailyGlobalRequestLimit,
          dailyPerUserRequestLimit:
            input.dailyPerUserRequestLimit ?? before.dailyPerUserRequestLimit,
          maxInputChars: input.maxInputChars ?? before.maxInputChars,
          maxOutputTokens: input.maxOutputTokens ?? before.maxOutputTokens,
          requestTimeoutMs: input.requestTimeoutMs ?? before.requestTimeoutMs,
          cacheEnabled: input.cacheEnabled ?? before.cacheEnabled,
          cacheTtlSeconds: input.cacheTtlSeconds ?? before.cacheTtlSeconds,
          personalizationEnabled: input.personalizationEnabled ?? before.personalizationEnabled,
          conversationRetentionDays:
            input.conversationRetentionDays ?? before.conversationRetentionDays,
          updatedByAdminId: adminUserId,
        },
      })

      if (this.audit) {
        await this.audit.record(
          {
            actorUserId: adminUserId,
            action: 'AI_SETTINGS_UPDATED',
            entityType: 'AI_SETTINGS',
            entityId: 'default',
            reason: input.reason,
            before: {
              aiEnabled: before.aiEnabled,
              enabledFeatures: before.enabledFeatures,
              dailyGlobalRequestLimit: before.dailyGlobalRequestLimit,
              dailyPerUserRequestLimit: before.dailyPerUserRequestLimit,
              maxInputChars: before.maxInputChars,
              maxOutputTokens: before.maxOutputTokens,
              cacheEnabled: before.cacheEnabled,
              personalizationEnabled: before.personalizationEnabled,
            },
            after: {
              aiEnabled: input.aiEnabled ?? before.aiEnabled,
              enabledFeatures: mergedFeatures,
              dailyGlobalRequestLimit:
                input.dailyGlobalRequestLimit ?? before.dailyGlobalRequestLimit,
              dailyPerUserRequestLimit:
                input.dailyPerUserRequestLimit ?? before.dailyPerUserRequestLimit,
              maxInputChars: input.maxInputChars ?? before.maxInputChars,
              maxOutputTokens: input.maxOutputTokens ?? before.maxOutputTokens,
              cacheEnabled: input.cacheEnabled ?? before.cacheEnabled,
              personalizationEnabled:
                input.personalizationEnabled ?? before.personalizationEnabled,
            },
          },
          tx,
        )
      }
    })

    // Clear cache when settings change so disabled features/toggles take effect immediately
    this.cache.clear()
    return this.getEffectiveSettings()
  }

  /**
   * Enforces daily global and per-user quotas strictly against real non-cached provider calls.
   */
  async assertWithinDailyQuota(params: {
    userId?: string | null
    settings: EffectiveAISettings
  }): Promise<void> {
    const startOfUtcDay = new Date()
    startOfUtcDay.setUTCHours(0, 0, 0, 0)

    const globalUsed = await this.prisma.aIUsageRecord.count({
      where: {
        createdAt: { gte: startOfUtcDay },
        cached: false,
        fallbackUsed: false,
      },
    })

    if (globalUsed >= params.settings.dailyGlobalRequestLimit) {
      throw new AppError(
        429,
        'AI_USAGE_LIMIT_EXCEEDED',
        'Daily platform AI request quota has been reached. Core parking features remain available.',
      )
    }

    if (params.userId) {
      const userUsed = await this.prisma.aIUsageRecord.count({
        where: {
          userId: params.userId,
          createdAt: { gte: startOfUtcDay },
          cached: false,
          fallbackUsed: false,
        },
      })
      if (userUsed >= params.settings.dailyPerUserRequestLimit) {
        throw new AppError(
          429,
          'AI_USAGE_LIMIT_EXCEEDED',
          `You have reached your daily AI request limit (${params.settings.dailyPerUserRequestLimit}). Standard search and booking remain fully available.`,
        )
      }
    }
  }

  async recordUsage(input: {
    userId?: string | null
    userRole?: Role | null
    feature: AIFeatureType
    provider: AIProviderType
    model: string
    promptTokens?: number
    completionTokens?: number
    totalTokens?: number
    durationMs?: number
    success: boolean
    cached?: boolean
    fallbackUsed?: boolean
    errorCode?: string | null
  }): Promise<void> {
    const promptTokens = input.promptTokens ?? 0
    const completionTokens = input.completionTokens ?? 0
    const totalTokens = input.totalTokens ?? promptTokens + completionTokens
    const estimatedCostUsdMicros = input.cached || input.fallbackUsed
      ? 0
      : estimateCostUsdMicros(input.model, promptTokens, completionTokens)

    try {
      await this.prisma.aIUsageRecord.create({
        data: {
          userId: input.userId ?? null,
          userRole: input.userRole ?? null,
          feature: input.feature,
          provider: input.provider,
          model: input.model.slice(0, 120),
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsdMicros,
          durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
          success: input.success,
          cached: Boolean(input.cached),
          fallbackUsed: Boolean(input.fallbackUsed),
          errorCode: input.errorCode ?? null,
        },
      })
    } catch {
      // Usage telemetry failure must never break user-facing parking flows
    }
  }

  /**
   * Builds a strictly scope-isolated cache key.
   * Authenticated user requests are ALWAYS isolated by userId so cache entries never leak cross-user.
   */
  buildScopedCacheKey(params: {
    feature: AIFeatureType
    userId?: string | null
    rawKey: string
  }): string {
    const scope = params.userId ? `user:${params.userId}` : 'public'
    const digest = crypto.createHash('sha256').update(params.rawKey).digest('hex')
    return `${scope}:${params.feature}:${digest}`
  }

  getCached<T>(key: string): T | null {
    const entry = this.cache.get(key)
    if (!entry) {
      return null
    }
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key)
      return null
    }
    return entry.value as T
  }

  async getCachedAsync<T>(key: string): Promise<T | null> {
    const local = this.getCached<T>(key)
    if (local !== null) return local
    if (this.redis?.isConnected()) {
      const remote = await this.redis.getJson<T>(`ai-cache:${key}`)
      if (remote !== null) {
        this.setCachedLocalOnly(key, remote, this.config.AI_CACHE_TTL_SECONDS)
        return remote
      }
    }
    return null
  }

  private setCachedLocalOnly<T>(key: string, value: T, ttlSeconds: number): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) {
        this.cache.delete(oldestKey)
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    })
  }

  setCached<T>(key: string, value: T, ttlSeconds: number): void {
    this.setCachedLocalOnly(key, value, ttlSeconds)
    if (this.redis?.isConnected()) {
      void this.redis.setJson(`ai-cache:${key}`, value, ttlSeconds)
    }
  }

  clearCache(): void {
    this.cache.clear()
  }

  async getUsageSummary(query: { days: number; feature?: AIFeatureType }) {
    const since = new Date(Date.now() - query.days * 24 * 60 * 60 * 1000)
    const where: Prisma.AIUsageRecordWhereInput = {
      createdAt: { gte: since },
      ...(query.feature ? { feature: query.feature } : {}),
    }

    const [records, settings] = await Promise.all([
      this.prisma.aIUsageRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 2000,
      }),
      this.getEffectiveSettings(),
    ])

    let totalRequests = 0
    let providerCalls = 0
    let cachedHits = 0
    let fallbackCount = 0
    let failedCount = 0
    let totalPromptTokens = 0
    let totalCompletionTokens = 0
    let totalTokens = 0
    let totalEstimatedCostUsdMicros = 0
    let totalDurationMs = 0

    const byFeature = new Map<
      string,
      {
        feature: string
        requests: number
        cached: number
        fallbacks: number
        failures: number
        totalTokens: number
        estimatedCostUsdMicros: number
      }
    >()

    const byProvider = new Map<
      string,
      { provider: string; model: string; requests: number; totalTokens: number; estimatedCostUsdMicros: number }
    >()

    for (const r of records) {
      totalRequests += 1
      if (r.cached) cachedHits += 1
      if (r.fallbackUsed) fallbackCount += 1
      if (!r.success) failedCount += 1
      if (!r.cached && !r.fallbackUsed) providerCalls += 1
      totalPromptTokens += r.promptTokens
      totalCompletionTokens += r.completionTokens
      totalTokens += r.totalTokens
      totalEstimatedCostUsdMicros += r.estimatedCostUsdMicros
      totalDurationMs += r.durationMs

      const feat = byFeature.get(r.feature) ?? {
        feature: r.feature,
        requests: 0,
        cached: 0,
        fallbacks: 0,
        failures: 0,
        totalTokens: 0,
        estimatedCostUsdMicros: 0,
      }
      feat.requests += 1
      if (r.cached) feat.cached += 1
      if (r.fallbackUsed) feat.fallbacks += 1
      if (!r.success) feat.failures += 1
      feat.totalTokens += r.totalTokens
      feat.estimatedCostUsdMicros += r.estimatedCostUsdMicros
      byFeature.set(r.feature, feat)

      const provKey = `${r.provider}:${r.model}`
      const prov = byProvider.get(provKey) ?? {
        provider: r.provider,
        model: r.model,
        requests: 0,
        totalTokens: 0,
        estimatedCostUsdMicros: 0,
      }
      prov.requests += 1
      prov.totalTokens += r.totalTokens
      prov.estimatedCostUsdMicros += r.estimatedCostUsdMicros
      byProvider.set(provKey, prov)
    }

    const startOfUtcDay = new Date()
    startOfUtcDay.setUTCHours(0, 0, 0, 0)
    const todayProviderCalls = records.filter(
      (r) => r.createdAt >= startOfUtcDay && !r.cached && !r.fallbackUsed,
    ).length

    return {
      windowDays: query.days,
      settings,
      totals: {
        totalRequests,
        providerCalls,
        todayProviderCalls,
        dailyGlobalLimit: settings.dailyGlobalRequestLimit,
        cachedHits,
        cacheHitRatePct: totalRequests > 0 ? Math.round((cachedHits / totalRequests) * 100) : 0,
        fallbackCount,
        failedCount,
        successRatePct:
          totalRequests > 0 ? Math.round(((totalRequests - failedCount) / totalRequests) * 100) : 100,
        totalPromptTokens,
        totalCompletionTokens,
        totalTokens,
        estimatedCostUsd: Number((totalEstimatedCostUsdMicros / 1_000_000).toFixed(6)),
        averageDurationMs: totalRequests > 0 ? Math.round(totalDurationMs / totalRequests) : 0,
      },
      byFeature: Array.from(byFeature.values()).sort((a, b) => b.requests - a.requests),
      byProvider: Array.from(byProvider.values()).sort((a, b) => b.requests - a.requests),
      recentEvents: records.slice(0, 30).map((r) => ({
        id: r.id,
        feature: r.feature,
        provider: r.provider,
        model: r.model,
        totalTokens: r.totalTokens,
        estimatedCostUsd: Number((r.estimatedCostUsdMicros / 1_000_000).toFixed(6)),
        durationMs: r.durationMs,
        success: r.success,
        cached: r.cached,
        fallbackUsed: r.fallbackUsed,
        errorCode: r.errorCode,
        createdAt: r.createdAt.toISOString(),
      })),
    }
  }
}
