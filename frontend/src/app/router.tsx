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

            {/* Auth routes */}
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

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </SessionBootstrap>
    </BrowserRouter>
  )
}
