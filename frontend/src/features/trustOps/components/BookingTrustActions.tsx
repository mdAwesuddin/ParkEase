import { useState, type FormEvent } from 'react'
import { CheckCircle2, Scale, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { extractApiError } from '@/features/auth/authApi'
import {
  useCreateBookingDisputeMutation,
  useCreateCustomerReviewMutation,
} from '@/features/trustOps/trustOpsApi'
import type { DisputeReason } from '@/features/trustOps/trustOpsTypes'
import { ReportModalButton } from './TrustOpsComponents'

const DISPUTE_REASONS: Array<{ value: DisputeReason; label: string }> = [
  { value: 'SPACE_UNAVAILABLE', label: 'Parking space unavailable on arrival' },
  { value: 'OWNER_DENIED_ACCESS', label: 'Owner / staff denied entry access' },
  { value: 'INCORRECT_DURATION', label: 'Incorrect parking duration recorded' },
  { value: 'OVERTIME_DISAGREEMENT', label: 'Overtime charge disagreement' },
  { value: 'INCORRECT_CHARGES', label: 'Incorrect final charges' },
  { value: 'UNRESOLVED_OBLIGATION', label: 'Unresolved payment obligation' },
  { value: 'REFUND_ISSUE', label: 'Refund discrepancy' },
  { value: 'CANCELLATION_DISAGREEMENT', label: 'Cancellation disagreement' },
  { value: 'MISREPRESENTED_LISTING', label: 'Listing did not match description' },
  { value: 'OTHER', label: 'Other booking dispute' },
]

export function BookingTrustActions({
  bookingId,
  bookingStatus,
}: {
  bookingId: string
  bookingStatus: string
}) {
  const [rating, setRating] = useState(5)
  const [reviewTitle, setReviewTitle] = useState('')
  const [reviewComment, setReviewComment] = useState('')
  const [reviewSaved, setReviewSaved] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [createReview, { isLoading: isSubmittingReview }] = useCreateCustomerReviewMutation()

  const [disputeOpen, setDisputeOpen] = useState(false)
  const [disputeReason, setDisputeReason] = useState<DisputeReason>('INCORRECT_CHARGES')
  const [disputeDesc, setDisputeDesc] = useState('')
  const [disputeFeedback, setDisputeFeedback] = useState<string | null>(null)
  const [disputeError, setDisputeError] = useState<string | null>(null)
  const [createDispute, { isLoading: isSubmittingDispute }] = useCreateBookingDisputeMutation()

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault()
    setReviewError(null)
    try {
      await createReview({
        bookingId,
        rating,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim(),
      }).unwrap()
      setReviewSaved(true)
      setReviewTitle('')
      setReviewComment('')
    } catch (err) {
      setReviewError(extractApiError(err).message)
    }
  }

  const handleSubmitDispute = async (e: FormEvent) => {
    e.preventDefault()
    setDisputeFeedback(null)
    setDisputeError(null)
    try {
      await createDispute({
        bookingId,
        reason: disputeReason,
        description: disputeDesc.trim(),
      }).unwrap()
      setDisputeFeedback('Dispute filed. Parqorbit operations will review your case.')
      setDisputeDesc('')
    } catch (err) {
      setDisputeError(extractApiError(err).message)
    }
  }

  return (
    <div className="space-y-4">
      {bookingStatus === 'COMPLETED' && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
              Rate Your Parking Experience
            </CardTitle>
            <CardDescription>
              Share an honest review for this completed booking to help fellow Parqorbit drivers.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {reviewSaved ? (
              <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Thank you! Your verified review has been recorded.
              </p>
            ) : (
              <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-3">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`Rate ${star} stars`}
                      onClick={() => setRating(star)}
                      className="p-1 rounded-lg hover:bg-amber-50"
                    >
                      <Star
                        className={`h-5 w-5 ${
                          star <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-bold text-brand-navy">{rating} / 5</span>
                </div>
                <Input
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Headline (optional, e.g. Smooth entry & clean garage)"
                />
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={3}
                  required
                  minLength={5}
                  placeholder="Describe access, lighting, safety, and ease of check-in…"
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
                {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
                <Button type="submit" size="sm" disabled={isSubmittingReview}>
                  {isSubmittingReview ? 'Submitting…' : 'Submit Verified Review'}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Need Help With This Booking?</CardTitle>
          <CardDescription>
            Raise a formal booking dispute for access or billing issues, or report a safety concern.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2.5">
          <Dialog open={disputeOpen} onOpenChange={setDisputeOpen}>
            <DialogTrigger asChild>
              <Button type="button" size="sm" variant="outline">
                <Scale className="h-3.5 w-3.5 text-brand-teal" />
                Raise Dispute
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Raise Booking Dispute</DialogTitle>
                <DialogDescription>
                  Disputes are reviewed by Parqorbit operations alongside booking session and
                  payment records.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={(e) => void handleSubmitDispute(e)} className="space-y-3">
                <select
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value as DisputeReason)}
                  className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  {DISPUTE_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <textarea
                  value={disputeDesc}
                  onChange={(e) => setDisputeDesc(e.target.value)}
                  rows={4}
                  required
                  minLength={10}
                  placeholder="Explain the booking issue clearly…"
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
                {disputeFeedback && (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
                    {disputeFeedback}
                  </p>
                )}
                {disputeError && <p className="text-xs text-red-600">{disputeError}</p>}
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => setDisputeOpen(false)}>
                    Close
                  </Button>
                  <Button type="submit" disabled={isSubmittingDispute}>
                    {isSubmittingDispute ? 'Submitting…' : 'Submit Dispute'}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <ReportModalButton targetType="BOOKING" targetId={bookingId} label="Report Issue" />
        </CardContent>
      </Card>
    </div>
  )
}
