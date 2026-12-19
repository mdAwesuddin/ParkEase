import { Link } from 'react-router-dom'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { OwnerInsightsDashboard } from '@/features/ai/components/OwnerInsightsDashboard'

export function OwnerInsightsPage() {
  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-teal">
              <Sparkles className="h-3.5 w-3.5" />
              Owner Business Intelligence
            </p>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy mt-1">
              Demand, Revenue &amp; Smart Pricing Insights
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Verified earnings, real bay-hour occupancy, demand forecasts when sufficient history
              is available, and advisory pricing recommendations.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/owner/listings">
              <ArrowLeft className="h-4 w-4" />
              My Listings
            </Link>
          </Button>
        </div>

        <OwnerInsightsDashboard />
      </main>
    </div>
  )
}
