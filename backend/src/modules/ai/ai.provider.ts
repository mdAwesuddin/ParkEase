import { AIProviderType } from '@prisma/client'
import type { AppEnv } from '../../config/env.js'
import { AppError } from '../../utils/AppError.js'
import type {
  AIGenerateRequest,
  AIGenerateResult,
  AIProvider,
  AIProviderName,
} from './ai.types.js'

export type { AIProvider, AIProviderName }

const RETRYABLE_HTTP_STATUSES = new Set([429, 500, 502, 503, 504])

async function fetchWithTimeoutAndRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  maxRetries: number,
): Promise<Response> {
  let attempt = 0
  let lastError: unknown = null

  while (attempt <= maxRetries) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(url, { ...init, signal: controller.signal })
      clearTimeout(timer)

      if (response.ok || !RETRYABLE_HTTP_STATUSES.has(response.status) || attempt === maxRetries) {
        return response
      }

      attempt += 1
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    } catch (error) {
      clearTimeout(timer)
      lastError = error
      if ((error as { name?: string })?.name === 'AbortError') {
        if (attempt === maxRetries) {
          throw new AppError(504, 'AI_PROVIDER_TIMEOUT', 'AI provider request timed out.')
        }
      } else if (attempt === maxRetries) {
        throw new AppError(502, 'AI_PROVIDER_ERROR', 'Unable to reach AI provider.')
      }
      attempt += 1
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt))
    }
  }

  throw lastError instanceof AppError
    ? lastError
    : new AppError(502, 'AI_PROVIDER_ERROR', 'AI provider request failed.')
}

export class DisabledAIProvider implements AIProvider {
  readonly name: AIProviderName = 'disabled'
  readonly providerType = AIProviderType.DISABLED

  isConfigured(): boolean {
    return false
  }

  getDefaultModel(): string {
    return 'none'
  }

  getLightweightModel(): string {
    return 'none'
  }

  async generate(_request: AIGenerateRequest): Promise<AIGenerateResult> {
    throw new AppError(503, 'AI_DISABLED', 'AI provider is disabled in server configuration.')
  }
}

/**
 * Official Google Gemini REST API provider (`v1beta/models/{model}:generateContent`).
 * Supports structured JSON output via `responseMimeType: "application/json"`,
 * server-side API key header (`x-goog-api-key`), timeouts, and transient retries.
 */
export class GeminiAIProvider implements AIProvider {
  readonly name: AIProviderName = 'gemini'
  readonly providerType = AIProviderType.GEMINI
  private readonly apiKey: string
  private readonly defaultModel: string
  private readonly lightweightModel: string
  private readonly baseUrl: string
  private readonly maxRetries: number

  constructor(options: {
    apiKey: string
    defaultModel: string
    lightweightModel?: string
    baseUrl?: string
    maxRetries?: number
  }) {
    this.apiKey = options.apiKey
    this.defaultModel = options.defaultModel || 'gemini-3.5-flash'
    this.lightweightModel = options.lightweightModel || this.defaultModel
    this.baseUrl = (options.baseUrl || 'https://generativelanguage.googleapis.com').replace(/\/+$/, '')
    this.maxRetries = options.maxRetries ?? 1
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.defaultModel)
  }

  getDefaultModel(): string {
    return this.defaultModel
  }

  getLightweightModel(): string {
    return this.lightweightModel
  }

  async generate(request: AIGenerateRequest): Promise<AIGenerateResult> {
    if (!this.isConfigured()) {
      throw new AppError(503, 'AI_DISABLED', 'Gemini provider is not configured.')
    }

    const model = request.model || this.defaultModel
    const url = `${this.baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`
    const startedAt = Date.now()

    const body = {
      systemInstruction: {
        parts: [{ text: request.systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: request.userPrompt }],
        },
      ],
      generationConfig: {
        temperature: request.temperature ?? (request.responseFormat === 'json' ? 0.1 : 0.35),
        maxOutputTokens: request.maxOutputTokens,
        ...(request.responseFormat === 'json' ? { responseMimeType: 'application/json' } : {}),
      },
    }

    const response = await fetchWithTimeoutAndRetry(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify(body),
      },
      request.timeoutMs,
      this.maxRetries,
    )

    if (!response.ok) {
      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        `Gemini API returned HTTP ${response.status}.`,
        { status: response.status },
      )
    }

    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
      usageMetadata?: {
        promptTokenCount?: number
        candidatesTokenCount?: number
        totalTokenCount?: number
      }
    }

    const text =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? ''

    if (!text) {
      throw new AppError(502, 'AI_INVALID_OUTPUT', 'Gemini returned an empty completion.')
    }

    const promptTokens = json.usageMetadata?.promptTokenCount ?? 0
    const completionTokens = json.usageMetadata?.candidatesTokenCount ?? 0
    const totalTokens = json.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens

    return {
      text,
      provider: AIProviderType.GEMINI,
      model,
      promptTokens,
      completionTokens,
      totalTokens,
      durationMs: Date.now() - startedAt,
    }
  }
}

/**
 * Official OpenAI & OpenAI-Compatible REST API provider (`/v1/chat/completions`).
 * Works with OpenAI (`https://api.openai.com/v1`) or any compatible endpoint via `AI_BASE_URL`.
 */
export class OpenAIAIProvider implements AIProvider {
  readonly name: AIProviderName
  readonly providerType: AIProviderType
  private readonly apiKey: string
  private readonly defaultModel: string
  private readonly lightweightModel: string
  private readonly baseUrl: string
  private readonly maxRetries: number

  constructor(options: {
    compatible?: boolean
    apiKey: string
    defaultModel: string
    lightweightModel?: string
    baseUrl?: string
    maxRetries?: number
  }) {
    this.name = options.compatible ? 'openai_compatible' : 'openai'
    this.providerType = options.compatible
      ? AIProviderType.OPENAI_COMPATIBLE
      : AIProviderType.OPENAI
    this.apiKey = options.apiKey
    this.defaultModel = options.defaultModel || 'gpt-4o-mini'
    this.lightweightModel = options.lightweightModel || this.defaultModel
    this.baseUrl = (options.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')
    this.maxRetries = options.maxRetries ?? 1
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.defaultModel && this.baseUrl)
  }

  getDefaultModel(): string {
    return this.defaultModel
  }

  getLightweightModel(): string {
    return this.lightweightModel
  }

  async generate(request: AIGenerateRequest): Promise<AIGenerateResult> {
    if (!this.isConfigured()) {
      throw new AppError(503, 'AI_DISABLED', `${this.name} provider is not configured.`)
    }

    const model = request.model || this.defaultModel
    const endpoint = this.baseUrl.endsWith('/chat/completions')
      ? this.baseUrl
      : `${this.baseUrl}/chat/completions`
    const startedAt = Date.now()

    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
      temperature: request.temperature ?? (request.responseFormat === 'json' ? 0.1 : 0.35),
      max_tokens: request.maxOutputTokens,
      ...(request.responseFormat === 'json' ? { response_format: { type: 'json_object' } } : {}),
    }

    const response = await fetchWithTimeoutAndRetry(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
      },
      request.timeoutMs,
      this.maxRetries,
    )

    if (!response.ok) {
      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        `OpenAI API returned HTTP ${response.status}.`,
        { status: response.status },
      )
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
      usage?: {
        prompt_tokens?: number
        completion_tokens?: number
        total_tokens?: number
      }
    }

    const text = json.choices?.[0]?.message?.content?.trim() ?? ''
    if (!text) {
      throw new AppError(502, 'AI_INVALID_OUTPUT', 'OpenAI returned an empty completion.')
    }

    const promptTokens = json.usage?.prompt_tokens ?? 0
    const completionTokens = json.usage?.completion_tokens ?? 0
    const totalTokens = json.usage?.total_tokens ?? promptTokens + completionTokens

    return {
      text,
      provider: this.providerType,
      model,
      promptTokens,
      completionTokens,
      totalTokens,
      durationMs: Date.now() - startedAt,
    }
  }
}

/**
 * Registry decoupling Parqorbit services from any single AI vendor.
 * Supports registering Gemini, OpenAI, OpenAI-compatible, and test providers.
 */
export class AIProviderRegistry {
  private readonly providers = new Map<AIProviderName, AIProvider>()
  private activeProviderName: AIProviderName

  constructor(config: AppEnv, overrideProvider?: AIProvider) {
    const disabled = new DisabledAIProvider()
    this.providers.set('disabled', disabled)

    if (overrideProvider) {
      this.providers.set(overrideProvider.name, overrideProvider)
      this.activeProviderName = overrideProvider.name
      return
    }

    const providerChoice = (config.AI_PROVIDER || 'disabled') as AIProviderName
    if (config.AI_ENABLED && providerChoice === 'gemini') {
      this.providers.set(
        'gemini',
        new GeminiAIProvider({
          apiKey: config.AI_API_KEY,
          defaultModel: config.AI_MODEL,
          lightweightModel: config.AI_LIGHTWEIGHT_MODEL || config.AI_MODEL,
          baseUrl: config.AI_BASE_URL || undefined,
          maxRetries: config.AI_MAX_RETRIES,
        }),
      )
      this.activeProviderName = 'gemini'
    } else if (config.AI_ENABLED && providerChoice === 'openai') {
      this.providers.set(
        'openai',
        new OpenAIAIProvider({
          compatible: false,
          apiKey: config.AI_API_KEY,
          defaultModel: config.AI_MODEL,
          lightweightModel: config.AI_LIGHTWEIGHT_MODEL || config.AI_MODEL,
          baseUrl: config.AI_BASE_URL || undefined,
          maxRetries: config.AI_MAX_RETRIES,
        }),
      )
      this.activeProviderName = 'openai'
    } else if (config.AI_ENABLED && providerChoice === 'openai_compatible') {
      this.providers.set(
        'openai_compatible',
        new OpenAIAIProvider({
          compatible: true,
          apiKey: config.AI_API_KEY,
          defaultModel: config.AI_MODEL,
          lightweightModel: config.AI_LIGHTWEIGHT_MODEL || config.AI_MODEL,
          baseUrl: config.AI_BASE_URL,
          maxRetries: config.AI_MAX_RETRIES,
        }),
      )
      this.activeProviderName = 'openai_compatible'
    } else {
      this.activeProviderName = 'disabled'
    }
  }

  register(provider: AIProvider, makeActive = false): void {
    this.providers.set(provider.name, provider)
    if (makeActive) {
      this.activeProviderName = provider.name
    }
  }

  getActiveProvider(): AIProvider {
    return this.providers.get(this.activeProviderName) ?? this.providers.get('disabled')!
  }

  getProvider(name: AIProviderName): AIProvider | undefined {
    return this.providers.get(name)
  }

  listRegisteredProviders(): AIProviderName[] {
    return Array.from(this.providers.keys())
  }
}
