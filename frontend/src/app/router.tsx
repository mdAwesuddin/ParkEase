import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { SessionBootstrap } from '@/features/auth/SessionBootstrap'
import { BookingRealtimeBridge } from '@/features/bookings/BookingRealtimeBridge'
import { LandingPage } from '@/pages/LandingPage'

const UserLoginPage = lazy(() =>
  import('@/pages/auth/UserLoginPage').then((m) => ({ default: m.UserLoginPage })),
)
const OwnerLoginPage = lazy(() =>
  import('@/pages/auth/OwnerLoginPage').then((m) => ({ default: m.OwnerLoginPage })),
)
const AdminLoginPage = lazy(() =>
  import('@/pages/auth/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })),
)
const CustomerAccountPage = lazy(() =>
  import('@/pages/account/CustomerAccountPage').then((m) => ({
    default: m.CustomerAccountPage,
  })),
)
const OwnerOnboardingPage = lazy(() =>
  import('@/pages/account/OwnerOnboardingPage').then((m) => ({
    default: m.OwnerOnboardingPage,
  })),
)
const AdminPortalPage = lazy(() =>
  import('@/pages/account/AdminPortalPage').then((m) => ({
    default: m.AdminPortalPage,
  })),
)
const ParkingSearchPage = lazy(() =>
  import('@/pages/parking/ParkingSearchPage').then((m) => ({
    default: m.ParkingSearchPage,
  })),
)
const ParkingDetailPage = lazy(() =>
  import('@/pages/parking/ParkingDetailPage').then((m) => ({
    default: m.ParkingDetailPage,
  })),
)
const OwnerListingsPage = lazy(() =>
  import('@/pages/owner/OwnerListingsPage').then((m) => ({
    default: m.OwnerListingsPage,
  })),
)
const OwnerListingWizardPage = lazy(() =>
  import('@/pages/owner/OwnerListingWizardPage').then((m) => ({
    default: m.OwnerListingWizardPage,
  })),
)
const AdminListingsPage = lazy(() =>
  import('@/pages/admin/AdminListingsPage').then((m) => ({
    default: m.AdminListingsPage,
  })),
)
const AdminListingDetailPage = lazy(() =>
  import('@/pages/admin/AdminListingDetailPage').then((m) => ({
    default: m.AdminListingDetailPage,
  })),
)
const CustomerBookingsPage = lazy(() =>
  import('@/pages/bookings/CustomerBookingsPage').then((m) => ({
    default: m.CustomerBookingsPage,
  })),
)
const CustomerBookingDetailPage = lazy(() =>
  import('@/pages/bookings/CustomerBookingDetailPage').then((m) => ({
    default: m.CustomerBookingDetailPage,
  })),
)
const OwnerBookingsPage = lazy(() =>
  import('@/pages/owner/OwnerBookingsPage').then((m) => ({
    default: m.OwnerBookingsPage,
  })),
)
const OwnerBookingDetailPage = lazy(() =>
  import('@/pages/owner/OwnerBookingDetailPage').then((m) => ({
    default: m.OwnerBookingDetailPage,
  })),
)
const AdminBookingsPage = lazy(() =>
  import('@/pages/admin/AdminBookingsPage').then((m) => ({
    default: m.AdminBookingsPage,
  })),
)
const AdminBookingDetailPage = lazy(() =>
  import('@/pages/admin/AdminBookingDetailPage').then((m) => ({
    default: m.AdminBookingDetailPage,
  })),
)
const CustomerPaymentsPage = lazy(() =>
  import('@/pages/payments/CustomerPaymentsPage').then((m) => ({
    default: m.CustomerPaymentsPage,
  })),
)
const OwnerEarningsPage = lazy(() =>
  import('@/pages/owner/OwnerEarningsPage').then((m) => ({
    default: m.OwnerEarningsPage,
  })),
)
const OwnerSettlementsPage = lazy(() =>
  import('@/pages/owner/OwnerSettlementsPage').then((m) => ({
    default: m.OwnerSettlementsPage,
  })),
)
const AdminPaymentsPage = lazy(() =>
  import('@/pages/admin/AdminPaymentsPage').then((m) => ({
    default: m.AdminPaymentsPage,
  })),
)
const AdminPaymentDetailPage = lazy(() =>
  import('@/pages/admin/AdminPaymentDetailPage').then((m) => ({
    default: m.AdminPaymentDetailPage,
  })),
)
const AdminRefundsPage = lazy(() =>
  import('@/pages/admin/AdminRefundsPage').then((m) => ({
    default: m.AdminRefundsPage,
  })),
)
const AdminSettlementsPage = lazy(() =>
  import('@/pages/admin/AdminSettlementsPage').then((m) => ({
    default: m.AdminSettlementsPage,
  })),
)
const AdminReconciliationPage = lazy(() =>
  import('@/pages/admin/AdminReconciliationPage').then((m) => ({
    default: m.AdminReconciliationPage,
  })),
)
const AdminOwnersPage = lazy(() =>
  import('@/pages/admin/AdminOwnersPage').then((m) => ({
    default: m.AdminOwnersPage,
  })),
)
const AdminOwnerVerificationQueuePage = lazy(() =>
  import('@/pages/admin/AdminOwnerVerificationQueuePage').then((m) => ({
    default: m.AdminOwnerVerificationQueuePage,
  })),
)
const AdminOwnerDetailPage = lazy(() =>
  import('@/pages/admin/AdminOwnerDetailPage').then((m) => ({
    default: m.AdminOwnerDetailPage,
  })),
)
const AdminCustomersPage = lazy(() =>
  import('@/pages/admin/AdminCustomersPage').then((m) => ({
    default: m.AdminCustomersPage,
  })),
)
const AdminCustomerDetailPage = lazy(() =>
  import('@/pages/admin/AdminCustomerDetailPage').then((m) => ({
    default: m.AdminCustomerDetailPage,
  })),
)
const AdminReviewsPage = lazy(() =>
  import('@/pages/admin/AdminReviewsPage').then((m) => ({
    default: m.AdminReviewsPage,
  })),
)
const AdminReportsPage = lazy(() =>
  import('@/pages/admin/AdminReportsPage').then((m) => ({
    default: m.AdminReportsPage,
  })),
)
const AdminSupportPage = lazy(() =>
  import('@/pages/admin/AdminSupportPage').then((m) => ({
    default: m.AdminSupportPage,
  })),
)
const AdminDisputesPage = lazy(() =>
  import('@/pages/admin/AdminDisputesPage').then((m) => ({
    default: m.AdminDisputesPage,
  })),
)
const AdminDisputeDetailPage = lazy(() =>
  import('@/pages/admin/AdminDisputeDetailPage').then((m) => ({
    default: m.AdminDisputeDetailPage,
  })),
)
const AdminAuditLogsPage = lazy(() =>
  import('@/pages/admin/AdminAuditLogsPage').then((m) => ({
    default: m.AdminAuditLogsPage,
  })),
)
const AdminRiskFlagsPage = lazy(() =>
  import('@/pages/admin/AdminRiskFlagsPage').then((m) => ({
    default: m.AdminRiskFlagsPage,
  })),
)
const ParkingAssistantPage = lazy(() =>
  import('@/pages/ai/ParkingAssistantPage').then((m) => ({
    default: m.ParkingAssistantPage,
  })),
)
const OwnerInsightsPage = lazy(() =>
  import('@/pages/owner/OwnerInsightsPage').then((m) => ({
    default: m.OwnerInsightsPage,
  })),
)
const AdminAIInsightsPage = lazy(() =>
  import('@/pages/admin/AdminAIInsightsPage').then((m) => ({
    default: m.AdminAIInsightsPage,
  })),
)
const OwnerReviewsPage = lazy(() =>
  import('@/pages/owner/OwnerReviewsPage').then((m) => ({
    default: m.OwnerReviewsPage,
  })),
)
const SupportPortalPage = lazy(() =>
  import('@/pages/support/SupportPortalPage').then((m) => ({
    default: m.SupportPortalPage,
  })),
)
const OffersPage = lazy(() =>
  import('@/pages/growth/OffersPage').then((m) => ({
    default: m.OffersPage,
  })),
)
const CityParkingPage = lazy(() =>
  import('@/pages/parking/CityParkingPage').then((m) => ({
    default: m.CityParkingPage,
  })),
)
const OwnerSubscriptionPage = lazy(() =>
  import('@/pages/owner/OwnerSubscriptionPage').then((m) => ({
    default: m.OwnerSubscriptionPage,
  })),
)
const OwnerPromotionsPage = lazy(() =>
  import('@/pages/owner/OwnerPromotionsPage').then((m) => ({
    default: m.OwnerPromotionsPage,
  })),
)
const AdminMonetizationPage = lazy(() =>
  import('@/pages/admin/AdminMonetizationPage').then((m) => ({
    default: m.AdminMonetizationPage,
  })),
)
const AdminCampaignsPage = lazy(() =>
  import('@/pages/admin/AdminCampaignsPage').then((m) => ({
    default: m.AdminCampaignsPage,
  })),
)
const AdminPromotionsPage = lazy(() =>
  import('@/pages/admin/AdminPromotionsPage').then((m) => ({
    default: m.AdminPromotionsPage,
  })),
)
const AdminGrowthAnalyticsPage = lazy(() =>
  import('@/pages/admin/AdminGrowthAnalyticsPage').then((m) => ({
    default: m.AdminGrowthAnalyticsPage,
  })),
)

export function AppRouter() {
  return (
    <BrowserRouter>
      <SessionBootstrap>
        <BookingRealtimeBridge />
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-surface-soft text-sm font-medium text-slate-500">
              Loading Parqorbit…
            </div>
          }
        >
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/search" element={<ParkingSearchPage />} />
            <Route path="/parking/:id" element={<ParkingDetailPage />} />
            <Route path="/parking-in/:citySlug" element={<CityParkingPage />} />
            <Route path="/offers" element={<OffersPage />} />
            <Route path="/parking-assistant" element={<ParkingAssistantPage />} />

            {/* Auth routes */}
            <Route path="/login" element={<UserLoginPage />} />
            <Route path="/user/login" element={<UserLoginPage />} />
            <Route path="/owner/login" element={<OwnerLoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />

            {/* Protected Customer routes */}
            <Route
              path="/account"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']} loginPath="/user/login">
                  <CustomerAccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bookings"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']} loginPath="/user/login">
                  <CustomerBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bookings/:id"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']} loginPath="/user/login">
                  <CustomerBookingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/payments"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']} loginPath="/user/login">
                  <CustomerPaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/support"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER', 'OWNER']} loginPath="/user/login">
                  <SupportPortalPage defaultTab="tickets" portalLabel="Parqorbit Support Center" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/support/disputes"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER', 'OWNER']} loginPath="/user/login">
                  <SupportPortalPage defaultTab="disputes" portalLabel="Booking Disputes & Resolution" />
                </ProtectedRoute>
              }
            />

            {/* Protected Owner routes */}
            <Route
              path="/owner/onboarding"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerOnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/listings"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerListingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/listings/new"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerListingWizardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/listings/:id/edit"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerListingWizardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/bookings"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/bookings/:id"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerBookingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/earnings"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerEarningsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/settlements"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerSettlementsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/reviews"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerReviewsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/support"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <SupportPortalPage defaultTab="tickets" portalLabel="Owner Support & Disputes" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/insights"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerInsightsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/subscription"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerSubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/subscription/plans"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerSubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/subscription/billing"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerSubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/subscription/history"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerSubscriptionPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/promotions"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerPromotionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/promotions/create"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerPromotionsPage />
                </ProtectedRoute>
              }
            />

            {/* Protected Admin routes (not publicly linked anywhere) */}
            <Route
              path="/admin/portal"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminPortalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/owners"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminOwnersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/owners/verification"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminOwnerVerificationQueuePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/owners/:ownerId"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminOwnerDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/owners/:ownerId/verification"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminOwnerDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/customers"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminCustomersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/customers/:customerId"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminCustomerDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/listings"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminListingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/listings/:id"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminListingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reviews"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminReviewsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/bookings"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminBookingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/bookings/:id"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminBookingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/support"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminSupportPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/disputes"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminDisputesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/disputes/:disputeId"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminDisputeDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/payments"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminPaymentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/payments/:id"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminPaymentDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/refunds"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminRefundsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settlements"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminSettlementsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reconciliation"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminReconciliationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminAuditLogsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/risk-flags"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminRiskFlagsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/ai-insights"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminAIInsightsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/monetization"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminMonetizationPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/campaigns"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminCampaignsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/promotions"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminPromotionsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/growth"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminGrowthAnalyticsPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </SessionBootstrap>
    </BrowserRouter>
  )
}
