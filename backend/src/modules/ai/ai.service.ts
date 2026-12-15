import { AIProviderType } from '@prisma/client'
import type { z } from 'zod'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import { AIGuardrailService } from './ai.guardrails.js'
import type { AIProviderRegistry } from './ai.provider.js'
import type { AIExecutionContext, EffectiveAISettings } from './ai.types.js'
import type { AIUsageService } from './ai.usage.service.js'

export interface StructuredAIResult<T> {
  data: T
  aiEnhanced: boolean
  fallbackUsed: boolean
  cached: boolean
  providerUsed: string
  fallbackReason?: string
}

export interface TextAIResult {
  text: string
  aiEnhanced: boolean
  fallbackUsed: boolean
  cached: boolean
  providerUsed: string
  fallbackReason?: string
}

/**
 * Core AI orchestration service.
 * Handles feature toggles, quotas, user-isolated caching, PII redaction,
 * secret scrubbing, timeouts, Zod output validation, and graceful deterministic fallback.
 */
export class AIService {
  private readonly config: AppEnv
  private readonly registry: AIProviderRegistry
  private readonly usage: AIUsageService
  public readonly guardrails: AIGuardrailService

  constructor(deps: {
    config: AppEnv
    registry: AIProviderRegistry
    usage: AIUsageService
    guardrails?: AIGuardrailService
  }) {
    this.config = deps.config
    this.registry = deps.registry
    this.usage = deps.usage
    this.guardrails = deps.guardrails ?? new AIGuardrailService()
  }

  private getKnownSecrets(): string[] {
    return [
      this.config.AI_API_KEY,
      this.config.JWT_ACCESS_SECRET,
      this.config.JWT_REFRESH_SECRET,
      this.config.OTP_HASH_SECRET,
      this.config.RAZORPAY_KEY_SECRET,
      this.config.RAZORPAY_WEBHOOK_SECRET,
    ].filter((s): s is string => Boolean(s && s.length >= 8))
  }

  async getPublicStatus(): Promise<{
    aiEnabled: boolean
    providerConfigured: boolean
    providerName: string
    personalizationEnabled: boolean
    enabledFeatures: EffectiveAISettings['enabledFeatures']
    maxInputChars: number
  }> {
    const settings = await this.usage.getEffectiveSettings()
    const provider = this.registry.getActiveProvider()
    return {
      aiEnabled: settings.aiEnabled && provider.isConfigured(),
      providerConfigured: provider.isConfigured(),
      providerName: provider.isConfigured() ? provider.name : 'disabled',
      personalizationEnabled: settings.personalizationEnabled,
      enabledFeatures: settings.enabledFeatures,
      maxInputChars: settings.maxInputChars,
    }
  }

  async getEffectiveSettings(): Promise<EffectiveAISettings> {
    return this.usage.getEffectiveSettings()
  }

  /**
   * Executes a structured JSON AI call validated strictly with Zod, falling back cleanly
   * to the deterministic fallback function whenever AI is disabled, quota-exhausted,
   * timed out, unavailable, or returns malformed JSON.
   */
  async generateStructuredWithFallback<T>(params: {
    context: AIExecutionContext
    systemPrompt: string
    userPrompt: string
    schema: z.ZodType<T, z.ZodTypeDef, unknown>
    fallback: () => T | Promise<T>
    temperature?: number
    maxOutputTokensOverride?: number
  }): Promise<StructuredAIResult<T>> {
    const settings = await this.usage.getEffectiveSettings()
    const provider = this.registry.getActiveProvider()
    const startedAt = Date.now()

    const featureEnabled = settings.enabledFeatures[params.context.feature] !== false
    if (!settings.aiEnabled || !featureEnabled || !provider.isConfigured()) {
      const data = await params.fallback()
      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: AIProviderType.DISABLED,
        model: 'deterministic-fallback',
        durationMs: Date.now() - startedAt,
        success: true,
        cached: false,
        fallbackUsed: true,
        errorCode: !featureEnabled ? 'AI_FEATURE_DISABLED' : 'AI_DISABLED',
      })
      return {
        data,
        aiEnhanced: false,
        fallbackUsed: true,
        cached: false,
        providerUsed: 'deterministic-fallback',
        fallbackReason: !featureEnabled
          ? 'This AI capability is currently disabled by administrator settings.'
          : 'AI provider is disabled or not configured; using deterministic Parqorbit engine.',
      }
    }

    const scopedCacheKey =
      settings.cacheEnabled && params.context.cacheKey && !params.context.bypassCache
        ? this.usage.buildScopedCacheKey({
            feature: params.context.feature,
            userId: params.context.userId,
            rawKey: params.context.cacheKey,
          })
        : null

    if (scopedCacheKey) {
      const cached = this.usage.getCached<T>(scopedCacheKey)
      if (cached !== null) {
        await this.usage.recordUsage({
          userId: params.context.userId,
          userRole: params.context.userRole,
          feature: params.context.feature,
          provider: provider.providerType,
          model: params.context.useLightweightModel
            ? provider.getLightweightModel()
            : provider.getDefaultModel(),
          durationMs: Date.now() - startedAt,
          success: true,
          cached: true,
          fallbackUsed: false,
        })
        return {
          data: cached,
          aiEnhanced: true,
          fallbackUsed: false,
          cached: true,
          providerUsed: provider.name,
        }
      }
    }

    try {
      await this.usage.assertWithinDailyQuota({
        userId: params.context.userId,
        settings,
      })
    } catch (error) {
      if (error instanceof AppError && error.code === 'AI_USAGE_LIMIT_EXCEEDED') {
        throw error
      }
      throw error
    }

    const model = params.context.useLightweightModel
      ? provider.getLightweightModel()
      : provider.getDefaultModel()

    const secrets = this.getKnownSecrets()
    const safeUserPrompt = this.guardrails.redactPiiAndSecretsForProvider(params.userPrompt, secrets)

    try {
      const result = await provider.generate({
        systemPrompt: params.systemPrompt,
        userPrompt: safeUserPrompt,
        model,
        maxOutputTokens: Math.min(
          settings.maxOutputTokens,
          params.maxOutputTokensOverride ?? settings.maxOutputTokens,
        ),
        temperature: params.temperature ?? 0.1,
        responseFormat: 'json',
        timeoutMs: settings.requestTimeoutMs,
      })

      const scrubbedText = this.guardrails.scrubSecrets(result.text, secrets)
      const parsed = this.guardrails.parseAndValidateJson(scrubbedText, params.schema)

      if (scopedCacheKey) {
        this.usage.setCached(scopedCacheKey, parsed, settings.cacheTtlSeconds)
      }

      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: result.provider,
        model: result.model,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        totalTokens: result.totalTokens,
        durationMs: result.durationMs,
        success: true,
        cached: false,
        fallbackUsed: false,
      })

      return {
        data: parsed,
        aiEnhanced: true,
        fallbackUsed: false,
        cached: false,
        providerUsed: provider.name,
      }
    } catch (error) {
      const errorCode = error instanceof AppError ? error.code : 'AI_PROVIDER_ERROR'
      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: provider.providerType,
        model,
        durationMs: Date.now() - startedAt,
        success: false,
        cached: false,
        fallbackUsed: true,
        errorCode,
      })

      const fallbackData = await params.fallback()
      return {
        data: fallbackData,
        aiEnhanced: false,
        fallbackUsed: true,
        cached: false,
        providerUsed: 'deterministic-fallback',
        fallbackReason:
          errorCode === 'AI_PROVIDER_TIMEOUT'
            ? 'AI provider timed out; fell back to deterministic engine.'
            : errorCode === 'AI_INVALID_OUTPUT'
              ? 'AI provider output failed validation; fell back to deterministic engine.'
              : 'AI provider temporarily unavailable; fell back to deterministic engine.',
      }
    }
  }

  /**
   * Executes a grounded conversational text call with automatic fallback and secret scrubbing.
   */
  async generateTextWithFallback(params: {
    context: AIExecutionContext
    systemPrompt: string
    userPrompt: string
    fallback: () => string | Promise<string>
    temperature?: number
    maxOutputTokensOverride?: number
  }): Promise<TextAIResult> {
    const settings = await this.usage.getEffectiveSettings()
    const provider = this.registry.getActiveProvider()
    const startedAt = Date.now()

    const featureEnabled = settings.enabledFeatures[params.context.feature] !== false
    if (!settings.aiEnabled || !featureEnabled || !provider.isConfigured()) {
      const text = await params.fallback()
      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: AIProviderType.DISABLED,
        model: 'deterministic-fallback',
        durationMs: Date.now() - startedAt,
        success: true,
        cached: false,
        fallbackUsed: true,
        errorCode: !featureEnabled ? 'AI_FEATURE_DISABLED' : 'AI_DISABLED',
      })
      return {
        text,
        aiEnhanced: false,
        fallbackUsed: true,
        cached: false,
        providerUsed: 'deterministic-fallback',
        fallbackReason: !featureEnabled
          ? 'This AI capability is currently disabled by administrator settings.'
          : 'AI provider is disabled or not configured; showing grounded deterministic guidance.',
      }
    }

    const scopedCacheKey =
      settings.cacheEnabled && params.context.cacheKey && !params.context.bypassCache
        ? this.usage.buildScopedCacheKey({
            feature: params.context.feature,
            userId: params.context.userId,
            rawKey: params.context.cacheKey,
          })
        : null

    if (scopedCacheKey) {
      const cached = this.usage.getCached<string>(scopedCacheKey)
      if (cached !== null) {
        await this.usage.recordUsage({
          userId: params.context.userId,
          userRole: params.context.userRole,
          feature: params.context.feature,
          provider: provider.providerType,
          model: params.context.useLightweightModel
            ? provider.getLightweightModel()
            : provider.getDefaultModel(),
          durationMs: Date.now() - startedAt,
          success: true,
          cached: true,
          fallbackUsed: false,
        })
        return {
          text: cached,
          aiEnhanced: true,
          fallbackUsed: false,
          cached: true,
          providerUsed: provider.name,
        }
      }
    }

    await this.usage.assertWithinDailyQuota({
      userId: params.context.userId,
      settings,
    })

    const model = params.context.useLightweightModel
      ? provider.getLightweightModel()
      : provider.getDefaultModel()

    const secrets = this.getKnownSecrets()
    const safeUserPrompt = this.guardrails.redactPiiAndSecretsForProvider(params.userPrompt, secrets)

    try {
      const result = await provider.generate({
        systemPrompt: params.systemPrompt,
        userPrompt: safeUserPrompt,
        model,
        maxOutputTokens: Math.min(
          settings.maxOutputTokens,
          params.maxOutputTokensOverride ?? settings.maxOutputTokens,
        ),
        temperature: params.temperature ?? 0.3,
        responseFormat: 'text',
        timeoutMs: settings.requestTimeoutMs,
      })

      const safeReply = this.guardrails.scrubSecrets(result.text, secrets)
      if (scopedCacheKey) {
        this.usage.setCached(scopedCacheKey, safeReply, settings.cacheTtlSeconds)
      }

      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: result.provider,
        model: result.model,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        totalTokens: result.totalTokens,
        durationMs: result.durationMs,
        success: true,
        cached: false,
        fallbackUsed: false,
      })

      return {
        text: safeReply,
        aiEnhanced: true,
        fallbackUsed: false,
        cached: false,
        providerUsed: provider.name,
      }
    } catch (error) {
      const errorCode = error instanceof AppError ? error.code : 'AI_PROVIDER_ERROR'
      await this.usage.recordUsage({
        userId: params.context.userId,
        userRole: params.context.userRole,
        feature: params.context.feature,
        provider: provider.providerType,
        model,
        durationMs: Date.now() - startedAt,
        success: false,
        cached: false,
        fallbackUsed: true,
        errorCode,
      })

      const fallbackText = await params.fallback()
      return {
        text: fallbackText,
        aiEnhanced: false,
        fallbackUsed: true,
        cached: false,
        providerUsed: 'deterministic-fallback',
        fallbackReason:
          errorCode === 'AI_PROVIDER_TIMEOUT'
            ? 'AI provider timed out; showing verified Parqorbit guidance.'
            : 'AI provider temporarily unavailable; showing verified Parqorbit guidance.',
      }
    }
  }
}
