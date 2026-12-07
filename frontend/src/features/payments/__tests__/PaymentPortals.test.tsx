import { configureStore } from '@reduxjs/toolkit'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Provider } from 'react-redux'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer from '@/features/auth/authSlice'
import { RazorpayPayButton } from '@/features/payments/components/RazorpayPayButton'
import type { RazorpayCheckoutOptions } from '@/features/payments/razorpayLoader'
import { AdminPaymentsPage } from '@/pages/admin/AdminPaymentsPage'
import { OwnerEarningsPage } from '@/pages/owner/OwnerEarningsPage'
import { CustomerPaymentsPage } from '@/pages/payments/CustomerPaymentsPage'

function createStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(authApi.middleware),
  })
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Phase 5 Frontend — Razorpay Checkout, Customer Payments, Owner Earnings & Admin Payments UI', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete window.Razorpay
  })

  it('completes Razorpay Checkout verification flow and handles failure with retry state cleanly', async () => {
    const user = userEvent.setup()
    let failFirst = true

    // Stub window.Razorpay Standard Checkout SDK
    class MockRazorpay {
      private options: RazorpayCheckoutOptions
      private failCb?: (payload: { error?: { description?: string } }) => void

      constructor(options: RazorpayCheckoutOptions) {
        this.options = options
      }

      on(_event: 'payment.failed', cb: (payload: { error?: { description?: string } }) => void) {
        this.failCb = cb
      }

      open() {
        if (failFirst) {
          failFirst = false
          this.failCb?.({ error: { description: 'UPI app declined authorization' } })
          return
        }
        this.options.handler({
          razorpay_order_id: this.options.order_id,
          razorpay_payment_id: 'pay_UiVerified001',
          razorpay_signature: 'valid_test_signature_0123456789abcdef',
        })
      }
    }
    window.Razorpay = MockRazorpay

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/payments/config')) {
        return jsonResponse({
          paymentsEnabled: true,
          provider: 'RAZORPAY',
          mode: 'test',
          keyId: 'rzp_test_ui001',
          currency: 'INR',
          routeEnabled: false,
        })
      }
      if (url.includes('/bookings/bk-1/payment/razorpay/order')) {
        return jsonResponse({
          reused: false,
          paymentRecordId: 'pr-1',
          receiptReference: 'RCPT-UI-001',
          bookingId: 'bk-1',
          bookingReference: 'PQ-20261207-UI001',
          checkout: {
            keyId: 'rzp_test_ui001',
            orderId: 'order_UiTest001',
            amountPaise: 16000,
            amountFormatted: '₹160.00',
            currency: 'INR',
            name: 'Parqorbit',
            description: 'Parking Reservation PQ-20261207-UI001',
            prefill: { email: 'driver@parqorbit.local' },
          },
        })
      }
      if (url.includes('/payments/razorpay/verify')) {
        return jsonResponse({
          verified: true,
          captured: true,
          replayed: false,
          payment: {
            id: 'pr-1',
            attemptStatus: 'CAPTURED',
          },
        })
      }
      return jsonResponse({})
    })

    const store = createStore()
    render(
      <Provider store={store}>
        <MemoryRouter>
          <RazorpayPayButton
            mode="booking"
            targetId="bk-1"
            bookingId="bk-1"
            amountFormatted="₹160.00"
          />
        </MemoryRouter>
      </Provider>,
    )

    const payBtn = await screen.findByTestId('razorpay-pay-button')
    await user.click(payBtn)

    // First attempt triggers payment.failed -> shows error alert & Retry Payment button
    expect(await screen.findByText(/UPI app declined authorization/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Retry Payment/i })).toBeInTheDocument()

    // Second attempt completes Checkout -> calls backend verify -> shows verified captured confirmation!
    await user.click(screen.getByRole('button', { name: /Retry Payment/i }))
    expect(await screen.findByText(/Payment verified and captured!/i)).toBeInTheDocument()
  })

  it('renders CustomerPaymentsPage receipt viewer, OwnerEarningsPage ledger, and AdminPaymentsPage dashboard', async () => {
    const user = userEvent.setup()

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/payments/config')) {
        return jsonResponse({
          paymentsEnabled: false,
          provider: 'RAZORPAY',
          mode: 'test',
          keyId: null,
          currency: 'INR',
          routeEnabled: false,
        })
      }
      if (url.includes('/admin/payments')) {
        return jsonResponse({
          summary: {
            paymentsEnabled: false,
            mode: 'test',
            routeEnabled: false,
            capturedCount: 2,
            capturedTotalPaise: 32000,
            capturedTotalFormatted: '₹320.00',
            pendingCount: 1,
            failedCount: 0,
            pendingRefundCount: 1,
            processedRefundCount: 0,
            processedRefundTotalPaise: 0,
            processedRefundTotalFormatted: '₹0.00',
            outstandingObligationsCount: 1,
            outstandingObligationsPaise: 8000,
            outstandingObligationsFormatted: '₹80.00',
            pendingOwnerEarningsPaise: 32000,
            pendingOwnerEarningsFormatted: '₹320.00',
          },
          payments: [
            {
              id: 'pr-admin-1',
              bookingId: 'bk-1',
              bookingReference: 'PQ-20261207-ADM01',
              bookingStatus: 'CONFIRMED',
              listingId: 'ls-1',
              listingTitle: 'Indiranagar Deck',
              listingCity: 'Bengaluru',
              paymentObligationId: null,
              provider: 'RAZORPAY',
              purpose: 'UPFRONT_BOOKING',
              attemptStatus: 'CAPTURED',
              status: 'PAID',
              receiptReference: 'RCPT-ADM-01',
              razorpayOrderId: 'order_Adm01',
              razorpayPaymentId: 'pay_Adm01',
              razorpaySignatureVerified: true,
              providerStatus: 'captured',
              paymentMethod: 'upi',
              paymentMethodDetail: 'UPI',
              amountPaise: 16000,
              amountFormatted: '₹160.00',
              currency: 'INR',
              gatewayFeePaise: 320,
              gatewayTaxPaise: 58,
              refundedAmountPaise: 0,
              refundedAmountFormatted: '₹0.00',
              refundableRemainingPaise: 16000,
              failureReason: null,
              authorizedAt: null,
              capturedAt: '2026-12-07T10:00:00.000Z',
              failedAt: null,
              lastReconciledAt: null,
              createdAt: '2026-12-07T10:00:00.000Z',
              updatedAt: '2026-12-07T10:00:00.000Z',
              customer: { id: 'u1', email: 'driver@parqorbit.local', displayName: 'Driver' },
              refunds: [],
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        })
      }
      if (url.includes('/owners/earnings')) {
        return jsonResponse({
          routeEnabled: false,
          routeStatusMessage: 'Automatic payouts via Razorpay Route are not activated.',
          commissionConfigured: false,
          commissionSummary: 'Not configured (0% applied)',
          linkedAccount: null,
          summary: {
            currency: 'INR',
            grossCapturedPaise: 16000,
            grossCapturedFormatted: '₹160.00',
            totalCommissionPaise: 0,
            totalCommissionFormatted: '₹0.00',
            totalGatewayFeesPaise: 378,
            totalGatewayFeesFormatted: '₹3.78',
            totalRefundDeductionsPaise: 0,
            totalRefundDeductionsFormatted: '₹0.00',
            netEarningsPaise: 15622,
            netEarningsFormatted: '₹156.22',
            pendingEarningsPaise: 15622,
            pendingEarningsFormatted: '₹156.22',
            transferredAmountPaise: 0,
            transferredAmountFormatted: '₹0.00',
            settledAmountPaise: 0,
            settledAmountFormatted: '₹0.00',
          },
          entries: [
            {
              id: 'el-1',
              bookingId: 'bk-1',
              bookingReference: 'PQ-20261207-OWN01',
              bookingStatus: 'COMPLETED',
              listingTitle: 'Indiranagar Deck',
              paymentRecordId: 'pr-1',
              razorpayPaymentId: 'pay_Own01',
              grossAmountPaise: 16000,
              grossFormatted: '₹160.00',
              commissionAmountPaise: 0,
              commissionFormatted: '₹0.00',
              commissionLabel: 'Not configured (0% applied)',
              gatewayFeePaise: 320,
              gatewayTaxPaise: 58,
              refundDeductionPaise: 0,
              netEarningsPaise: 15622,
              netEarningsFormatted: '₹156.22',
              transferStatus: 'NOT_INITIATED',
              settlementStatus: 'NOT_CONFIGURED',
              eligibleForTransferAt: null,
              latestSettlement: null,
              notes: null,
              createdAt: '2026-12-07T10:00:00.000Z',
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        })
      }
      if (url.includes('/payment-obligations')) {
        return jsonResponse({ obligations: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } })
      }
      if (url.includes('/refunds')) {
        return jsonResponse({ refunds: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } })
      }
      if (url.includes('/payments')) {
        return jsonResponse({
          payments: [
            {
              id: 'pr-cust-1',
              bookingId: 'bk-1',
              bookingReference: 'PQ-20261207-CST01',
              bookingStatus: 'CONFIRMED',
              listingId: 'ls-1',
              listingTitle: 'Indiranagar Deck',
              listingCity: 'Bengaluru',
              paymentObligationId: null,
              provider: 'RAZORPAY',
              purpose: 'UPFRONT_BOOKING',
              attemptStatus: 'CAPTURED',
              status: 'PAID',
              receiptReference: 'RCPT-CST-01',
              razorpayOrderId: 'order_Cst01',
              razorpayPaymentId: 'pay_Cst01',
              razorpaySignatureVerified: true,
              providerStatus: 'captured',
              paymentMethod: 'upi',
              paymentMethodDetail: 'UPI',
              amountPaise: 16000,
              amountFormatted: '₹160.00',
              currency: 'INR',
              gatewayFeePaise: null,
              gatewayTaxPaise: null,
              refundedAmountPaise: 0,
              refundedAmountFormatted: '₹0.00',
              refundableRemainingPaise: 16000,
              failureReason: null,
              authorizedAt: null,
              capturedAt: '2026-12-07T10:00:00.000Z',
              failedAt: null,
              lastReconciledAt: null,
              createdAt: '2026-12-07T10:00:00.000Z',
              updatedAt: '2026-12-07T10:00:00.000Z',
              refunds: [],
            },
          ],
          pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
        })
      }
      return jsonResponse({})
    })

    // 1. Customer Payments & Receipt viewer
    const store1 = createStore()
    const { unmount } = render(
      <Provider store={store1}>
        <MemoryRouter initialEntries={['/payments']}>
          <Routes>
            <Route path="/payments" element={<CustomerPaymentsPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )

    expect(await screen.findByText('PQ-20261207-CST01')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Receipt/i }))
    expect(await screen.findByTestId('payment-receipt-card')).toBeInTheDocument()
    expect(screen.getByText('RCPT-CST-01')).toBeInTheDocument()
    unmount()

    // 2. Owner Earnings Dashboard
    const store2 = createStore()
    const ownView = render(
      <Provider store={store2}>
        <MemoryRouter initialEntries={['/owner/earnings']}>
          <Routes>
            <Route path="/owner/earnings" element={<OwnerEarningsPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )
    expect(await screen.findByTestId('owner-earnings-summary')).toBeInTheDocument()
    expect(screen.getByText('PQ-20261207-OWN01')).toBeInTheDocument()
    expect(screen.getByText(/Razorpay Route Not Activated/i)).toBeInTheDocument()
    ownView.unmount()

    // 3. Admin Payments Dashboard
    const store3 = createStore()
    render(
      <Provider store={store3}>
        <MemoryRouter initialEntries={['/admin/payments']}>
          <Routes>
            <Route path="/admin/payments" element={<AdminPaymentsPage />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    )
    await waitFor(() => {
      expect(screen.getByTestId('admin-payments-summary')).toBeInTheDocument()
    })
    expect(screen.getByText('PQ-20261207-ADM01')).toBeInTheDocument()
  })
})
