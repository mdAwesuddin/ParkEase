import { AIProviderType } from '@prisma/client'
import type {
  AIGenerateRequest,
  AIGenerateResult,
  AIProvider,
  AIProviderName,
} from '../src/modules/ai/ai.types.js'
import { AppError } from '../src/utils/AppError.js'

/**
 * Deterministic Mock/Fake AIProvider used strictly for automated unit and integration tests.
 * Distinct from live external provider verification (Gemini / OpenAI).
 */
export class FakeAIProvider implements AIProvider {
  readonly name: AIProviderName = 'gemini'
  readonly providerType = AIProviderType.GEMINI
  public callCount = 0
  public lastRequest: AIGenerateRequest | null = null
  public nextResponseText: string | null = null
  public nextError: AppError | null = null
  public configured = true

  isConfigured(): boolean {
    return this.configured
  }

  getDefaultModel(): string {
    return 'gemini-2.5-flash'
  }

  getLightweightModel(): string {
    return 'gemini-2.5-flash-lite'
  }

  async generate(request: AIGenerateRequest): Promise<AIGenerateResult> {
    this.callCount += 1
    this.lastRequest = request

    if (this.nextError) {
      const err = this.nextError
      this.nextError = null
      throw err
    }

    if (this.nextResponseText !== null) {
      const text = this.nextResponseText
      this.nextResponseText = null
      return {
        text,
        provider: this.providerType,
        model: request.model || this.getDefaultModel(),
        promptTokens: 120,
        completionTokens: 80,
        totalTokens: 200,
        durationMs: 12,
      }
    }

    if (request.responseFormat === 'json') {
      return {
        text: JSON.stringify({
          summary: 'Mock AI verified summary based on provided metrics.',
          highlights: ['Mock AI verified highlight based on real data.'],
        }),
        provider: this.providerType,
        model: request.model || this.getDefaultModel(),
        promptTokens: 100,
        completionTokens: 50,
        totalTokens: 150,
        durationMs: 10,
      }
    }

    return {
      text: 'Grounded mock assistant response based strictly on verified Parqorbit data.',
      provider: this.providerType,
      model: request.model || this.getDefaultModel(),
      promptTokens: 110,
      completionTokens: 60,
      totalTokens: 170,
      durationMs: 11,
    }
  }
}
