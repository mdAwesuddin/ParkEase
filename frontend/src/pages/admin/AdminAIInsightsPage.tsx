import { AdminLayout } from '@/components/layout/AdminLayout'
import { AdminAIInsightsDashboard } from '@/features/ai/components/AdminAIInsightsDashboard'

export function AdminAIInsightsPage() {
  return (
    <AdminLayout
      title="AI Operational Insights & Usage"
      subtitle="Aggregated non-PII platform intelligence, two-layer anomaly scanning, AI usage/cost tracking, and audited capability controls."
    >
      <AdminAIInsightsDashboard />
    </AdminLayout>
  )
}
