import { Loader2, Star } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useListPublicReviewsQuery } from '@/features/trustOps/trustOpsApi'
import { RatingSummary, ReportModalButton, ReviewCard } from './TrustOpsComponents'

export function ListingReviewsSection({ listingId }: { listingId: string }) {
  const { data, isLoading } = useListPublicReviewsQuery({ listingId, limit: 10 })

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
          Verified Driver Reviews
        </CardTitle>
        <ReportModalButton
          targetType="LISTING"
          targetId={listingId}
          label="Report Listing"
        />
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
            Loading verified reviews…
          </div>
        ) : (
          <>
            <RatingSummary summary={data?.ratingSummary ?? null} />
            {(data?.reviews?.length ?? 0) > 0 && (
              <div className="space-y-3">
                {data!.reviews.map((rev) => (
                  <ReviewCard key={rev.id} review={rev} showReportButton />
                ))}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
