import { configureStore } from '@reduxjs/toolkit'
import { render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import authReducer, { type AuthState } from '../authSlice'
import type { AuthUser } from '../authTypes'
import { ProtectedRoute } from '../ProtectedRoute'

const sampleCustomer: AuthUser = {
  id: 'user-1',
  email: 'driver@example.com',
  emailVerified: true,
  accountStatus: 'ACTIVE',
  roles: ['CUSTOMER'],
  customerProfile: null,
  ownerProfile: null,
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
}

function renderWithAuthState(authState: AuthState, allowedRoles: AuthUser['roles']) {
  const testStore = configureStore({
    reducer: { auth: authReducer },
    preloadedState: { auth: authState },
  })

  return render(
    <Provider store={testStore}>
      <MemoryRouter initialEntries={['/protected']}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route
            path="/protected"
            element={
              <ProtectedRoute allowedRoles={allowedRoles} loginPath="/login">
                <div>Protected Content</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

describe('ProtectedRoute', () => {
  it('shows session restoration indicator while bootstrapping', () => {
    renderWithAuthState(
      { accessToken: null, user: null, activeRole: null, isBootstrapping: true },
      ['CUSTOMER'],
    )
    expect(screen.getByText(/Restoring session/i)).toBeInTheDocument()
  })

  it('redirects unauthenticated users to loginPath', () => {
    renderWithAuthState(
      { accessToken: null, user: null, activeRole: null, isBootstrapping: false },
      ['CUSTOMER'],
    )
    expect(screen.getByText('Login Screen')).toBeInTheDocument()
  })

  it('blocks authenticated users who lack the required role', () => {
    renderWithAuthState(
      {
        accessToken: 'valid-jwt',
        user: sampleCustomer,
        activeRole: 'CUSTOMER',
        isBootstrapping: false,
      },
      ['ADMIN'],
    )
    expect(screen.getByText('Login Screen')).toBeInTheDocument()
  })

  it('renders protected children when user holds an allowed role', () => {
    renderWithAuthState(
      {
        accessToken: 'valid-jwt',
        user: sampleCustomer,
        activeRole: 'CUSTOMER',
        isBootstrapping: false,
      },
      ['CUSTOMER'],
    )
    expect(screen.getByText('Protected Content')).toBeInTheDocument()
  })
})
