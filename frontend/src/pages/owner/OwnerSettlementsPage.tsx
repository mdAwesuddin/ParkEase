import { Link } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { SettlementHistoryTable } from '@/features/payments/components/EarningsAndSettlements'
import { useListOwnerSettlementsQuery } from '@/features/payments/paymentApi'

export function OwnerSettlementsPage() {
  const { data, isLoading, isError } = useListOwnerSettlementsQuery()

  return (
    <div className="min-h-screen flex flex-col bg-surface-soft">
      <Navbar />
      <main className="container flex-1 py-8 lg:py-10 max-w-6xl space-y-6">
        <Link
          to="/owner/earnings"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Owner Earnings
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <Badge variant="teal">Razorpay Route Settlements</Badge>
            <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
              Transfer &amp; Settlement History
            </h1>
            <p className="text-sm text-slate-600">
              Pending transfers are tracked separately from bank-settled payouts. Settlement marks
              complete only after Razorpay confirms settlement.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to="/owner/earnings">View Earnings Overview</Link>
          </Button>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading settlement history…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load settlement history.
            </CardContent>
          </Card>
        ) : (
          <>
            {!data.routeEnabled && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <strong>Automated Bank Transfers Pending Activation:</strong> Automated Razorpay
                Route payouts are not yet enabled. Pending owner earnings remain securely tracked
                in your earnings ledger for manual settlement.
              </div>
            )}

            <SettlementHistoryTable settlements={data.settlements} />
          </>
        )}
      </main>
      <Footer />
    </div>
  )
}
