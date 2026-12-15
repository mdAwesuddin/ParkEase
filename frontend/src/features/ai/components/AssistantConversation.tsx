import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bot, Flag, LifeBuoy, MapPin, ShieldCheck, User } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { AssistantGroundingRef, AssistantMessageResponse } from '@/features/ai/aiTypes'

export interface ChatTurn {
  id: string
  role: 'USER' | 'ASSISTANT'
  content: string
  groundingRefs?: AssistantGroundingRef[]
  recommendedListings?: AssistantMessageResponse['recommendedListings']
  providerUsed?: string | null
  fallbackUsed?: boolean
  escalationRecommended?: boolean
  flaggedIncorrect?: boolean
  createdAt?: string
}

export function AssistantConversation({
  turns,
  isAuthenticated,
  onFlagMessage,
  onRequestEscalate,
}: {
  turns: ChatTurn[]
  isAuthenticated: boolean
  onFlagMessage?: (messageId: string, reason: string) => Promise<void>
  onRequestEscalate?: () => void
}) {
  const [flaggingId, setFlaggingId] = useState<string | null>(null)
  const [flagReason, setFlagReason] = useState('')
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({})

  const handleFlagSubmit = async (messageId: string) => {
    if (!onFlagMessage || flagReason.trim().length < 3) return
    await onFlagMessage(messageId, flagReason.trim())
    setFlaggedIds((prev) => ({ ...prev, [messageId]: true }))
    setFlaggingId(null)
    setFlagReason('')
  }

  return (
    <div className="space-y-4" data-testid="assistant-conversation">
      {turns.map((turn) => {
        const isUser = turn.role === 'USER'
        const isFlagged = turn.flaggedIncorrect || flaggedIds[turn.id]
        return (
          <div
            key={turn.id}
            className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
          >
            {!isUser && (
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-teal text-white">
                <Bot className="h-4 w-4" />
              </div>
            )}

            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm space-y-2.5 ${
                isUser
                  ? 'bg-brand-navy text-white'
                  : 'border border-slate-200 bg-white text-slate-700 shadow-sm'
              }`}
            >
              <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>

              {!isUser && turn.recommendedListings && turn.recommendedListings.length > 0 && (
                <div className="grid gap-2 pt-1">
                  {turn.recommendedListings.map((listing) => (
                    <Link
                      key={listing.id}
                      to={`/parking/${listing.id}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs hover:border-brand-teal hover:bg-brand-teal-soft transition-colors"
                    >
                      <span className="flex items-center gap-1.5 font-semibold text-brand-navy">
                        <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0" />
                        {listing.title} ({listing.city})
                      </span>
                      <span className="font-bold text-brand-navy tabular-nums shrink-0">
                        {listing.startingHourlyRate !== null
                          ? `₹${listing.startingHourlyRate}/hr`
                          : 'View'}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              {!isUser && turn.groundingRefs && turn.groundingRefs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <ShieldCheck className="h-3 w-3 text-brand-teal" />
                    Sources:
                  </span>
                  {turn.groundingRefs.map((ref) => (
                    <Badge key={`${ref.type}-${ref.id}`} variant="neutral" className="text-[10px]">
                      {ref.type}: {ref.label}
                    </Badge>
                  ))}
                </div>
              )}

              {!isUser && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-400">
                  <span>
                    {turn.fallbackUsed
                      ? 'Grounded Parqorbit Guide'
                      : `AI-Assisted (${turn.providerUsed ?? 'Parqorbit'})`}
                  </span>

                  <div className="flex items-center gap-2">
                    {turn.escalationRecommended && onRequestEscalate && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 rounded-lg text-[11px] border-amber-300 text-amber-800 hover:bg-amber-50"
                        onClick={onRequestEscalate}
                      >
                        <LifeBuoy className="h-3 w-3" />
                        Escalate to Human Support
                      </Button>
                    )}

                    {isAuthenticated && onFlagMessage && turn.id && !turn.id.startsWith('local-') && (
                      <button
                        type="button"
                        disabled={Boolean(isFlagged)}
                        onClick={() => setFlaggingId(flaggingId === turn.id ? null : turn.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-amber-700 disabled:opacity-60"
                      >
                        <Flag className="h-3 w-3" />
                        {isFlagged ? 'Reported' : 'Report incorrect'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {flaggingId === turn.id && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={flagReason}
                    onChange={(e) => setFlagReason(e.target.value)}
                    placeholder="What was inaccurate?"
                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={flagReason.trim().length < 3}
                    onClick={() => handleFlagSubmit(turn.id)}
                  >
                    Submit
                  </Button>
                </div>
              )}
            </div>

            {isUser && (
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-brand-navy">
                <User className="h-4 w-4" />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
