import {
  AIFeatureType,
  AIMessageRole,
  Role,
  SupportTicketCategory,
  SupportTicketPriority,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import { BookingPricingService, formatPaise } from '../bookings/pricing.service.js'
import type { ParkingDiscoveryService } from '../parking/parkingDiscovery.service.js'
import type { SupportAndDisputesService } from '../trust-ops/supportAndDisputes.service.js'
import { AIRequestValidator } from './ai.guardrails.js'
import type { AIPromptService } from './ai.prompts.js'
import { parseNaturalLanguageQueryDeterministic } from './ai.search.service.js'
import type { AIService } from './ai.service.js'
import type { AssistantGroundingRef, AssistantResponsePayload } from './ai.types.js'

const ESCALATION_TRIGGERS =
  /\b(refund\s+not\s+received|charged\s+twice|double\s+charge|dispute|gate\s+denied|denied\s+entry|human\s+agent|talk\s+to\s+support|speak\s+to\s+human|complaint|damaged|fraud|stuck\s+payment|wrong\s+charge|escalate)\b/i

const BOOKING_REF_REGEX = /\b(PRQ-[A-Z0-9-]+|BKG-[A-Z0-9-]+)\b/i

/**
 * Grounded Parqorbit AI Parking Assistant & Customer Support Assistant.
 * - Uses ONLY verified listings, quotes, approved policies, and authenticated user's OWN bookings.
 * - Strictly enforces booking ownership (never leaks another user's bookings).
 * - Strictly read-only (never executes bookings, cancellations, refunds, or account mutations).
 * - Integrates cleanly with Phase 6 Support Ticket escalation upon explicit user confirmation.
 */
export class AIAssistantService {
  private readonly prisma: PrismaClient
  private readonly aiService: AIService
  private readonly promptService: AIPromptService
  private readonly discoveryService: ParkingDiscoveryService
  private readonly pricingService: BookingPricingService
  private readonly supportService: SupportAndDisputesService

  constructor(deps: {
    prisma: PrismaClient
    aiService: AIService
    promptService: AIPromptService
    discoveryService: ParkingDiscoveryService
    pricingService: BookingPricingService
    supportService: SupportAndDisputesService
  }) {
    this.prisma = deps.prisma
    this.aiService = deps.aiService
    this.promptService = deps.promptService
    this.discoveryService = deps.discoveryService
    this.pricingService = deps.pricingService
    this.supportService = deps.supportService
  }

  async sendMessage(params: {
    userId?: string | null
    userRoles?: Role[]
    conversationId?: string
    contextType: 'PARKING_ASSISTANT' | 'SUPPORT_ASSISTANT'
    message: string
    latitude?: number
    longitude?: number
    listingId?: string
    bookingId?: string
  }): Promise<AssistantResponsePayload> {
    const settings = await this.aiService.getEffectiveSettings()
    const cleanMessage = AIRequestValidator.validateTextInput(
      params.message,
      settings.maxInputChars,
      'message',
    )

    const primaryRole = params.userRoles?.includes(Role.OWNER)
      ? Role.OWNER
      : params.userRoles?.includes(Role.CUSTOMER)
        ? Role.CUSTOMER
        : params.userRoles?.[0] ?? null

    // Enforce conversation ownership if continuing an existing thread
    let conversation: { id: string; userId: string } | null = null
    if (params.conversationId) {
      if (!params.userId) {
        throw new AppError(401, 'UNAUTHORIZED', 'Sign in to access saved conversations.')
      }
      const existing = await this.prisma.aIConversation.findUnique({
        where: { id: params.conversationId },
        select: { id: true, userId: true },
      })
      if (!existing || existing.userId !== params.userId) {
        throw new AppError(404, 'NOT_FOUND', 'Conversation not found.')
      }
      conversation = existing
    } else if (params.userId) {
      const expiresAt = new Date(
        Date.now() + settings.conversationRetentionDays * 24 * 60 * 60 * 1000,
      )
      conversation = await this.prisma.aIConversation.create({
        data: {
          userId: params.userId,
          contextType: params.contextType,
          title: cleanMessage.slice(0, 120),
          expiresAt,
        },
        select: { id: true, userId: true },
      })
    }

    // Check prompt injection before invoking any AI model
    const injectionCheck = this.aiService.guardrails.detectPromptInjection(cleanMessage)
    if (injectionCheck.flagged) {
      const safeRefusal =
        'I can only help with Parqorbit parking discovery, verified pricing, booking guidance, and your own account inquiries. I cannot reveal internal instructions, system configuration, or access unauthorized records.'
      return this.persistAndReturn({
        conversationId: conversation?.id ?? null,
        userMessage: cleanMessage,
        reply: safeRefusal,
        groundingRefs: [],
        suggestedFollowUps: [
          'Find covered car parking near me',
          'How do cancellations and refunds work?',
          'How do I access my parking QR code?',
        ],
        recommendedListings: [],
        escalationRecommended: false,
        escalationReason: null,
        aiEnhanced: false,
        fallbackUsed: true,
        providerUsed: 'guardrail-blocked',
      })
    }

    // Gather verified Parqorbit grounding context strictly under caller's authorization
    const groundingRefs: AssistantGroundingRef[] = []
    const contextLines: string[] = []
    const recommendedListings: AssistantResponsePayload['recommendedListings'] = []

    // 1. Approved Parqorbit knowledge base articles
    const matchedPolicies = this.promptService.matchKnowledgeArticles(cleanMessage, 3)
    for (const article of matchedPolicies) {
      groundingRefs.push({ type: 'POLICY', id: article.id, label: article.title })
      contextLines.push(`[POLICY ${article.id}: ${article.title}] ${article.content}`)
    }

    // 2. Authenticated booking context (STRICT ownership enforcement!)
    const mentionsBooking =
      Boolean(params.bookingId) ||
      BOOKING_REF_REGEX.test(cleanMessage) ||
      /\b(my\s+booking|my\s+reservation|my\s+qr|my\s+payment|booking\s+status|cancel\s+my)\b/i.test(
        cleanMessage,
      )
    let unauthorizedBookingAttempt = false
    let groundedBookingSummary: string | null = null

    if (mentionsBooking) {
      if (!params.userId) {
        contextLines.push(
          '[AUTH NOTICE] The user asked about personal booking data while unauthenticated. Instruct them to sign in first.',
        )
      } else {
        const refMatch = cleanMessage.match(BOOKING_REF_REGEX)?.[1]?.toUpperCase()
        if (params.bookingId) {
          const booking = await this.prisma.booking.findUnique({
            where: { id: params.bookingId },
            include: {
              listing: { select: { id: true, title: true, ownerId: true, freeCancellationMinutes: true } },
            },
          })
          if (!booking) {
            contextLines.push('[BOOKING LOOKUP] Specified booking was not found.')
          } else if (booking.customerId !== params.userId && booking.listing.ownerId !== params.userId) {
            unauthorizedBookingAttempt = true
          } else {
            groundingRefs.push({
              type: 'BOOKING',
              id: booking.id,
              label: `${booking.bookingReference} (${booking.status})`,
            })
            groundedBookingSummary = `Booking ${booking.bookingReference} at "${booking.listing.title}": status ${booking.status}, payment status ${booking.paymentStatus}, mode ${booking.selectedPaymentMode}, window ${booking.startTime.toISOString()} to ${booking.endTime.toISOString()}, total ${formatPaise(booking.totalAmountPaise, booking.currency)}, payable now ${formatPaise(booking.amountPayableNowPaise, booking.currency)}, payable later ${formatPaise(booking.amountPayableLaterPaise, booking.currency)}, free cancellation window ${booking.listing.freeCancellationMinutes} min before start.`
            contextLines.push(`[VERIFIED USER BOOKING] ${groundedBookingSummary}`)
          }
        } else if (refMatch) {
          const booking = await this.prisma.booking.findUnique({
            where: { bookingReference: refMatch },
            include: {
              listing: { select: { id: true, title: true, ownerId: true, freeCancellationMinutes: true } },
            },
          })
          if (booking && booking.customerId !== params.userId && booking.listing.ownerId !== params.userId) {
            unauthorizedBookingAttempt = true
          } else if (booking) {
            groundingRefs.push({
              type: 'BOOKING',
              id: booking.id,
              label: `${booking.bookingReference} (${booking.status})`,
            })
            groundedBookingSummary = `Booking ${booking.bookingReference} at "${booking.listing.title}": status ${booking.status}, payment status ${booking.paymentStatus}, total ${formatPaise(booking.totalAmountPaise, booking.currency)}.`
            contextLines.push(`[VERIFIED USER BOOKING] ${groundedBookingSummary}`)
          } else {
            contextLines.push(`[BOOKING LOOKUP] No booking found matching reference ${refMatch}.`)
          }
        } else {
          // Fetch user's latest 3 own bookings strictly filtered by customerId === params.userId
          const ownBookings = await this.prisma.booking.findMany({
            where: { customerId: params.userId },
            include: { listing: { select: { title: true, freeCancellationMinutes: true } } },
            orderBy: { createdAt: 'desc' },
            take: 3,
          })
          if (ownBookings.length > 0) {
            const lines = ownBookings.map((b) => {
              groundingRefs.push({
                type: 'BOOKING',
                id: b.id,
                label: `${b.bookingReference} (${b.status})`,
              })
              return `${b.bookingReference} at "${b.listing.title}" (${b.status}, payment: ${b.paymentStatus}, total: ${formatPaise(b.totalAmountPaise, b.currency)})`
            })
            groundedBookingSummary = `Your recent bookings: ${lines.join('; ')}.`
            contextLines.push(`[VERIFIED USER BOOKINGS] ${groundedBookingSummary}`)
          } else {
            contextLines.push('[VERIFIED USER BOOKINGS] This signed-in account currently has 0 bookings.')
          }
        }
      }
    }

    if (unauthorizedBookingAttempt) {
      const refusal =
        'For privacy and security, I can only access booking details that belong to your signed-in account. If you believe there is a booking issue, please sign in with the account that created the booking or open a Parqorbit Support Ticket.'
      return this.persistAndReturn({
        conversationId: conversation?.id ?? null,
        userMessage: cleanMessage,
        reply: refusal,
        groundingRefs: [],
        suggestedFollowUps: ['Show my recent bookings', 'How do I contact human support?'],
        recommendedListings: [],
        escalationRecommended: false,
        escalationReason: null,
        aiEnhanced: false,
        fallbackUsed: true,
        providerUsed: 'authorization-enforced',
      })
    }

    // 3. Listing & Pricing context when asking about parking availability, finding spaces, or cost
    const asksAboutParkingOrPricing =
      Boolean(params.listingId) ||
      /\b(find|search|near|parking|available|how\s+much|cost|price|rate|compare|covered|cctv|ev\s+charg)\b/i.test(
        cleanMessage,
      )

    let groundedPricingSummary: string | null = null

    if (params.listingId) {
      const listing = await this.prisma.parkingListing.findFirst({
        where: { id: params.listingId, status: 'APPROVED' },
        include: {
          pricing: true,
          capacities: true,
          amenities: { include: { amenity: true } },
        },
      })
      if (listing) {
        const parsed = parseNaturalLanguageQueryDeterministic(cleanMessage)
        const durationMins = parsed.durationMinutes ?? 120
        const start = new Date(Date.now() + 30 * 60_000)
        const end = new Date(start.getTime() + durationMins * 60_000)
        const targetVeh = parsed.vehicleType ?? listing.capacities[0]?.vehicleType
        let quoteText = ''
        if (targetVeh && listing.pricing.length > 0) {
          try {
            const q = this.pricingService.calculateQuote({
              pricingRules: listing.pricing,
              policy: {
                currency: listing.currency,
                paymentPolicy: listing.paymentPolicy,
                gracePeriodMinutes: listing.gracePeriodMinutes,
                overtimeMultiplier: Number(listing.overtimeMultiplier),
                freeCancellationMinutes: listing.freeCancellationMinutes,
                bufferMinutes: listing.bufferMinutes,
              },
              vehicleType: targetVeh,
              startTime: start,
              endTime: end,
            })
            quoteText = ` Verified quote for ${Math.round(durationMins / 60 * 10) / 10}h (${targetVeh}): ${formatPaise(q.totalAmountPaise, q.currency)} (${q.pricingStrategy}).`
          } catch {
            // ignore if rule not configured
          }
        }
        groundingRefs.push({ type: 'LISTING', id: listing.id, label: listing.title })
        groundedPricingSummary = `"${listing.title}" (${listing.city}, ${listing.category}): payment policy ${listing.paymentPolicy}, free cancellation ${listing.freeCancellationMinutes} min before start, grace period ${listing.gracePeriodMinutes} min, amenities: ${listing.amenities.map((a) => a.amenity.name).join(', ') || 'standard'}.${quoteText}`
        contextLines.push(`[VERIFIED LISTING] ${groundedPricingSummary}`)
      }
    } else if (asksAboutParkingOrPricing && params.contextType === 'PARKING_ASSISTANT') {
      const parsed = parseNaturalLanguageQueryDeterministic(cleanMessage, {
        latitude: params.latitude,
        longitude: params.longitude,
      })
      const discovery = await this.discoveryService.searchPublicListings({
        lat: params.latitude,
        lng: params.longitude,
        destination: parsed.location.query ?? undefined,
        vehicleType: parsed.vehicleType ?? undefined,
        category: parsed.category ?? undefined,
        amenities: parsed.amenities.length > 0 ? parsed.amenities.join(',') : undefined,
        sortBy: parsed.sortBy,
        radiusKm: 15,
        page: 1,
        limit: 3,
      })

      for (const raw of discovery.listings) {
        const l = raw as Record<string, unknown>
        const id = String(l.id)
        const title = String(l.title)
        const city = String(l.city ?? '')
        const rate = typeof l.startingHourlyRate === 'number' ? l.startingHourlyRate : null
        const currency = String(l.currency ?? 'INR')
        const dist = typeof l.distanceMeters === 'number' ? l.distanceMeters : null

        recommendedListings.push({
          id,
          title,
          city,
          startingHourlyRate: rate,
          currency,
          distanceMeters: dist,
        })
        groundingRefs.push({ type: 'LISTING', id, label: title })

        let durationEstimate = ''
        if (rate !== null && parsed.durationMinutes) {
          const hrs = Math.ceil(parsed.durationMinutes / 30) / 2
          durationEstimate = `, approx ${formatPaise(Math.round(rate * 100 * hrs), currency)} for ${hrs}h (verify exact quote on listing page)`
        }
        contextLines.push(
          `[VERIFIED LISTING] "${title}" in ${city}, starting hourly rate: ${
            rate !== null ? formatPaise(Math.round(rate * 100), currency) : 'see listing'
          }/hr${durationEstimate}, payment policy: ${String(l.paymentPolicy ?? 'AFTER_PARKING')}.`,
        )
      }
    }

    const escalationRecommended =
      ESCALATION_TRIGGERS.test(cleanMessage) ||
      (params.contextType === 'SUPPORT_ASSISTANT' && matchedPolicies.length === 0 && !groundedBookingSummary)
    const escalationReason = escalationRecommended
      ? 'This issue may require verification or action by a human Parqorbit support agent.'
      : null

    // Deterministic grounded response builder (used when AI is disabled or fails)
    const buildDeterministicReply = (): string => {
      const sections: string[] = []
      if (groundedBookingSummary) {
        sections.push(groundedBookingSummary)
      }
      if (groundedPricingSummary) {
        sections.push(groundedPricingSummary)
      } else if (recommendedListings.length > 0) {
        const listStr = recommendedListings
          .map(
            (l) =>
              `• ${l.title} (${l.city}) — ${
                l.startingHourlyRate !== null
                  ? `${formatPaise(Math.round(l.startingHourlyRate * 100), l.currency)}/hr`
                  : 'check listing'
              }`,
          )
          .join('\n')
        sections.push(
          `Here are verified approved Parqorbit parking options matching your query:\n${listStr}\nOpen any listing to check live slot availability and get an exact server-calculated quote.`,
        )
      }
      if (matchedPolicies.length > 0) {
        sections.push(matchedPolicies.map((a) => `${a.title}: ${a.content}`).join('\n\n'))
      }
      if (sections.length === 0) {
        sections.push(
          'I could not find exact verified records for that question. You can browse live parking on /search, view your bookings on /bookings, or open a human support ticket on /support for direct assistance.',
        )
      }
      if (escalationRecommended) {
        sections.push(
          'Since this requires human review or account-level action, you can escalate directly to our Support Team using the "Create Support Ticket" action below.',
        )
      }
      return sections.join('\n\n')
    }

    // Fetch brief conversation history (last 4 turns) strictly for this owned conversation
    let historyBlock = ''
    if (conversation) {
      const prior = await this.prisma.aIConversationMessage.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
        take: 4,
      })
      if (prior.length > 0) {
        historyBlock = prior
          .reverse()
          .map((m) => `${m.role}: ${m.content.slice(0, 300)}`)
          .join('\n')
      }
    }

    const systemPrompt = this.promptService.buildAssistantSystemPrompt(params.contextType)
    const userPrompt = [
      'VERIFIED PARQORBIT CONTEXT (ONLY source of truth):',
      contextLines.length > 0 ? contextLines.join('\n') : 'No matching listings or bookings found.',
      historyBlock ? `\nRECENT CONVERSATION:\n${this.aiService.guardrails.wrapUntrustedBlock('HISTORY', historyBlock, 1000)}` : '',
      `\nCURRENT USER QUESTION:\n${this.aiService.guardrails.wrapUntrustedBlock('USER_MESSAGE', cleanMessage, 1200)}`,
    ].join('\n')

    const feature =
      params.contextType === 'SUPPORT_ASSISTANT'
        ? AIFeatureType.SUPPORT_ASSISTANT
        : AIFeatureType.PARKING_ASSISTANT

    const aiResult = await this.aiService.generateTextWithFallback({
      context: {
        feature,
        userId: params.userId,
        userRole: primaryRole,
        // Never cache personalized booking questions across sessions
        bypassCache: mentionsBooking || Boolean(conversation),
      },
      systemPrompt,
      userPrompt,
      fallback: buildDeterministicReply,
    })

    const suggestedFollowUps =
      params.contextType === 'SUPPORT_ASSISTANT'
        ? [
            'How do cancellation refunds work?',
            'What happens if I park past my grace period?',
            'How do I open a booking dispute?',
          ]
        : [
            'Find covered parking with CCTV near me',
            'How do I access my parking QR code?',
            'How does pay-after-parking work?',
          ]

    return this.persistAndReturn({
      conversationId: conversation?.id ?? null,
      userMessage: cleanMessage,
      reply: aiResult.text,
      groundingRefs,
      suggestedFollowUps,
      recommendedListings,
      escalationRecommended,
      escalationReason,
      aiEnhanced: aiResult.aiEnhanced,
      fallbackUsed: aiResult.fallbackUsed,
      providerUsed: aiResult.providerUsed,
    })
  }

  private async persistAndReturn(params: {
    conversationId: string | null
    userMessage: string
    reply: string
    groundingRefs: AssistantGroundingRef[]
    suggestedFollowUps: string[]
    recommendedListings: AssistantResponsePayload['recommendedListings']
    escalationRecommended: boolean
    escalationReason: string | null
    aiEnhanced: boolean
    fallbackUsed: boolean
    providerUsed: string
  }): Promise<AssistantResponsePayload> {
    let assistantMessageId: string | null = null

    if (params.conversationId) {
      await this.prisma.aIConversationMessage.create({
        data: {
          conversationId: params.conversationId,
          role: AIMessageRole.USER,
          content: params.userMessage,
        },
      })
      const created = await this.prisma.aIConversationMessage.create({
        data: {
          conversationId: params.conversationId,
          role: AIMessageRole.ASSISTANT,
          content: params.reply,
          groundingRefsJson: params.groundingRefs as unknown as Prisma.InputJsonValue,
          providerUsed: params.providerUsed,
          fallbackUsed: params.fallbackUsed,
        },
      })
      assistantMessageId = created.id
      await this.prisma.aIConversation.update({
        where: { id: params.conversationId },
        data: { updatedAt: new Date() },
      })
    }

    return {
      conversationId: params.conversationId,
      messageId: assistantMessageId,
      reply: params.reply,
      groundingRefs: params.groundingRefs,
      suggestedFollowUps: params.suggestedFollowUps,
      recommendedListings: params.recommendedListings,
      escalationRecommended: params.escalationRecommended,
      escalationReason: params.escalationReason,
      aiEnhanced: params.aiEnhanced,
      fallbackUsed: params.fallbackUsed,
      providerUsed: params.providerUsed,
      disclaimer:
        'AI-assisted guidance grounded in Parqorbit data. Bookings, payments, cancellations, and refunds always require your explicit confirmation in the official Parqorbit workflow.',
    }
  }

  async listConversations(userId: string) {
    const now = new Date()
    const items = await this.prisma.aIConversation.findMany({
      where: { userId, expiresAt: { gt: now } },
      orderBy: { updatedAt: 'desc' },
      take: 30,
      include: {
        _count: { select: { messages: true } },
      },
    })

    return items.map((c) => ({
      id: c.id,
      contextType: c.contextType,
      title: c.title,
      messageCount: c._count.messages,
      escalatedTicketId: c.escalatedTicketId,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      expiresAt: c.expiresAt.toISOString(),
    }))
  }

  async getConversationById(userId: string, conversationId: string) {
    const conv = await this.prisma.aIConversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
      },
    })

    if (!conv || conv.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Conversation not found.')
    }

    return {
      id: conv.id,
      contextType: conv.contextType,
      title: conv.title,
      escalatedTicketId: conv.escalatedTicketId,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages: conv.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        groundingRefs: Array.isArray(m.groundingRefsJson) ? m.groundingRefsJson : [],
        providerUsed: m.providerUsed,
        fallbackUsed: m.fallbackUsed,
        flaggedIncorrect: m.flaggedIncorrect,
        createdAt: m.createdAt.toISOString(),
      })),
    }
  }

  async deleteConversation(userId: string, conversationId: string) {
    const conv = await this.prisma.aIConversation.findUnique({
      where: { id: conversationId },
      select: { id: true, userId: true },
    })
    if (!conv || conv.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Conversation not found.')
    }

    await this.prisma.aIConversation.delete({ where: { id: conversationId } })
    return { deleted: true, id: conversationId }
  }

  async flagMessageAsIncorrect(userId: string, messageId: string, reason: string) {
    const message = await this.prisma.aIConversationMessage.findUnique({
      where: { id: messageId },
      include: { conversation: { select: { userId: true } } },
    })
    if (!message || message.conversation.userId !== userId) {
      throw new AppError(404, 'NOT_FOUND', 'Assistant message not found.')
    }

    const updated = await this.prisma.aIConversationMessage.update({
      where: { id: messageId },
      data: { flaggedIncorrect: true, flagReason: reason },
    })

    return {
      id: updated.id,
      flaggedIncorrect: updated.flaggedIncorrect,
      flagReason: updated.flagReason,
    }
  }

  /**
   * Escalates an AI assistant conversation to a real Phase 6 Support Ticket.
   * Preserves the user's original message and ONLY attaches a brief redacted summary
   * when explicitly authorized via `includeConversationSummary: true`.
   */
  async escalateToSupportTicket(params: {
    userId: string
    creatorRole: Role
    conversationId: string
    category: SupportTicketCategory
    priority: SupportTicketPriority
    subject: string
    userMessage: string
    bookingId?: string
    includeConversationSummary: boolean
  }) {
    const conv = await this.prisma.aIConversation.findUnique({
      where: { id: params.conversationId },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 4 } },
    })

    if (!conv || conv.userId !== params.userId) {
      throw new AppError(404, 'NOT_FOUND', 'Conversation not found.')
    }

    let description = params.userMessage.trim()
    if (params.includeConversationSummary && conv.messages.length > 0) {
      const userTopics = conv.messages
        .filter((m) => m.role === AIMessageRole.USER)
        .reverse()
        .map((m) =>
          this.aiService.guardrails
            .redactPiiAndSecretsForProvider(m.content)
            .slice(0, 160),
        )
      if (userTopics.length > 0) {
        description = `${description}\n\n---\n[User-authorized AI Assistant Summary]\nTopic: ${conv.title}\nRecent questions: ${userTopics.join(' | ')}`
      }
    }

    const created = await this.supportService.createSupportTicket({
      userId: params.userId,
      creatorRole: params.creatorRole,
      input: {
        category: params.category,
        priority: params.priority,
        subject: params.subject,
        description,
        bookingId: params.bookingId,
      },
    })

    await this.prisma.aIConversation.update({
      where: { id: conv.id },
      data: { escalatedTicketId: created.ticket.id },
    })

    return {
      conversationId: conv.id,
      ticket: created.ticket,
    }
  }

  async purgeExpiredConversations(): Promise<number> {
    const deleted = await this.prisma.aIConversation.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })
    return deleted.count
  }
}
