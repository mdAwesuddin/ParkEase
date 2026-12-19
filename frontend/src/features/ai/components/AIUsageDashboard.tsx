import { useEffect, useState } from 'react'
import { CheckCircle2, Coins, Cpu, Save, Shield } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useGetAdminAIUsageQuery, useUpdateAdminAISettingsMutation } from '@/features/ai/aiApi'
import type { AIFeatureType } from '@/features/ai/aiTypes'
import { extractApiError } from '@/features/auth/authApi'

const FEATURE_LIST: AIFeatureType[] = [
  'NL_SEARCH',
  'RECOMMENDATIONS',
  'PARKING_ASSISTANT',
  'SUPPORT_ASSISTANT',
  'LISTING_WRITER',
  'OWNER_INSIGHTS',
  'DEMAND_FORECAST',
  'PRICING_RECOMMENDATION',
  'ADMIN_INSIGHTS',
  'ANOMALY_DETECTION',
]

export function AIUsageDashboard() {
  const [days, setDays] = useState(14)
  const { data: usage, isLoading } = useGetAdminAIUsageQuery({ days })
  const [updateSettings, { isLoading: isSaving }] = useUpdateAdminAISettingsMutation()

  const [aiEnabled, setAiEnabled] = useState(false)
  const [cacheEnabled, setCacheEnabled] = useState(true)
  const [personalizationEnabled, setPersonalizationEnabled] = useState(true)
  const [dailyGlobalLimit, setDailyGlobalLimit] = useState('1000')
  const [dailyUserLimit, setDailyUserLimit] = useState('30')
  const [maxOutputTokens, setMaxOutputTokens] = useState('1500')
  const [enabledFeatures, setEnabledFeatures] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (usage?.settings) {
      setAiEnabled(usage.settings.aiEnabled)
      setCacheEnabled(usage.settings.cacheEnabled)
      setPersonalizationEnabled(usage.settings.personalizationEnabled)
      setDailyGlobalLimit(String(usage.settings.dailyGlobalRequestLimit))
      setDailyUserLimit(String(usage.settings.dailyPerUserRequestLimit))
      setMaxOutputTokens(String(usage.settings.maxOutputTokens))
      setEnabledFeatures(usage.settings.enabledFeatures)
    }
  }, [usage])

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedback(null)
    setErrorMsg(null)
    try {
      await updateSettings({
        aiEnabled,
        cacheEnabled,
        personalizationEnabled,
        dailyGlobalRequestLimit: Number(dailyGlobalLimit),
        dailyPerUserRequestLimit: Number(dailyUserLimit),
        maxOutputTokens: Number(maxOutputTokens),
        enabledFeatures: enabledFeatures as Record<AIFeatureType, boolean>,
        reason: reason.trim(),
      }).unwrap()
      setFeedback('AI settings saved and recorded in Admin Audit Logs.')
      setReason('')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  if (isLoading || !usage) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
        Loading AI usage metrics and controls…
      </div>
    )
  }

  return (
    <div className="space-y-5" data-testid="ai-usage-dashboard">
      {/* Usage KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-brand-navy flex items-center gap-2">
          <Cpu className="h-4 w-4 text-brand-teal" />
          AI Usage, Cost &amp; Quota Telemetry
        </h2>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          aria-label="AI usage timeframe"
          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium"
        >
          <option value={7}>Last 7 Days</option>
          <option value={14}>Last 14 Days</option>
          <option value={30}>Last 30 Days</option>
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Requests ({usage.windowDays}d)</p>
          <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
            {usage.totals.totalRequests}
          </p>
          <p className="text-[11px] text-slate-500">
            Today provider calls: {usage.totals.todayProviderCalls}/{usage.totals.dailyGlobalLimit}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Cache Hit / Fallback</p>
          <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
            {usage.totals.cacheHitRatePct}%{' '}
            <span className="text-sm text-slate-400">({usage.totals.fallbackCount} fallback)</span>
          </p>
          <p className="text-[11px] text-slate-500">Avg latency: {usage.totals.averageDurationMs} ms</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Total Tokens</p>
          <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
            {usage.totals.totalTokens.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500">Success rate: {usage.totals.successRatePct}%</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Coins className="h-3.5 w-3.5 text-brand-teal" />
            Estimated Provider Cost
          </p>
          <p className="mt-1 text-2xl font-bold text-brand-navy tabular-nums">
            ${usage.totals.estimatedCostUsd.toFixed(4)}
          </p>
          <p className="text-[11px] text-slate-500">
            Provider: {usage.settings.provider} ({usage.settings.apiKeyConfigured ? 'key set' : 'no key'})
          </p>
        </div>
      </div>

      {/* Admin Controls Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        data-testid="admin-ai-settings-form"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
            <Shield className="h-4 w-4 text-brand-teal" />
            AI Feature Controls &amp; Rate Limits (Audited)
          </h3>
          <Badge variant={usage.settings.apiKeyConfigured ? 'teal' : 'amber'} className="text-[10px]">
            {usage.settings.apiKeyConfigured ? 'Provider Key Configured' : 'Provider Key Not Set'}
          </Badge>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={aiEnabled}
              onChange={(e) => setAiEnabled(e.target.checked)}
            />
            <span className="font-semibold text-brand-navy">Master AI Enabled</span>
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={cacheEnabled}
              onChange={(e) => setCacheEnabled(e.target.checked)}
            />
            <span className="font-semibold text-brand-navy">Response Cache Enabled</span>
          </label>
          <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={personalizationEnabled}
              onChange={(e) => setPersonalizationEnabled(e.target.checked)}
            />
            <span className="font-semibold text-brand-navy">Personalization Enabled</span>
          </label>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="text-xs font-medium text-slate-600">Daily Global Limit</label>
            <Input
              type="number"
              min={1}
              value={dailyGlobalLimit}
              onChange={(e) => setDailyGlobalLimit(e.target.value)}
              className="mt-1 h-9 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600">Per-User Daily Limit</label>
            <Input
              type="number"
              min={1}
              value={dailyUserLimit}
              onChange={(e) => setDailyUserLimit(e.target.value)}
              className="mt-1 h-9 text-xs"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-slate-600">Max Output Tokens</label>
            <Input
              type="number"
              min={64}
              max={4096}
              value={maxOutputTokens}
              onChange={(e) => setMaxOutputTokens(e.target.value)}
              className="mt-1 h-9 text-xs"
            />
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-600">Individual Capability Toggles</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-[11px]">
            {FEATURE_LIST.map((feat) => (
              <label
                key={feat}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={enabledFeatures[feat] !== false}
                  onChange={(e) =>
                    setEnabledFeatures((prev) => ({ ...prev, [feat]: e.target.checked }))
                  }
                />
                <span className="truncate">{feat.replace(/_/g, ' ')}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Mandatory audit reason (min 5 chars), e.g. Adjust daily quota"
            required
            minLength={5}
            className="flex-1 h-9 text-xs"
          />
          <Button type="submit" size="sm" disabled={isSaving || reason.trim().length < 5}>
            <Save className="h-3.5 w-3.5" />
            {isSaving ? 'Saving…' : 'Save AI Settings'}
          </Button>
        </div>

        {errorMsg && <p className="text-xs text-red-700">{errorMsg}</p>}
        {feedback && (
          <p className="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="h-4 w-4" />
            {feedback}
          </p>
        )}
      </form>
    </div>
  )
}
