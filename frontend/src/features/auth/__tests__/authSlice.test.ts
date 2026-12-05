import { describe, expect, it } from 'vitest'
import authReducer, {
  clearAuth,
  finishBootstrap,
  setActiveRole,
  setCredentials,
} from '../authSlice'
import type { AuthUser } from '../authTypes'

const mockDualRoleUser: AuthUser = {
  id: 'u-1',
  email: 'alex@example.com',
  emailVerified: true,
  accountStatus: 'ACTIVE',
  roles: ['CUSTOMER', 'OWNER'],
  customerProfile: {
    id: 'cp-1',
    displayName: 'Alex',
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
  },
  ownerProfile: {
    id: 'op-1',
    displayName: 'Alex',
    businessName: 'Mercer Deck',
    ownerVerificationStatus: 'INCOMPLETE',
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
  },
  createdAt: '2026-12-05T00:00:00.000Z',
  updatedAt: '2026-12-05T00:00:00.000Z',
}

describe('authSlice (in-memory state & multi-role switching)', () => {
  it('stores credentials in memory only without touching localStorage', () => {
    window.localStorage.clear()
    const next = authReducer(
      undefined,
      setCredentials({
        accessToken: 'jwt-token-in-memory',
        user: mockDualRoleUser,
        activeRole: 'CUSTOMER',
      }),
    )

    expect(next.accessToken).toBe('jwt-token-in-memory')
    expect(next.user?.email).toBe('alex@example.com')
    expect(next.activeRole).toBe('CUSTOMER')
    expect(next.isBootstrapping).toBe(false)
    expect(window.localStorage.length).toBe(0)
  })

  it('allows switching only to roles granted on the authenticated user', () => {
    const authed = authReducer(
      undefined,
      setCredentials({
        accessToken: 'jwt-1',
        user: mockDualRoleUser,
        activeRole: 'CUSTOMER',
      }),
    )

    const switchedOwner = authReducer(authed, setActiveRole('OWNER'))
    expect(switchedOwner.activeRole).toBe('OWNER')

    // Attempting to switch to ungranted ADMIN role is ignored
    const attemptedAdmin = authReducer(switchedOwner, setActiveRole('ADMIN'))
    expect(attemptedAdmin.activeRole).toBe('OWNER')
  })

  it('clears credentials cleanly on logout and marks bootstrap finished', () => {
    const authed = authReducer(
      undefined,
      setCredentials({
        accessToken: 'jwt-1',
        user: mockDualRoleUser,
      }),
    )
    const cleared = authReducer(authed, clearAuth())
    expect(cleared.accessToken).toBeNull()
    expect(cleared.user).toBeNull()
    expect(cleared.activeRole).toBeNull()
    expect(cleared.isBootstrapping).toBe(false)

    const bootstrapped = authReducer(undefined, finishBootstrap())
    expect(bootstrapped.isBootstrapping).toBe(false)
  })
})
