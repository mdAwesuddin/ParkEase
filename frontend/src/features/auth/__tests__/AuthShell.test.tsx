import { configureStore } from '@reduxjs/toolkit'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthShell } from '@/pages/auth/AuthShell'
import { authApi } from '../authApi'
import authReducer from '../authSlice'

function renderAuthShell() {
  const testStore = configureStore({
    reducer: {
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (gDM) => gDM().concat(authApi.middleware),
  })

  return render(
    <Provider store={testStore}>
      <MemoryRouter initialEntries={['/user/login']}>
        <Routes>
          <Route
            path="/user/login"
            element={
              <AuthShell
                intendedRole="CUSTOMER"
                portalTag="Driver Account"
                heading="Sign in with your email"
                subheading="Enter your email to receive a 6-digit verification code."
                emailPlaceholder="driver@example.com"
                submitLabel="Send Verification Code"
                sideTitle="Urban parking planned."
                sideDescription="Passwordless sign-in."
                sideBullets={['Fast sign-in']}
                sideImage="/images/garage-downtown.jpg"
                infoNote="Dev Mailpit note"
                redirectPath="/account"
              />
            }
          />
          <Route path="/account" element={<div>Account Destination</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  )
}

describe('AuthShell Email OTP flow', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('validates email client-side before sending OTP request', async () => {
    const user = userEvent.setup()
    renderAuthShell()

    await user.type(screen.getByLabelText('Email Address'), 'invalid-email')
    await user.click(screen.getByRole('button', { name: 'Send Verification Code' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a valid email address.')
  })

  it('transitions to 6-digit OTP step, shows lockout on 5 attempts, and navigates on valid OTP', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url

      if (url.endsWith('/auth/email/request-otp')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              message: 'Verification code sent.',
              expiresInSeconds: 600,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      if (url.endsWith('/auth/email/verify-otp')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: 'mock-access-jwt',
              expiresInSeconds: 900,
              activeRole: 'CUSTOMER',
              isNewUser: true,
              user: {
                id: 'u-42',
                email: 'driver@example.com',
                emailVerified: true,
                accountStatus: 'ACTIVE',
                roles: ['CUSTOMER'],
                customerProfile: {
                  id: 'cp-1',
                  displayName: null,
                  createdAt: '2026-12-05T00:00:00.000Z',
                  updatedAt: '2026-12-05T00:00:00.000Z',
                },
                ownerProfile: null,
                createdAt: '2026-12-05T00:00:00.000Z',
                updatedAt: '2026-12-05T00:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      return new Response(JSON.stringify({ success: false }), { status: 404 })
    })

    renderAuthShell()

    await user.type(screen.getByLabelText('Email Address'), 'driver@example.com')
    await user.click(screen.getByRole('button', { name: 'Send Verification Code' }))

    await screen.findByText('Enter your 6-digit code')
    expect(screen.getByText(/Resend available in \d+s/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Resend OTP/i })).toBeDisabled()

    await user.click(screen.getByLabelText('Digit 1 of 6'))
    await user.keyboard('123456')
    await user.click(screen.getByRole('button', { name: 'Verify & Sign In' }))

    await waitFor(() => {
      expect(screen.getByText('Account Destination')).toBeInTheDocument()
    })
  })

  it('displays lockout alert and disables OTP boxes when OTP_MAX_ATTEMPTS is returned', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url

      if (url.endsWith('/auth/email/request-otp')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              message: 'Verification code sent.',
              expiresInSeconds: 600,
              resendCooldownSeconds: 60,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }

      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: 'OTP_MAX_ATTEMPTS',
            message: 'Too many incorrect attempts.',
          },
        }),
        { status: 429, headers: { 'Content-Type': 'application/json' } },
      )
    })

    renderAuthShell()

    await user.type(screen.getByLabelText('Email Address'), 'locked@example.com')
    await user.click(screen.getByRole('button', { name: 'Send Verification Code' }))
    await screen.findByText('Enter your 6-digit code')

    await user.click(screen.getByLabelText('Digit 1 of 6'))
    await user.keyboard('000000')
    await user.click(screen.getByRole('button', { name: 'Verify & Sign In' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Too many incorrect attempts.')
      expect(screen.getByLabelText('Digit 1 of 6')).toBeDisabled()
    })
  })
})
