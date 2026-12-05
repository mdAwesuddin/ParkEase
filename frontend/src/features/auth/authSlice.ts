import { createSlice, type PayloadAction } from '@reduxjs/toolkit'
import type { AuthUser, Role } from './authTypes'

/**
 * Auth state is stored strictly in memory (never in localStorage or sessionStorage).
 * Session persistence across reloads relies exclusively on the HttpOnly refresh cookie.
 */
export interface AuthState {
  accessToken: string | null
  user: AuthUser | null
  activeRole: Role | null
  isBootstrapping: boolean
}

const initialState: AuthState = {
  accessToken: null,
  user: null,
  activeRole: null,
  isBootstrapping: true,
}

function pickDefaultRole(roles: Role[], preferred?: Role | null): Role | null {
  if (preferred && roles.includes(preferred)) {
    return preferred
  }
  if (roles.includes('OWNER')) return 'OWNER'
  if (roles.includes('CUSTOMER')) return 'CUSTOMER'
  if (roles.includes('ADMIN')) return 'ADMIN'
  return roles[0] ?? null
}

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials(
      state,
      action: PayloadAction<{
        accessToken: string
        user: AuthUser
        activeRole?: Role
      }>,
    ) {
      state.accessToken = action.payload.accessToken
      state.user = action.payload.user
      state.activeRole = pickDefaultRole(
        action.payload.user.roles,
        action.payload.activeRole ?? state.activeRole,
      )
      state.isBootstrapping = false
    },
    setAuthUser(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload
      state.activeRole = pickDefaultRole(action.payload.roles, state.activeRole)
    },
    setActiveRole(state, action: PayloadAction<Role>) {
      if (state.user?.roles.includes(action.payload)) {
        state.activeRole = action.payload
      }
    },
    clearAuth(state) {
      state.accessToken = null
      state.user = null
      state.activeRole = null
      state.isBootstrapping = false
    },
    finishBootstrap(state) {
      state.isBootstrapping = false
    },
  },
})

export const {
  setCredentials,
  setAuthUser,
  setActiveRole,
  clearAuth,
  finishBootstrap,
} = authSlice.actions

export default authSlice.reducer
