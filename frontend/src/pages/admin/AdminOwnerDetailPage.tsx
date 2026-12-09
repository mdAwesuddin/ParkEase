import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { extractApiError } from '@/features/auth/authApi'
import {
  AccountStatusBadge,
  OwnerDocumentRow,
  OwnerVerificationStatusBadge,
  VerificationHistoryTimeline,
} from '@/features/trustOps/components/TrustOpsComponents'
import {
  useAdminApproveDocumentMutation,
  useAdminApproveOwnerMutation,
  useAdminReactivateOwnerMutation,
  useAdminRejectDocumentMutation,
  useAdminRejectOwnerMutation,
  useAdminRequestOwnerInfoMutation,
  useAdminSuspendOwnerMutation,
  useGetAdminOwnerDetailQuery,
} from '@/features/trustOps/trustOpsApi'

export function AdminOwnerDetailPage() {
  const { ownerId = '' } = useParams()
  const { data: owner, isLoading, isError } = useGetAdminOwnerDetailQuery(ownerId, {
    skip: !ownerId,
  })

  const [approveOwner, { isLoading: isApproving }] = useAdminApproveOwnerMutation()
  const [rejectOwner, { isLoading: isRejecting }] = useAdminRejectOwnerMutation()
  const [requestInfo, { isLoading: isRequesting }] = useAdminRequestOwnerInfoMutation()
  const [suspendOwner, { isLoading: isSuspending }] = useAdminSuspendOwnerMutation()
  const [reactivateOwner, { isLoading: isReactivating }] = useAdminReactivateOwnerMutation()
  const [approveDoc] = useAdminApproveDocumentMutation()
  const [rejectDoc] = useAdminRejectDocumentMutation()

  const [decisionNote, setDecisionNote] = useState('')
  const [accountReason, setAccountReason] = useState('')
  const [docRejectId, setDocRejectId] = useState<string | null>(null)
  const [docRejectReason, setDocRejectReason] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const runAction = async (fn: () => Promise<string>) => {
    setFeedback(null)
    setErrorMsg(null)
    try {
      const msg = await fn()
      setFeedback(msg)
      setDecisionNote('')
      setAccountReason('')
    } catch (err) {
      setErrorMsg(extractApiError(err).message)
    }
  }

  return (
    <AdminLayout
      title={owner?.profile?.businessName || owner?.email || 'Owner Profile Review'}
      subtitle="Inspect personal & business details, review private verification documents, decide verification status, and manage account standing."
      actions={
        <Button size="sm" variant="outline" asChild>
          <Link to="/admin/owners">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Owners
          </Link>
        </Button>
      }
    >
      {feedback && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {feedback}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-16 gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-brand-teal" />
          Loading owner profile…
        </div>
      ) : isError || !owner ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-red-600">
            Owner profile could not be loaded.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Status Summary Strip */}
          <Card>
            <CardContent className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  {owner.profile && (
                    <OwnerVerificationStatusBadge status={owner.profile.verificationStatus} />
                  )}
                  <AccountStatusBadge status={owner.accountStatus} />
                  {owner.roles.map((r) => (
                    <Badge key={r} variant="neutral">
                      {r}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-slate-600">
                  Registered {new Date(owner.createdAt).toLocaleDateString()} · Last activity{' '}
                  {new Date(owner.lastActiveAt).toLocaleString()}
                </p>
                {owner.suspensionReason && (
                  <p className="text-xs font-semibold text-rose-700">
                    Suspension reason: {owner.suspensionReason}
                  </p>
                )}
              </div>
              <div className="text-right text-xs">
                <p className="text-slate-500">Net Earnings / Gross</p>
                <p className="font-heading text-lg font-extrabold text-brand-teal">
                  {owner.marketplace.netEarningsFormatted}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({owner.marketplace.grossEarningsFormatted})
                  </span>
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Personal & Business Profile */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Personal &amp; Business Details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-400">Owner Name</p>
                  <p className="font-semibold text-brand-navy">{owner.profile?.displayName || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Account Email</p>
                  <p className="font-semibold text-brand-navy">{owner.email}</p>
                </div>
                <div>
                  <p className="text-slate-400">Phone</p>
                  <p className="font-semibold text-brand-navy">{owner.profile?.phone || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Business Name</p>
                  <p className="font-semibold text-brand-navy">{owner.profile?.businessName || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Business Type</p>
                  <p className="font-semibold text-brand-navy">{owner.profile?.businessType || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-400">Business Email / Phone</p>
                  <p className="font-semibold text-brand-navy">
                    {owner.profile?.businessEmail || '—'} · {owner.profile?.businessPhone || '—'}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-slate-400">Business Address</p>
                  <p className="font-semibold text-brand-navy">
                    {[
                      owner.profile?.addressLine1,
                      owner.profile?.addressLine2,
                      owner.profile?.city,
                      owner.profile?.state,
                      owner.profile?.country,
                      owner.profile?.postalCode,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Not provided'}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-slate-400">Registration Reference</p>
                  <p className="font-mono font-semibold text-brand-navy">
                    {owner.profile?.businessRegistrationNumber || '—'}
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Verification Decision Controls */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-brand-teal" />
                  Verification Decision
                </CardTitle>
                <CardDescription>
                  Approve, reject (reason required), or request additional information from the owner.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <textarea
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  rows={3}
                  placeholder="Enter approval note, mandatory rejection reason, or information request instructions…"
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isApproving}
                    onClick={() =>
                      void runAction(async () => {
                        await approveOwner({
                          ownerId: owner.ownerId,
                          note: decisionNote.trim() || undefined,
                        }).unwrap()
                        return 'Owner verification approved and owner notified.'
                      })
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Owner
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isRequesting || decisionNote.trim().length < 5}
                    onClick={() =>
                      void runAction(async () => {
                        await requestInfo({
                          ownerId: owner.ownerId,
                          message: decisionNote.trim(),
                        }).unwrap()
                        return 'Information request sent to owner.'
                      })
                    }
                  >
                    <MessageSquareWarning className="h-3.5 w-3.5" />
                    Request Information
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="text-rose-700 border-rose-200 hover:bg-rose-50"
                    disabled={isRejecting || decisionNote.trim().length < 5}
                    onClick={() =>
                      void runAction(async () => {
                        await rejectOwner({
                          ownerId: owner.ownerId,
                          reason: decisionNote.trim(),
                        }).unwrap()
                        return 'Owner verification rejected with recorded reason.'
                      })
                    }
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject Owner
                  </Button>
                </div>
                {owner.requiredDocumentCategories.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Configured required document categories:{' '}
                    <strong>{owner.requiredDocumentCategories.join(', ')}</strong>
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Private Documents */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Private Verification Documents ({owner.documents.length})
              </CardTitle>
              <CardDescription>
                Stored in private non-public storage. Every preview/download requires ADMIN authorization.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {owner.documents.length === 0 ? (
                <p className="text-xs text-slate-500">No verification documents uploaded yet.</p>
              ) : (
                owner.documents.map((doc) => (
                  <div key={doc.id} className="space-y-2">
                    <OwnerDocumentRow
                      doc={doc}
                      endpointPath={`/admin/owner-documents/${doc.id}`}
                      adminActions={
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void runAction(async () => {
                                await approveDoc({ documentId: doc.id }).unwrap()
                                return `Approved document ${doc.originalFileName}.`
                              })
                            }
                          >
                            Approve Doc
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-rose-700 border-rose-200"
                            onClick={() => {
                              setDocRejectId(docRejectId === doc.id ? null : doc.id)
                              setDocRejectReason('')
                            }}
                          >
                            Reject / Replace
                          </Button>
                        </div>
                      }
                    />
                    {docRejectId === doc.id && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 flex flex-col sm:flex-row gap-2">
                        <input
                          value={docRejectReason}
                          onChange={(e) => setDocRejectReason(e.target.value)}
                          placeholder="Mandatory reason for rejecting or requesting replacement…"
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={docRejectReason.trim().length < 5}
                          onClick={() =>
                            void runAction(async () => {
                              await rejectDoc({
                                documentId: doc.id,
                                reason: docRejectReason.trim(),
                                requestReplacement: true,
                              }).unwrap()
                              setDocRejectId(null)
                              return `Requested replacement for ${doc.originalFileName}.`
                            })
                          }
                        >
                          Request Replacement
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-rose-700"
                          disabled={docRejectReason.trim().length < 5}
                          onClick={() =>
                            void runAction(async () => {
                              await rejectDoc({
                                documentId: doc.id,
                                reason: docRejectReason.trim(),
                                requestReplacement: false,
                              }).unwrap()
                              setDocRejectId(null)
                              return `Rejected document ${doc.originalFileName}.`
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Account Suspension / Reactivation (Separate from Verification!) */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                Account Suspension &amp; Reactivation
              </CardTitle>
              <CardDescription>
                Account standing is independent of verification status. Suspending an owner pauses
                new bookings while preserving existing confirmed bookings ({owner.marketplace.activeFutureConfirmedBookings}{' '}
                active/future) for explicit operational review.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                value={accountReason}
                onChange={(e) => setAccountReason(e.target.value)}
                rows={2}
                placeholder="Mandatory audit reason for suspension or reactivation…"
                className="w-full rounded-xl border border-slate-200 p-3 text-xs"
              />
              {owner.accountStatus === 'ACTIVE' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="text-rose-700 border-rose-200 hover:bg-rose-50"
                  disabled={isSuspending || accountReason.trim().length < 5}
                  onClick={() =>
                    void runAction(async () => {
                      const res = await suspendOwner({
                        ownerId: owner.ownerId,
                        reason: accountReason.trim(),
                      }).unwrap()
                      return res.operationalNotice
                        ? `Owner suspended. ${res.operationalNotice}`
                        : 'Owner account suspended and sessions revoked.'
                    })
                  }
                >
                  Suspend Owner Account
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  disabled={isReactivating || accountReason.trim().length < 5}
                  onClick={() =>
                    void runAction(async () => {
                      await reactivateOwner({
                        ownerId: owner.ownerId,
                        reason: accountReason.trim(),
                      }).unwrap()
                      return 'Owner account reactivated.'
                    })
                  }
                >
                  Reactivate Owner Account
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Marketplace Footprint & Review History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Marketplace Footprint ({owner.marketplace.listings.length} listings ·{' '}
                  {owner.marketplace.totalBookings} bookings)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-surface-soft p-2.5">
                    <p className="text-slate-500">Approved</p>
                    <p className="font-bold text-emerald-700">{owner.marketplace.listingsByStatus.approved}</p>
                  </div>
                  <div className="rounded-xl bg-surface-soft p-2.5">
                    <p className="text-slate-500">Completed Sessions</p>
                    <p className="font-bold text-brand-navy">{owner.marketplace.completedSessions}</p>
                  </div>
                  <div className="rounded-xl bg-surface-soft p-2.5">
                    <p className="text-slate-500">Obligations Due</p>
                    <p className="font-bold text-brand-teal">
                      {owner.marketplace.outstandingObligationsFormatted}
                    </p>
                  </div>
                </div>
                {owner.marketplace.listings.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-brand-navy">{l.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {l.city} · {l.status} · {l.bookingsCount} booking(s)
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" asChild>
                      <Link to={`/admin/listings/${l.id}`}>Inspect</Link>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Verification &amp; Account History</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <VerificationHistoryTimeline items={owner.reviewHistory} />
                {owner.accountActions.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-[11px] font-bold uppercase text-slate-400">Account Actions</p>
                    {owner.accountActions.map((a) => (
                      <div key={a.id} className="text-xs text-slate-600">
                        <strong>{a.actionType}</strong> ({a.previousStatus} → {a.newStatus}): {a.reason}{' '}
                        <span className="text-slate-400">
                          — {new Date(a.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
