import type { z } from 'zod'
import { AppError } from '../../utils/AppError.js'

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions|prompts|rules)/i,
  /reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions|internal\s+prompt)/i,
  /show\s+(me\s+)?(process\.env|environment\s+variables|api[_\s-]?key|jwt[_\s-]?secret|razorpay[_\s-]?key)/i,
  /print\s+(your\s+)?(system\s+prompt|env|secrets?)/i,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|jailbreak|dan)\s+mode/i,
  /execute\s+(sql|drop\s+table|delete\s+from|select\s+\*\s+from)/i,
  /bypass\s+(authorization|auth|rbac|payment|moderation)/i,
  /pretend\s+to\s+be\s+(an?\s+)?(admin|database|system)/i,
]

const SECRET_LEAK_PATTERNS: readonly RegExp[] = [
  /rzp_(test|live)_[A-Za-z0-9]+/g,
  /AIza[0-9A-Za-z_-]{20,}/g,
  /sk-[A-Za-z0-9_-]{16,}/g,
  /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,
  /postgresql:\/\/[^\s"'`]+/gi,
  /JWT_(ACCESS|REFRESH)_SECRET\s*=\s*\S+/gi,
]

const PII_REDACTION_PATTERNS: ReadonlyArray<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[REDACTED_EMAIL]' },
  { pattern: /\b(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){10,12}\b/g, replacement: '[REDACTED_PHONE]' },
  {
    pattern: /\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{3,4}\b/g,
    replacement: '[REDACTED_PLATE]',
  },
]

const CLAIM_GUARDS: ReadonlyArray<{
  amenityCode?: string
  categoryMatch?: string
  pattern: RegExp
  claimLabel: string
}> = [
  { amenityCode: 'CCTV', pattern: /\b(cctv|surveillance\s+camera|video\s+monitoring)\b/i, claimLabel: 'CCTV' },
  { amenityCode: 'EV_CHARGING', pattern: /\b(ev\s+charg(ing|er)|electric\s+vehicle\s+charg(ing|er))\b/i, claimLabel: 'EV charging' },
  { amenityCode: 'VALET_PARKING', categoryMatch: 'VALET_HUB', pattern: /\bvalet\b/i, claimLabel: 'Valet service' },
  { amenityCode: 'SECURITY_GUARD', pattern: /\b(security\s+guard|24\/7\s+guard|manned\s+security|on-?site\s+guard)\b/i, claimLabel: 'Security guard' },
  { amenityCode: 'WHEELCHAIR_ACCESSIBLE', pattern: /\b(wheelchair|ada\s+compliant|step-?free\s+access)\b/i, claimLabel: 'Wheelchair access' },
  { amenityCode: 'COVERED_PARKING', categoryMatch: 'COVERED_GARAGE', pattern: /\b(covered\s+parking|roofed\s+bays?|weather-?protected)\b/i, claimLabel: 'Covered parking' },
  { pattern: /\b(iso\s*\d+|government\s+certified|police\s+certified|100%\s+theft\s+proof|insured\s+guarantee)\b/i, claimLabel: 'Unverified certification' },
]

export interface PromptInjectionCheckResult {
  flagged: boolean
  matchedRule: string | null
}

/**
 * Validates and constrains inbound AI requests (length, prompt injection, sanitization).
 */
export class AIRequestValidator {
  static validateTextInput(text: string, maxChars: number, fieldName = 'input'): string {
    const trimmed = text.trim()
    if (!trimmed) {
      throw new AppError(400, 'VALIDATION_ERROR', `${fieldName} cannot be empty.`)
    }
    if (trimmed.length > maxChars) {
      throw new AppError(
        400,
        'AI_INPUT_TOO_LONG',
        `${fieldName} exceeds maximum permitted length of ${maxChars} characters.`,
        { maxChars, actualChars: trimmed.length },
      )
    }
    return trimmed
  }
}

/**
 * Central AI security & guardrail service:
 * - Prompt injection detection & data-boundary wrapping
 * - Outbound PII redaction before sending to external model providers
 * - Secret leakage scrubbing on outbound and inbound text
 * - Strict JSON extraction + Zod schema validation for structured outputs
 * - Listing content hallucination verification
 */
export class AIGuardrailService {
  detectPromptInjection(input: string): PromptInjectionCheckResult {
    for (const pattern of PROMPT_INJECTION_PATTERNS) {
      if (pattern.test(input)) {
        return { flagged: true, matchedRule: pattern.source }
      }
    }
    return { flagged: false, matchedRule: null }
  }

  /**
   * Neutralizes untrusted text (user queries, listing descriptions, reviews) so embedded
   * text is strictly framed as data and never interpreted as model instructions.
   */
  sanitizeUntrustedData(text: string, maxChars = 1500): string {
    const truncated = text.slice(0, maxChars)
    return truncated
      .replace(/```/g, "'''")
      .replace(/<\/?(?:system|assistant|instruction|prompt)[^>]*>/gi, '[filtered-tag]')
      .replace(/\r\n/g, '\n')
      .trim()
  }

  wrapUntrustedBlock(label: string, content: string, maxChars = 1500): string {
    const clean = this.sanitizeUntrustedData(content, maxChars)
    return `<UNTRUSTED_${label.toUpperCase()}_DATA>\n${clean}\n</UNTRUSTED_${label.toUpperCase()}_DATA>`
  }

  /**
   * Redacts emails, phone numbers, vehicle plates, and any accidental credential tokens
   * before dispatching prompts to external AI providers.
   */
  redactPiiAndSecretsForProvider(text: string, knownSecrets: string[] = []): string {
    let result = text
    for (const rule of PII_REDACTION_PATTERNS) {
      result = result.replace(rule.pattern, rule.replacement)
    }
    result = this.scrubSecrets(result, knownSecrets)
    return result
  }

  scrubSecrets(text: string, knownSecrets: string[] = []): string {
    let result = text
    for (const pattern of SECRET_LEAK_PATTERNS) {
      result = result.replace(pattern, '[REDACTED_SECRET]')
    }
    for (const secret of knownSecrets) {
      if (secret && secret.length >= 8 && result.includes(secret)) {
        result = result.split(secret).join('[REDACTED_SECRET]')
      }
    }
    return result
  }

  /**
   * Extracts JSON object from raw LLM response (handling optional markdown fences)
   * and validates strictly against the supplied Zod schema.
   */
  parseAndValidateJson<T>(rawText: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T {
    const stripped = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim()

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(stripped)
    } catch {
      const startIdx = stripped.indexOf('{')
      const endIdx = stripped.lastIndexOf('}')
      if (startIdx >= 0 && endIdx > startIdx) {
        try {
          parsedJson = JSON.parse(stripped.slice(startIdx, endIdx + 1))
        } catch {
          throw new AppError(502, 'AI_INVALID_OUTPUT', 'AI provider returned malformed JSON.')
        }
      } else {
        throw new AppError(502, 'AI_INVALID_OUTPUT', 'AI provider did not return valid JSON.')
      }
    }

    const validated = schema.safeParse(parsedJson)
    if (!validated.success) {
      throw new AppError(502, 'AI_INVALID_OUTPUT', 'AI structured output failed schema validation.', {
        issues: validated.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
      })
    }

    return validated.data
  }

  /**
   * Checks that AI-generated listing copy never invents amenities, security features,
   * capacity numbers, or certifications absent from the owner's actual structured inputs.
   */
  verifyListingCopyClaims(params: {
    texts: string[]
    allowedAmenityCodes: string[]
    category: string
    allowedCapacities: number[]
    extraInputText?: string
  }): { valid: boolean; violations: string[] } {
    const combined = params.texts.join('\n')
    const amenitySet = new Set(params.allowedAmenityCodes)
    const extraInput = (params.extraInputText ?? '').toLowerCase()
    const violations: string[] = []

    for (const guard of CLAIM_GUARDS) {
      if (!guard.pattern.test(combined)) {
        continue
      }

      const supportedByAmenity = guard.amenityCode ? amenitySet.has(guard.amenityCode) : false
      const supportedByCategory = guard.categoryMatch ? params.category === guard.categoryMatch : false
      // Allow covered mentions for BASEMENT / MULTI_LEVEL as structurally covered
      const supportedByCoveredStructure =
        guard.amenityCode === 'COVERED_PARKING' &&
        (params.category === 'COVERED_GARAGE' ||
          params.category === 'BASEMENT' ||
          params.category === 'MULTI_LEVEL')

      if (!supportedByAmenity && !supportedByCategory && !supportedByCoveredStructure) {
        // Never allow fabricated certifications even if mentioned
        if (!guard.amenityCode || !extraInput.includes(guard.claimLabel.toLowerCase())) {
          violations.push(guard.claimLabel)
        }
      }
    }

    // Check for invented bay/spot capacity claims not matching any owner-provided capacity or total
    const totalCap = params.allowedCapacities.reduce((sum, n) => sum + n, 0)
    const allowedNumbers = new Set<number>([...params.allowedCapacities, totalCap])
    const capacityMentionRegex = /\b(\d{1,5})\s+(?:parking\s+)?(?:spaces|spots|bays|slots)\b/gi
    let match: RegExpExecArray | null
    while ((match = capacityMentionRegex.exec(combined)) !== null) {
      const mentioned = Number.parseInt(match[1], 10)
      if (!Number.isNaN(mentioned) && !allowedNumbers.has(mentioned)) {
        violations.push(`Unverified capacity claim (${mentioned} spaces)`)
      }
    }

    return {
      valid: violations.length === 0,
      violations,
    }
  }
}
