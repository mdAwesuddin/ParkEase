import { AIFeatureType, Role } from '@prisma/client'
import type { z } from 'zod'
import { PARKING_AMENITY_CATALOG } from '../parking/amenities.catalog.js'
import type { AIPromptService } from './ai.prompts.js'
import type { AIService } from './ai.service.js'
import type { ListingWriterOutput } from './ai.types.js'
import { listingWriterInputSchema, llmListingWriterOutputSchema } from './ai.validators.js'

type ListingWriterInput = z.infer<typeof listingWriterInputSchema>

const AMENITY_NAME_MAP = new Map<string, string>(
  PARKING_AMENITY_CATALOG.map((item) => [item.code, item.name]),
)

const CATEGORY_LABELS: Record<string, string> = {
  COVERED_GARAGE: 'Covered Garage',
  OPEN_LOT: 'Open Parking Lot',
  BASEMENT: 'Basement Parking',
  VALET_HUB: 'Valet Parking Hub',
  EV_HUB: 'EV Parking Hub',
  MULTI_LEVEL: 'Multi-Level Parking',
  RESIDENTIAL_DRIVEWAY: 'Residential Parking',
  COMMERCIAL_PLAZA: 'Commercial Plaza Parking',
}

const VEHICLE_LABELS: Record<string, string> = {
  TWO_WHEELER: 'two-wheelers',
  HATCHBACK: 'hatchbacks',
  SEDAN: 'sedans',
  SUV: 'SUVs',
  EV: 'electric vehicles',
  COMMERCIAL: 'commercial vehicles',
}

function buildDeterministicListingCopy(
  input: ListingWriterInput,
  mode: 'generate' | 'improve',
): {
  titleSuggestions: string[]
  description: string
  highlights: string[]
  shortSummary: string
} {
  const categoryLabel = CATEGORY_LABELS[input.category] ?? input.category.replace(/_/g, ' ')
  const areaRef = input.landmark ? `near ${input.landmark}, ${input.city}` : `in ${input.city}`
  const vehicleNames = input.capacities.map(
    (c) => `${VEHICLE_LABELS[c.vehicleType] ?? c.vehicleType.toLowerCase()} (${c.totalCapacity} bays)`,
  )
  const totalBays = input.capacities.reduce((sum, c) => sum + c.totalCapacity, 0)
  const amenityNames = input.amenityCodes
    .map((code) => AMENITY_NAME_MAP.get(code))
    .filter((name): name is string => Boolean(name))

  const titleSuggestions = [
    `${categoryLabel} ${input.landmark ? `near ${input.landmark}` : `in ${input.city}`}`,
    `${input.city} ${categoryLabel}${amenityNames[0] ? ` with ${amenityNames[0]}` : ''}`,
    input.title
      ? `${input.title} — ${input.city}`
      : `Parqorbit ${categoryLabel} • ${input.city}`,
  ].map((t) => t.slice(0, 140))

  const paragraphs: string[] = []
  paragraphs.push(
    `Convenient ${categoryLabel.toLowerCase()} located ${areaRef}${
      input.addressLine1 ? ` (${input.addressLine1})` : ''
    }. Configured with ${totalBays} total spaces supporting ${vehicleNames.join(', ')}.`,
  )

  if (amenityNames.length > 0) {
    paragraphs.push(`Confirmed on-site amenities include: ${amenityNames.join(', ')}.`)
  }

  if (input.operatingHoursSummary) {
    paragraphs.push(`Operating schedule: ${input.operatingHoursSummary}.`)
  }

  if (input.hourlyRateInr) {
    paragraphs.push(
      `Published rates start at ${input.currency} ${input.hourlyRateInr}/hour${
        input.dailyRateInr ? ` and ${input.currency} ${input.dailyRateInr}/day` : ''
      }${input.paymentPolicy ? ` (${input.paymentPolicy.replace(/_/g, ' ').toLowerCase()} payment policy)` : ''}.`,
    )
  }

  if (input.entranceInstructions) {
    paragraphs.push(`Entry guidance: ${input.entranceInstructions}.`)
  }

  if (mode === 'improve' && input.existingDescription.trim()) {
    const cleanedExisting = input.existingDescription.trim().replace(/\s+/g, ' ')
    paragraphs.push(`Additional notes from the host: ${cleanedExisting}`)
  }

  if (input.rules) {
    paragraphs.push(`Facility rules: ${input.rules}.`)
  }

  const highlights: string[] = [
    `${categoryLabel} ${areaRef}`,
    `Configured capacity: ${totalBays} bays (${input.capacities.map((c) => VEHICLE_LABELS[c.vehicleType] ?? c.vehicleType).join(', ')})`,
  ]
  for (const name of amenityNames.slice(0, 4)) {
    highlights.push(name)
  }
  if (input.operatingHoursSummary) {
    highlights.push(input.operatingHoursSummary.slice(0, 120))
  }
  if (input.hourlyRateInr) {
    highlights.push(`Rates from ${input.currency} ${input.hourlyRateInr}/hr`)
  }

  const shortSummary = `${categoryLabel} ${areaRef} with ${totalBays} configured bays${
    amenityNames.length > 0 ? ` featuring ${amenityNames.slice(0, 3).join(', ')}` : ''
  }.`.slice(0, 300)

  return {
    titleSuggestions,
    description: paragraphs.join('\n\n'),
    highlights: highlights.slice(0, 6),
    shortSummary,
  }
}

/**
 * AI-Assisted Listing Creation & Description Improvement Service for Owners.
 * - Strictly grounded in actual owner-supplied structured fields.
 * - Verifies output with AIGuardrailService.verifyListingCopyClaims to block any fabricated
 *   amenities, CCTV, EV charging, valet, certifications, or invented capacities.
 * - Never auto-saves or auto-publishes; owner edits and submits via normal moderation workflow.
 */
export class AIListingWriterService {
  private readonly aiService: AIService
  private readonly promptService: AIPromptService

  constructor(deps: { aiService: AIService; promptService: AIPromptService }) {
    this.aiService = deps.aiService
    this.promptService = deps.promptService
  }

  async generateOrImprove(params: {
    ownerId: string
    mode: 'generate' | 'improve'
    input: ListingWriterInput
  }): Promise<ListingWriterOutput> {
    const deterministic = buildDeterministicListingCopy(params.input, params.mode)

    const structuredFacts = {
      mode: params.mode,
      tone: params.input.tone,
      existingTitle: params.input.title || null,
      category: params.input.category,
      city: params.input.city,
      addressLine1: params.input.addressLine1 || null,
      landmark: params.input.landmark || null,
      capacities: params.input.capacities,
      confirmedAmenities: params.input.amenityCodes.map((code) => ({
        code,
        name: AMENITY_NAME_MAP.get(code) ?? code,
      })),
      operatingHoursSummary: params.input.operatingHoursSummary || null,
      hourlyRateInr: params.input.hourlyRateInr ?? null,
      dailyRateInr: params.input.dailyRateInr ?? null,
      currency: params.input.currency,
      paymentPolicy: params.input.paymentPolicy ?? null,
      entranceInstructions: params.input.entranceInstructions || null,
      rules: params.input.rules || null,
    }

    const userPromptParts = [
      'OWNER-PROVIDED VERIFIED LISTING FACTS (use ONLY these facts):',
      JSON.stringify(structuredFacts, null, 2),
    ]
    if (params.mode === 'improve' && params.input.existingDescription) {
      userPromptParts.push(
        '\nOWNER DRAFT DESCRIPTION TO REWRITE FOR CLARITY & GRAMMAR (do not add unverified claims):',
        this.aiService.guardrails.wrapUntrustedBlock(
          'DRAFT_DESCRIPTION',
          params.input.existingDescription,
          1800,
        ),
      )
    }

    const aiResult = await this.aiService.generateStructuredWithFallback({
      context: {
        feature: AIFeatureType.LISTING_WRITER,
        userId: params.ownerId,
        userRole: Role.OWNER,
        useLightweightModel: true,
        cacheKey: JSON.stringify({ mode: params.mode, input: params.input }),
      },
      systemPrompt: this.promptService.buildListingWriterSystemPrompt(params.mode),
      userPrompt: userPromptParts.join('\n'),
      schema: llmListingWriterOutputSchema,
      fallback: () => deterministic,
      temperature: 0.25,
    })

    // Post-generation hallucination check: reject any invented amenity/security/capacity claims
    const verification = this.aiService.guardrails.verifyListingCopyClaims({
      texts: [
        ...aiResult.data.titleSuggestions,
        aiResult.data.description,
        ...aiResult.data.highlights,
        aiResult.data.shortSummary,
      ],
      allowedAmenityCodes: params.input.amenityCodes,
      category: params.input.category,
      allowedCapacities: params.input.capacities.map((c) => c.totalCapacity),
      extraInputText: `${params.input.rules} ${params.input.entranceInstructions} ${params.input.existingDescription}`,
    })

    if (!verification.valid) {
      return {
        ...deterministic,
        aiEnhanced: false,
        fallbackUsed: true,
        providerUsed: 'deterministic-guardrail',
        groundingVerified: true,
        disclaimer: `AI draft contained unverified claims (${verification.violations.join(', ')}) and was replaced with strictly grounded copy based only on your inputs. Review and edit before saving.`,
      }
    }

    return {
      titleSuggestions: aiResult.data.titleSuggestions,
      description: aiResult.data.description,
      highlights: aiResult.data.highlights,
      shortSummary: aiResult.data.shortSummary,
      aiEnhanced: aiResult.aiEnhanced,
      fallbackUsed: aiResult.fallbackUsed,
      providerUsed: aiResult.providerUsed,
      groundingVerified: true,
      disclaimer:
        'AI-assisted draft generated strictly from your provided listing inputs. Please review, edit as needed, and submit manually for Parqorbit moderation.',
    }
  }
}
