import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  LifeBuoy,
  Loader2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  useDeleteAssistantConversationMutation,
  useEscalateAssistantConversationMutation,
  useFlagAssistantMessageMutation,
  useGetAIStatusQuery,
  useGetAssistantConversationQuery,
  useListAssistantConversationsQuery,
  useSendAssistantMessageMutation,
} from '@/features/ai/aiApi'
import { extractApiError } from '@/features/auth/authApi'
import { AssistantConversation, type ChatTurn } from './AssistantConversation'
import { SuggestedQuestions } from './SuggestedQuestions'

export function ParkingAssistant({
  contextType = 'PARKING_ASSISTANT',
  compact = false,
}: {
  contextType?: 'PARKING_ASSISTANT' | 'SUPPORT_ASSISTANT'
  compact?: boolean
}) {
  const { user, accessToken } = useAppSelector((state) => state.auth)
  const isAuthenticated = Boolean(user && accessToken)
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null)
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [input, setInput] = useState('')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null)

  // Support escalation form state
  const [showEscalate, setShowEscalate] = useState(false)
  const [escalateCategory, setEscalateCategory] = useState('BOOKING_ISSUE')
  const [escalateSubject, setEscalateSubject] = useState('')
  const [escalateMessage, setEscalateMessage] = useState('')
  const [includeSummary, setIncludeSummary] = useState(true)
  const [escalatedRef, setEscalatedRef] = useState<string | null>(null)

  const { data: aiStatus } = useGetAIStatusQuery()
  const { data: conversations = [] } = useListAssistantConversationsQuery(undefined, {
    skip: !isAuthenticated,
  })
  const { data: loadedConversation } = useGetAssistantConversationQuery(
    activeConversationId ?? '',
    {
      skip: !isAuthenticated || !activeConversationId,
    },
  )

  const [sendMessage, { isLoading: isSending }] = useSendAssistantMessageMutation()
  const [deleteConversation] = useDeleteAssistantConversationMutation()
  const [flagMessage] = useFlagAssistantMessageMutation()
  const [escalateConversation, { isLoading: isEscalating }] =
    useEscalateAssistantConversationMutation()

  useEffect(() => {
    if (loadedConversation && loadedConversation.id === activeConversationId) {
      setTurns(
        loadedConversation.messages
          .filter((m) => m.role === 'USER' || m.role === 'ASSISTANT')
          .map((m) => ({
            id: m.id,
            role: m.role as 'USER' | 'ASSISTANT',
            content: m.content,
            groundingRefs: m.groundingRefs,
            providerUsed: m.providerUsed,
            fallbackUsed: m.fallbackUsed,
            flaggedIncorrect: m.flaggedIncorrect,
            createdAt: m.createdAt,
          })),
      )
    }
  }, [loadedConversation, activeConversationId])

  const handleSend = async (promptText: string) => {
    const clean = promptText.trim()
    if (clean.length < 2) return
    setErrorMessage(null)
    setLastFailedPrompt(null)
    setInput('')

    const optimisticUserTurn: ChatTurn = {
      id: `local-user-${Date.now()}`,
      role: 'USER',
      content: clean,
    }
    setTurns((prev) => [...prev, optimisticUserTurn])

    try {
      const response = await sendMessage({
        message: clean,
        conversationId: activeConversationId ?? undefined,
        contextType,
      }).unwrap()

      if (response.conversationId) {
        setActiveConversationId(response.conversationId)
      }

      setTurns((prev) => [
        ...prev,
        {
          id: response.messageId ?? `local-ai-${Date.now()}`,
          role: 'ASSISTANT',
          content: response.reply,
          groundingRefs: response.groundingRefs,
          recommendedListings: response.recommendedListings,
          providerUsed: response.providerUsed,
          fallbackUsed: response.fallbackUsed,
          escalationRecommended: response.escalationRecommended,
        },
      ])
    } catch (err) {
      const parsed = extractApiError(err)
      setErrorMessage(parsed.message)
      setLastFailedPrompt(clean)
    }
  }

  const handleNewChat = () => {
    setActiveConversationId(null)
    setTurns([])
    setErrorMessage(null)
    setShowEscalate(false)
    setEscalatedRef(null)
  }

  const handleDeleteConversation = async (id: string) => {
    await deleteConversation(id).unwrap()
    if (activeConversationId === id) {
      handleNewChat()
    }
  }

  const handleEscalateSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeConversationId) return
    setErrorMessage(null)
    try {
      const res = await escalateConversation({
        conversationId: activeConversationId,
        category: escalateCategory,
        subject: escalateSubject.trim(),
        userMessage: escalateMessage.trim(),
        includeConversationSummary: includeSummary,
      }).unwrap()
      setEscalatedRef(res.ticket.ticketReference)
      setShowEscalate(false)
      setEscalateSubject('')
      setEscalateMessage('')
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div
      className={`grid gap-5 ${compact ? 'grid-cols-1' : 'lg:grid-cols-12'}`}
      data-testid="parking-assistant-panel"
    >
      {!compact && isAuthenticated && (
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 space-y-3 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Conversations
            </h2>
            <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={handleNewChat}>
              <Plus className="h-3.5 w-3.5" />
              New
            </Button>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-500">
              Your saved assistant conversations will appear here (retained 30 days).
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    activeConversationId === conv.id
                      ? 'bg-brand-teal-soft text-brand-navy font-semibold'
                      : 'hover:bg-slate-50 text-slate-600'
                  }`}
                >
                  <button
                    type="button"
                    className="flex-1 text-left truncate"
                    onClick={() => setActiveConversationId(conv.id)}
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => handleDeleteConversation(conv.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      <div
        className={`${compact || !isAuthenticated ? 'lg:col-span-12' : 'lg:col-span-9'} rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col gap-4`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-teal text-white">
              <Bot className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-brand-navy">
                {contextType === 'SUPPORT_ASSISTANT'
                  ? 'Parqorbit AI Support Assistant'
                  : 'Parqorbit AI Parking Assistant'}
              </h2>
              <p className="text-xs text-slate-500">
                Grounded in live Parqorbit listings, verified policies &amp; your own bookings.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {aiStatus && !aiStatus.aiEnabled ? (
              <Badge variant="amber" className="text-[11px]">
                Grounded Policy Mode (AI Provider Off)
              </Badge>
            ) : (
              <Badge variant="teal" className="text-[11px]">
                AI Grounded
              </Badge>
            )}
            {turns.length > 0 && (
              <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" onClick={handleNewChat}>
                Clear
              </Button>
            )}
          </div>
        </div>

        {escalatedRef && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Escalated to human Support Team! Ticket reference: <strong>{escalatedRef}</strong>
            </span>
            <Link to="/support" className="font-semibold underline">
              View in Support Center
            </Link>
          </div>
        )}

        <div className="min-h-[260px] max-h-[460px] overflow-y-auto space-y-4 pr-1">
          {turns.length === 0 ? (
            <div className="py-4 space-y-4">
              <p className="text-sm text-slate-600">
                Ask about nearby verified parking, pricing for your duration, QR entry passes,
                cancellation &amp; refund rules, pay-after-parking obligations, or your own bookings.
              </p>
              <SuggestedQuestions
                contextType={contextType}
                onSelect={handleSend}
                disabled={isSending}
              />
            </div>
          ) : (
            <AssistantConversation
              turns={turns}
              isAuthenticated={isAuthenticated}
              onFlagMessage={async (messageId, reason) => {
                await flagMessage({ messageId, reason }).unwrap()
              }}
              onRequestEscalate={() => {
                if (isAuthenticated && activeConversationId) {
                  setShowEscalate(true)
                }
              }}
            />
          )}

          {isSending && (
            <div className="flex items-center gap-2 text-xs text-slate-500 pl-2">
              <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
              Checking Parqorbit listings and verified policies…
            </div>
          )}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </span>
            {lastFailedPrompt && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-xs"
                onClick={() => handleSend(lastFailedPrompt)}
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </Button>
            )}
          </div>
        )}

        {showEscalate && isAuthenticated && activeConversationId && (
          <form
            onSubmit={handleEscalateSubmit}
            className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3"
            data-testid="assistant-escalation-form"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-brand-navy flex items-center gap-1.5">
                <LifeBuoy className="h-4 w-4 text-amber-600" />
                Escalate to Human Parqorbit Support Ticket
              </h3>
              <button
                type="button"
                className="text-xs text-slate-500 hover:text-slate-700"
                onClick={() => setShowEscalate(false)}
              >
                Cancel
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <select
                value={escalateCategory}
                onChange={(e) => setEscalateCategory(e.target.value)}
                aria-label="Ticket category"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="BOOKING_ISSUE">Booking Issue</option>
                <option value="PAYMENT_ISSUE">Payment Issue</option>
                <option value="REFUND_ISSUE">Refund Issue</option>
                <option value="PARKING_LOCATION_ISSUE">Parking Location Issue</option>
                <option value="TECHNICAL_ISSUE">Technical Issue</option>
                <option value="OTHER">Other</option>
              </select>
              <Input
                value={escalateSubject}
                onChange={(e) => setEscalateSubject(e.target.value)}
                placeholder="Ticket subject (min 4 chars)"
                required
                minLength={4}
                className="h-9 text-xs"
              />
            </div>
            <textarea
              value={escalateMessage}
              onChange={(e) => setEscalateMessage(e.target.value)}
              rows={3}
              required
              minLength={10}
              placeholder="Describe your issue in your own words (preserved verbatim for our human support agent)..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={includeSummary}
                onChange={(e) => setIncludeSummary(e.target.checked)}
              />
              Attach a redacted summary of my assistant questions to this ticket
            </label>
            <Button type="submit" size="sm" disabled={isEscalating}>
              {isEscalating ? 'Creating Ticket…' : 'Create Support Ticket'}
            </Button>
          </form>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSend(input)
          }}
          className="flex gap-2"
        >
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Parqorbit AI anything about parking, pricing, QR passes, or policies..."
            aria-label="Message Parqorbit AI Assistant"
            data-testid="assistant-message-input"
            className="h-11 rounded-xl"
            maxLength={2000}
            disabled={isSending}
          />
          <Button
            type="submit"
            disabled={isSending || input.trim().length < 2}
            data-testid="assistant-send-button"
            className="h-11 rounded-xl px-5"
          >
            <Send className="h-4 w-4" />
            Send
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            AI guidance is informational only and never creates bookings, refunds, or account changes automatically.
          </span>
          {isAuthenticated && activeConversationId ? (
            <button
              type="button"
              className="font-semibold text-brand-teal hover:underline"
              onClick={() => setShowEscalate((v) => !v)}
            >
              Need human help? Open Support Ticket
            </button>
          ) : (
            <Link to="/support" className="font-semibold text-brand-teal hover:underline">
              Open Support Center
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
