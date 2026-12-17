import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Megaphone, Sparkles } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  FeaturedListingCard,
  PromotionCard,
} from '@/features/growth/components/PromotionAndAnalyticsComponents'
import {
  useDisableAdminPromotionMutation,
  useGetAdminFeaturedListingsQuery,
  useGetAdminPromotionsQuery,
  useModerateAdminFeaturedListingMutation,
} from '@/features/growth/growthApi'

export function AdminPromotionsPage() {
  const [tab, setTab] = useState<'featured' | 'ownerPromos'>('featured')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const { data: featuredData } = useGetAdminFeaturedListingsQuery({ page: 1, limit: 30 })
  const { data: promosData } = useGetAdminPromotionsQuery({ page: 1, limit: 30 })

  const [moderateFeatured, { isLoading: moderating }] = useModerateAdminFeaturedListingMutation()
  const [disablePromo, { isLoading: disabling }] = useDisableAdminPromotionMutation()

  const handleModerateFeatured = async (id: string, action: 'PAUSE' | 'RESUME' | 'TERMINATE') => {
    setErrorMsg(null)
    setFeedback(null)
    try {
      await moderateFeatured({
        id,
        action,
        reason: `Admin moderation action (${action}) from marketplace promotions desk`,
      }).unwrap()
      setFeedback(`Featured listing updated (${action}).`)
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  const handleDisablePromo = async (id: string) => {
    setErrorMsg(null)
    setFeedback(null)
    try {
      await disablePromo({
        id,
        reason: 'Disabled by administrator for marketplace policy review.',
      }).unwrap()
      setFeedback('Owner promotional campaign disabled and audited.')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title="Featured Listings & Owner Promotions"
      subtitle="Review sponsored listing placements and monitor owner-created promotional campaigns for marketplace compliance."
    >
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={tab === 'featured' ? 'navy' : 'outline'}
          onClick={() => setTab('featured')}
        >
          <Sparkles className="h-3.5 w-3.5 text-brand-teal" />
          Featured &amp; Sponsored ({featuredData?.featuredListings.length ?? 0})
        </Button>
        <Button
          size="sm"
          variant={tab === 'ownerPromos' ? 'navy' : 'outline'}
          onClick={() => setTab('ownerPromos')}
        >
          <Megaphone className="h-3.5 w-3.5 text-brand-teal" />
          Owner Promotions ({promosData?.promotions.length ?? 0})
        </Button>
      </div>

      {feedback && (
        <div className="rounded-2xl border border-brand-teal/40 bg-brand-teal-soft/50 p-4 text-xs font-semibold text-brand-navy flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {tab === 'featured' && (
        <>
          {(featuredData?.featuredListings ?? []).length === 0 ? (
            <Card className="border-slate-200">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No featured or sponsored listings have been activated yet.
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredData!.featuredListings.map((fl) => (
                <FeaturedListingCard
                  key={fl.id}
                  item={fl}
                  actions={
                    <>
                      {fl.status === 'ACTIVE' && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={moderating}
                          onClick={() => void handleModerateFeatured(fl.id, 'PAUSE')}
                        >
                          Pause
                        </Button>
                      )}
                      {fl.status === 'PAUSED' && (
                        <Button
                          size="sm"
                          variant="navy"
                          disabled={moderating}
                          onClick={() => void handleModerateFeatured(fl.id, 'RESUME')}
                        >
                          Resume
                        </Button>
                      )}
                      {fl.status !== 'TERMINATED' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-600 hover:bg-red-50"
                          disabled={moderating}
                          onClick={() => void handleModerateFeatured(fl.id, 'TERMINATE')}
                        >
                          Terminate
                        </Button>
                      )}
                    </>
                  }
                />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'ownerPromos' && (
        <>
          {(promosData?.promotions ?? []).length === 0 ? (
            <Card className="border-slate-200">
              <CardContent className="p-8 text-center text-xs text-slate-500">
                No owner promotional campaigns recorded yet.
              </CardContent>
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {promosData!.promotions.map((promo) => (
                <PromotionCard
                  key={promo.id}
                  promotion={promo}
                  actions={
                    promo.status !== 'DISABLED_BY_ADMIN' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-50"
                        disabled={disabling}
                        onClick={() => void handleDisablePromo(promo.id)}
                      >
                        Disable Campaign
                      </Button>
                    ) : undefined
                  }
                />
              ))}
            </div>
          )}
        </>
      )}
    </AdminLayout>
  )
}
