import { MessageSquare } from 'lucide-react'

export const PARKING_SUGGESTED_QUESTIONS = [
  'Find covered parking with CCTV near Gachibowli',
  'How much does parking cost for 4 hours?',
  'What does overnight parking mean?',
  'Can I cancel my booking and get a refund?',
  'How do I access my parking QR code?',
  'What happens if I park longer than my booking?',
  'How do I pay after parking?',
] as const

export const SUPPORT_SUGGESTED_QUESTIONS = [
  'How do cancellation refunds work on Parqorbit?',
  'How do I open a booking dispute for overcharging?',
  'What documents are needed for Owner Verification?',
  'My payment failed or is pending — what should I do?',
  'How does parking listing moderation work?',
] as const

export function SuggestedQuestions({
  contextType,
  onSelect,
  disabled,
}: {
  contextType: 'PARKING_ASSISTANT' | 'SUPPORT_ASSISTANT'
  onSelect: (question: string) => void
  disabled?: boolean
}) {
  const list =
    contextType === 'SUPPORT_ASSISTANT'
      ? SUPPORT_SUGGESTED_QUESTIONS
      : PARKING_SUGGESTED_QUESTIONS

  return (
    <div className="space-y-2" data-testid="suggested-questions">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
        Suggested Questions
      </p>
      <div className="flex flex-wrap gap-2">
        {list.map((q) => (
          <button
            key={q}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(q)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-brand-teal hover:bg-brand-teal-soft hover:text-brand-navy disabled:opacity-50"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-brand-teal" />
            {q}
          </button>
        ))}
      </div>
    </div>
  )
}
