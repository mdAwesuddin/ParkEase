import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Percent, Send } from 'lucide-react'
import { BrandLogo } from '@/components/shared/BrandLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { extractApiError } from '@/features/auth/authApi'
import { SettlementHistoryTable } from '@/features/payments/components/EarningsAndSettlements'
import { SettlementStatusBadge } from '@/features/payments/components/PaymentStatusBadges'
import {
  useAdminInitiateTransferMutation,
  useCreateAdminCommissionMutation,
  useListAdminCommissionsQuery,
  useListAdminSettlementsQuery,
} from '@/features/payments/paymentApi'

export function AdminSettlementsPage() {
  const { data, isLoading, isError, refetch } = useListAdminSettlementsQuery()
  const { data: commissions = [] } = useListAdminCommissionsQuery()
  const [initiateTransfer, { isLoading: isTransferring }] = useAdminInitiateTransferMutation()
  const [createCommission, { isLoading: isSavingCommission }] = useCreateAdminCommissionMutation()
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [ruleName, setRuleName] = useState('')
  const [commissionType, setCommissionType] = useState<'PERCENTAGE' | 'FIXED'>('PERCENTAGE')
  const [percentageInput, setPercentageInput] = useState('')
  const [fixedRupeesInput, setFixedRupeesInput] = useState('')
  const [ruleNotes, setRuleNotes] = useState('')
  const [activateNow, setActivateNow] = useState(false)

  const activeCommission = commissions.find((c) => c.isActive) ?? null

  const handleTransfer = async (earningsLedgerId: string) => {
    setFeedback(null)
    setErrorMessage(null)
    try {
      await initiateTransfer({ earningsLedgerId }).unwrap()
      setFeedback('Razorpay Route transfer initiated. Settlement will update once confirmed by Razorpay.')
      void refetch()
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  const handleCreateCommission = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    setErrorMessage(null)
    try {
      const payload =
        commissionType === 'PERCENTAGE'
          ? {
              name: ruleName.trim(),
              isActive: activateNow,
              commissionType: 'PERCENTAGE' as const,
              commissionBasis: 'GROSS_BOOKING' as const,
              percentageBps: Math.round(Number(percentageInput) * 100),
              effectiveFrom: new Date().toISOString(),
              notes: ruleNotes.trim() || null,
            }
          : {
              name: ruleName.trim(),
              isActive: activateNow,
              commissionType: 'FIXED' as const,
              commissionBasis: 'GROSS_BOOKING' as const,
              fixedAmountPaise: Math.round(Number(fixedRupeesInput) * 100),
              effectiveFrom: new Date().toISOString(),
              notes: ruleNotes.trim() || null,
            }

      await createCommission(payload).unwrap()
      setFeedback(
        activateNow
          ? 'Platform commission rule saved and activated for future bookings.'
          : 'Platform commission rule saved as inactive draft.',
      )
      setRuleName('')
      setPercentageInput('')
      setFixedRupeesInput('')
      setRuleNotes('')
      setActivateNow(false)
    } catch (err) {
      setErrorMessage(extractApiError(err).message)
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <header className="border-b border-slate-200 bg-white">
        <div className="container min-h-[70px] py-3 flex flex-wrap items-center justify-between gap-3">
          <Link to="/admin/portal">
            <BrandLogo />
          </Link>
          <Badge variant="default">ADMIN SETTLEMENTS &amp; ROUTE</Badge>
        </div>
      </header>

      <main className="container py-8 max-w-6xl space-y-6">
        <Link
          to="/admin/payments"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Admin Payments
        </Link>

        <div className="space-y-1">
          <h1 className="font-heading text-2xl sm:text-3xl font-extrabold text-brand-navy">
            Owner Earnings &amp; Razorpay Route Settlements
          </h1>
          <p className="text-sm text-slate-600">
            Track owner earnings ledgers, configure authorized platform commission rules, initiate
            eligible Route transfers when activated, and audit settlement status.
          </p>
        </div>

        {feedback && (
          <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </div>
        )}
        {errorMessage && (
          <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {errorMessage}
          </div>
        )}

        {/* Platform Commission Configuration */}
        <Card data-testid="admin-commission-section">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Percent className="h-4 w-4 text-brand-teal" />
              Platform Commission Configuration
            </CardTitle>
            <CardDescription>
              Parqorbit does not invent or hardcode a platform fee. Commission remains unset (0%
              applied) until an administrator explicitly configures and activates an authorized
              rule.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-surface-soft px-4 py-3 text-xs">
              <span className="font-semibold text-slate-600">Current Active Commission Rule: </span>
              {activeCommission ? (
                <span className="font-bold text-brand-navy">
                  {activeCommission.name} (
                  {activeCommission.commissionType === 'PERCENTAGE'
                    ? `${((activeCommission.percentageBps ?? 0) / 100).toFixed(2)}%`
                    : `₹${((activeCommission.fixedAmountPaise ?? 0) / 100).toFixed(2)} flat`}
                  )
                </span>
              ) : (
                <span className="font-bold text-amber-800">
                  Not configured (0% applied until an authorized commission rate is activated)
                </span>
              )}
            </div>

            <form
              onSubmit={(e) => void handleCreateCommission(e)}
              className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">
                  Rule Name
                </label>
                <Input
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Standard Marketplace Fee"
                  required
                  minLength={2}
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">
                  Type
                </label>
                <select
                  value={commissionType}
                  onChange={(e) => setCommissionType(e.target.value as 'PERCENTAGE' | 'FIXED')}
                  className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                >
                  <option value="PERCENTAGE">Percentage (%)</option>
                  <option value="FIXED">Fixed Amount (INR)</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-500">
                  {commissionType === 'PERCENTAGE' ? 'Rate (%)' : 'Fixed Fee (₹)'}
                </label>
                {commissionType === 'PERCENTAGE' ? (
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={percentageInput}
                    onChange={(e) => setPercentageInput(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                ) : (
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={fixedRupeesInput}
                    onChange={(e) => setFixedRupeesInput(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                )}
              </div>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={activateNow}
                    onChange={(e) => setActivateNow(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Activate
                </label>
                <Button type="submit" size="sm" disabled={isSavingCommission}>
                  {isSavingCommission ? 'Saving…' : 'Save Rule'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-sm text-slate-500 gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
            Loading settlements…
          </div>
        ) : isError || !data ? (
          <Card>
            <CardContent className="p-8 text-center text-sm text-red-600">
              Unable to load admin settlements.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-6">
            {!data.routeEnabled && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <strong>Razorpay Route Disabled (`RAZORPAY_ROUTE_ENABLED=false`):</strong> Transfers
                cannot be executed until Route is approved and enabled on the Parqorbit Razorpay
                merchant account.
              </div>
            )}

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Pending Owner Earnings Ledgers ({data.pendingEarnings.length})
                </CardTitle>
                <CardDescription>
                  Captured bookings awaiting Route transfer or manual settlement tracking.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {data.pendingEarnings.length === 0 ? (
                  <p className="p-6 text-center text-xs text-slate-500">
                    No pending owner earnings awaiting transfer.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-y border-slate-200 bg-surface-soft text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Booking</th>
                        <th className="px-4 py-3">Owner / Linked Account</th>
                        <th className="px-4 py-3">Net Earnings</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Transfer</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.pendingEarnings.map((item) => (
                        <tr key={item.earningsLedgerId}>
                          <td className="px-4 py-3">
                            <p className="font-mono font-bold text-brand-navy">{item.bookingReference}</p>
                            <p className="text-[11px] text-slate-500">{item.listingTitle}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-brand-navy">{item.ownerEmail}</p>
                            <p className="text-[11px] text-slate-500">
                              Route Account: {item.linkedAccountStatus}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-extrabold text-brand-teal">
                            {item.netEarningsFormatted}
                          </td>
                          <td className="px-4 py-3">
                            <SettlementStatusBadge status={item.settlementStatus} />
                          </td>
                          <td className="px-4 py-3">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!data.routeEnabled || isTransferring}
                              onClick={() => void handleTransfer(item.earningsLedgerId)}
                            >
                              <Send className="h-3.5 w-3.5" />
                              Initiate Transfer
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>

            <div className="space-y-2">
              <h2 className="font-heading text-lg font-extrabold text-brand-navy">
                Transfer &amp; Settlement Records ({data.settlements.length})
              </h2>
              <SettlementHistoryTable settlements={data.settlements} showOwnerColumn />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
