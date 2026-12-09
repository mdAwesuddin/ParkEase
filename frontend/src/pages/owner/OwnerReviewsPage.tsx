import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, MessageSquare, Star } from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  useListOwnerReviewsQuery,
  useRespondToReviewMutation,
} from '@/features/trustOps/trustOpsApi'

export function OwnerReviewsPage() {
  const { data, isLoading } = useListOwnerReviewsQuery()
  const [respondToReview, { isLoading: isResponding }] = useRespondToReviewMutation()
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleRespond = async (reviewId: string) => {
    const body = (drafts[reviewId] || '').trim()
    if (body.length < 3) return
    setFeedback(null)
    setErrorMsg(null)
    try {
      await respondToReview({ reviewId, body }).unwrap()
      setDrafts((p) => ({ ...p, [reviewId]: '' }))
      setFeedback('Your owner response has been published.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-10 max-w-4xl space-y-6">
        <Link
          to="/owner/listings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Owner Portal
        </Link>

        <div>
          <h1 className="font-heading text-3xl font-extrabold text-brand-navy">
            Customer Reviews &amp; Responses
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Read verified booking reviews across your parking listings and post professional owner
            responses.
          </p>
        </div>

        {feedback && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading listing reviews…
          </div>
        ) : !data || data.reviews.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-slate-500">
              No customer reviews have been posted on your listings yet.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {data.reviews.map((rev) => (
              <Card key={rev.id}>
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                        <span className="text-sm font-bold text-brand-navy">{rev.rating}/5</span>
                        <span className="text-xs text-slate-500">
                          · {rev.listingTitle} · by {rev.authorName}
                        </span>
                      </div>
                      {rev.title && (
                        <p className="mt-1 text-sm font-bold text-brand-navy">{rev.title}</p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(rev.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{rev.comment}</p>
                  {rev.ownerResponse ? (
                    <div className="rounded-xl border border-brand-teal/20 bg-brand-teal-soft/50 p-3 text-xs space-y-1">
                      <p className="font-bold text-brand-teal inline-flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" />
                        Your Published Response
                      </p>
                      <p className="text-slate-700">{rev.ownerResponse.body}</p>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                      <input
                        value={drafts[rev.id] ?? ''}
                        onChange={(e) =>
                          setDrafts((p) => ({ ...p, [rev.id]: e.target.value }))
                        }
                        placeholder="Write a public response to this verified customer review…"
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={isResponding || (drafts[rev.id] || '').trim().length < 3}
                        onClick={() => void handleRespond(rev.id)}
                      >
                        Post Response
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
