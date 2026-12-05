import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useAppSelector } from '@/app/hooks'
import type { Role } from './authTypes'

interface ProtectedRouteProps {
  allowedRoles: Role[]
  loginPath: string
  children: ReactNode
}

export function ProtectedRoute({
  allowedRoles,
  loginPath,
  children,
}: ProtectedRouteProps) {
  const { user, accessToken, isBootstrapping } = useAppSelector((state) => state.auth)

  if (isBootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-soft text-sm font-medium text-slate-500">
        Restoring session…
      </div>
    )
  }

  if (!accessToken || !user) {
    return <Navigate to={loginPath} replace />
  }

  const hasPermission = user.roles.some((role) => allowedRoles.includes(role))
  if (!hasPermission) {
    return <Navigate to={loginPath} replace />
  }

  return <>{children}</>
}
