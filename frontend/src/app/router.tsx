import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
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

export function AppRouter() {
  return (
    <BrowserRouter>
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
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
