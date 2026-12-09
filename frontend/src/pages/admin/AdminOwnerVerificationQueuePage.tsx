import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  AccountStatusBadge,
  OwnerVerificationStatusBadge,
} from '@/features/trustOps/components/TrustOpsComponents'
import { useListAdminVerificationQueueQuery } from '@/features/trustOps/trustOpsApi'

const QUEUE_TABS = [
  { key: 'PENDING_REVIEW', label: 'Pending Review' },
  { key: 'INFORMATION_REQUESTED', label: 'Information Requested' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'SUSPENDED', label: 'Suspended' },
] as const

export function AdminOwnerVerificationQueuePage() {
  const [status, setStatus] = useState<(typeof QUEUE_TABS)[number]['key']>('PENDING_REVIEW')
  const { data, isLoading, isError } = useListAdminVerificationQueueQuery({ status, limit: 30 })

  return (
    <AdminLayout
      title="Owner Verification Queue"
      subtitle="Review pending owner onboarding profiles, verify private documents, request missing details, or issue verification decisions."
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/admin/owners">All Owners Directory</Link>
        </Button>
      }
    >
      <div className="flex flex-wrap gap-2">
        {QUEUE_TABS.map((tab) => (
          <Button
            key={tab.key}
            size="sm"
            variant={status === tab.key ? 'default' : 'outline'}
            onClick={() => setStatus(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading verification queue…
        </div>
      ) : isError || !data ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Unable to load verification queue.
          </CardContent>
        </Card>
      ) : data.owners.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            No owners currently in <strong>{status.replace(/_/g, ' ')}</strong>.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.owners.map((owner) => (
            <Card key={owner.ownerId}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-heading text-base font-extrabold text-brand-navy">
                      {owner.businessName || 'Business name not provided'}
                    </p>
                    <p className="text-xs text-slate-600">
                      {owner.displayName || 'Unnamed owner'} · {owner.email}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <OwnerVerificationStatusBadge status={owner.verificationStatus} />
                    {owner.accountStatus !== 'ACTIVE' && (
                      <AccountStatusBadge status={owner.accountStatus} />
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
                  <span>
                    {owner.activeDocumentsCount} document(s) · Submitted{' '}
                    {owner.submittedAt ? new Date(owner.submittedAt).toLocaleDateString() : '—'}
                  </span>
                  <Button size="sm" asChild>
                    <Link to={`/admin/owners/${owner.ownerId}/verification`}>Open Review</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </AdminLayout>
  )
}
