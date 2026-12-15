import { Link } from 'react-router-dom'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Button } from '@/components/ui/button'
import { ParkingAssistant } from '@/features/ai/components/ParkingAssistant'

export function ParkingAssistantPage() {
  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-teal">
              <Sparkles className="h-3.5 w-3.5" />
              Parqorbit Smart Parking
            </p>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy mt-1">
              AI Parking Assistant
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Ask about verified parking near you, pricing, QR entry passes, cancellation policies,
              or your signed-in bookings.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/search">
              <ArrowLeft className="h-4 w-4" />
              Back to Parking Search
            </Link>
          </Button>
        </div>

        <ParkingAssistant contextType="PARKING_ASSISTANT" />
      </main>
      <Footer />
    </div>
  )
}
