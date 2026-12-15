import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Download, Loader2, Radar, ShieldAlert, Sparkles } from 'lucide-react'
import { useAppSelector } from '@/app/hooks'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  useGetAdminOperationalInsightsQuery,
  useRunAdminAnomalyScanMutation,
} from '@/features/ai/aiApi'
import type { AdminAnomalyScanResponse } from '@/features/ai/aiTypes'
import { extractApiError } from '@/features/auth/authApi'
import { AIUsageDashboard } from './AIUsageDashboard'

export function AdminAIInsightsDashboard() {
  const [category, setCategory] = useState('ALL')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [scanResult, setScanResult] = useState<AdminAnomalyScanResponse | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const accessToken = useAppSelector((s) => s.auth.accessToken)

  const { data: insights, isLoading } = useGetAdminOperationalInsightsQuery({
    category,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  })
  const [runAnomalyScan, { isLoading: isScanning }] = useRunAdminAnomalyScanMutation()

  const handleRunScan = async () => {
    setScanError(null)
    try {
      const res = await runAnomalyScan({ windowDays: 30, includeAiRanking: true }).unwrap()
      setScanResult(res)
    } catch (err) {
      setScanError(extractApiError(err).message)
    }
  }

  const handleExportCsv = async () => {
    const base = import.meta.env.VITE_API_BASE_URL || '/api/v1'
    const params = new URLSearchParams({ category, export: 'csv' })
    if (dateFrom) params.set('dateFrom', dateFrom)
    if (dateTo) params.set('dateTo', dateTo)
    const response = await fetch(`${base}/admin/operational-insights?${params.toString()}`, {
      credentials: 'include',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    })
    if (!response.ok) return
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `parqorbit-operational-insights.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6" data-testid="admin-ai-insights-dashboard">
      {/* Filter + Export + Anomaly Scan Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Operational category"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-brand-navy"
          >
            <option value="ALL">All Operational Domains</option>
            <option value="BOOKINGS">Bookings</option>
            <option value="PAYMENTS">Payments</option>
            <option value="TRUST_OPS">Trust &amp; Operations</option>
            <option value="SUPPORT">Support &amp; Disputes</option>
            <option value="LISTINGS">Listings &amp; Moderation</option>
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date from"
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Date to"
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export Aggregated CSV
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isScanning}
            data-testid="run-anomaly-scan-btn"
            onClick={handleRunScan}
          >
            {isScanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
            Run Two-Layer Anomaly Scan
          </Button>
        </div>
      </div>

      {/* Aggregated Operational Summary */}
      {isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-500 flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-brand-teal" />
          Aggregating platform operational metrics…
        </div>
      ) : insights ? (
        <>
          <div className="rounded-2xl border border-brand-teal/25 bg-brand-teal-soft/50 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-brand-teal" />
                Advisory Platform Summary (Aggregated • Zero PII)
              </h2>
              <Badge variant={insights.aiEnhanced ? 'teal' : 'neutral'} className="text-[10px]">
                {insights.aiEnhanced ? `AI (${insights.providerUsed})` : 'Deterministic Summary'}
              </Badge>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">{insights.summary}</p>
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700">
              {insights.highlights.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
            <p className="text-[11px] text-slate-500">{insights.disclaimer}</p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {insights.relatedQueues.map((q) => (
              <Link
                key={q.path}
                to={q.path}
                className="rounded-2xl border border-slate-200 bg-white p-4 hover:border-brand-teal transition-colors flex items-center justify-between"
              >
                <span className="text-xs font-semibold text-brand-navy">{q.label}</span>
                <Badge variant={q.count > 0 ? 'amber' : 'neutral'} className="tabular-nums">
                  {q.count}
                </Badge>
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {/* Two-Layer Anomaly Detection Scan Results */}
      {scanError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {scanError}
        </div>
      )}

      {scanResult && (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 space-y-3"
          data-testid="anomaly-scan-results"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-600" />
              Anomaly Scan Results ({scanResult.flagsDetectedOrUpdated} advisory signal(s))
            </h3>
            <Link to="/admin/risk-flags" className="text-xs font-semibold text-brand-teal hover:underline">
              Review in Risk Monitoring Queue →
            </Link>
          </div>
          {scanResult.detectedFlags.length === 0 ? (
            <p className="text-xs text-slate-600">
              No threshold or statistical anomalies detected in the last {scanResult.windowDays} days.
            </p>
          ) : (
            <div className="space-y-2">
              {scanResult.detectedFlags.map((f) => (
                <div
                  key={f.id}
                  className="rounded-xl border border-amber-200 bg-white p-3 text-xs flex items-start justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      <span className="font-bold text-brand-navy">{f.signalType}</span>
                      <Badge variant="amber" className="text-[10px]">
                        {f.severity} ({f.score}/100)
                      </Badge>
                    </div>
                    <p className="text-slate-600">{f.summary}</p>
                  </div>
                  <Badge variant="neutral" className="text-[10px] shrink-0">
                    {f.layer}
                  </Badge>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-slate-500">{scanResult.advisoryNotice}</p>
        </div>
      )}

      {/* AI Usage & Settings Dashboard */}
      <AIUsageDashboard />
    </div>
  )
}
