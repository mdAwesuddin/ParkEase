import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { SessionBootstrap } from '@/features/auth/SessionBootstrap'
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

export function AppRouter() {
  return (
    <BrowserRouter>
      <SessionBootstrap>
        <Suspense
          fallback={
            <div className="min-h-screen flex items-center justify-center bg-surface-soft text-sm font-medium text-slate-500">
              Loading ParkEase…
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/user/login" element={<UserLoginPage />} />
            <Route path="/owner/login" element={<OwnerLoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />

            <Route
              path="/account"
              element={
                <ProtectedRoute allowedRoles={['CUSTOMER']} loginPath="/user/login">
                  <CustomerAccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/owner/onboarding"
              element={
                <ProtectedRoute allowedRoles={['OWNER']} loginPath="/owner/login">
                  <OwnerOnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/portal"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']} loginPath="/admin/login">
                  <AdminPortalPage />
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
