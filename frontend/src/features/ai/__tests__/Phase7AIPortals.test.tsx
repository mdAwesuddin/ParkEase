import { configureStore } from '@reduxjs/toolkit'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Provider } from 'react-redux'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/features/auth/authApi'
import authReducer, { setCredentials } from '@/features/auth/authSlice'
import { AdminAIInsightsDashboard } from '@/features/ai/components/AdminAIInsightsDashboard'
import { ListingAIWriter } from '@/features/ai/components/ListingAIWriter'
import { OwnerInsightsDashboard } from '@/features/ai/components/OwnerInsightsDashboard'
import { ParkingAssistant } from '@/features/ai/components/ParkingAssistant'
import { ParkingRecommendationCard } from '@/features/ai/components/ParkingRecommendationCard'
import { SmartParkingSearch } from '@/features/ai/components/SmartParkingSearch'

function createTestStore(role?: 'CUSTOMER' | 'OWNER' | 'ADMIN') {
  const store = configureStore({
    reducer: {
      auth: authReducer,
      [authApi.reducerPath]: authApi.reducer,
    },
    middleware: (getDefault) => getDefault().concat(authApi.middleware),
  })
  if (role) {
    store.dispatch(
      setCredentials({
        accessToken: 'test-token',
        user: {
          id: '11111111-1111-4111-8111-111111111111',
          email: `${role.toLowerCase()}@parqorbit.local`,
          roles: [role],
          emailVerified: true,
          accountStatus: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          customerProfile:
            role === 'CUSTOMER'
              ? {
                  id: 'cp-1',
                  displayName: 'Test Driver',
                  createdAt: '2026-01-01T00:00:00.000Z',
                  updatedAt: '2026-01-01T00:00:00.000Z',
                }
              : null,
          ownerProfile:
            role === 'OWNER'
              ? {
                  id: 'op-1',
                  displayName: 'Test Owner',
                  businessName: 'Test Plaza',
                  ownerVerificationStatus: 'APPROVED',
                  createdAt: '2026-01-01T00:00:00.000Z',
                  updatedAt: '2026-01-01T00:00:00.000Z',
                }
              : null,
        },
      }),
    )
  }
  return store
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Phase 7 Frontend AI & Smart Parking Components', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('runs Natural-Language SmartParkingSearch and renders interpreted chips and fallback badge', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/ai/status')) {
        return jsonResponse({
          aiEnabled: false,
          providerConfigured: false,
          providerName: 'disabled',
          personalizationEnabled: true,
          enabledFeatures: {},
          maxInputChars: 2000,
        })
      }
      if (url.includes('/ai/search')) {
        return jsonResponse({
          interpreted: {
            originalQuery: 'Covered car parking with CCTV near Gachibowli',
            location: { query: 'Gachibowli', useCurrentLocation: false, latitude: null, longitude: null },
            vehicleType: 'SEDAN',
            category: 'COVERED_GARAGE',
            amenities: ['COVERED_PARKING', 'CCTV'],
            securityPreferences: ['CCTV'],
            startTime: null,
            endTime: null,
            durationMinutes: 180,
            maxBudgetPaise: 20000,
            maxHourlyRatePaise: 7000,
            availabilityRequired: false,
            sortBy: 'nearest',
            confidence: 'HIGH',
            interpretationSummary: 'Searching for SEDAN with COVERED_PARKING, CCTV near Gachibowli',
            aiEnhanced: false,
            fallbackUsed: true,
            providerUsed: 'deterministic-fallback',
            ambiguities: [],
          },
          appliedFilters: {},
          listings: [],
          searchCenter: null,
          resolvedDestination: null,
          radiusMeters: 15000,
          pagination: { page: 1, limit: 20, total: 0, totalPages: 1, returned: 0 },
          authoritativeNotice: 'Verified by PostGIS',
        })
      }
      return jsonResponse({})
    })

    const onSmartResults = vi.fn()
    const store = createTestStore('CUSTOMER')

    render(
      <Provider store={store}>
        <MemoryRouter>
          <SmartParkingSearch
            coords={null}
            onSmartResults={onSmartResults}
            onClearSmartResults={vi.fn()}
          />
        </MemoryRouter>
      </Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Deterministic Fallback Mode/i)).toBeInTheDocument()
    })

    fireEvent.change(screen.getByTestId('nl-search-input'), {
      target: { value: 'Covered car parking with CCTV near Gachibowli' },
    })
    fireEvent.click(screen.getByTestId('nl-search-submit'))

    await waitFor(() => {
      expect(screen.getByTestId('nl-search-interpreted-panel')).toBeInTheDocument()
    })
    expect(screen.getByText(/Location: Gachibowli/i)).toBeInTheDocument()
    expect(onSmartResults).toHaveBeenCalledTimes(1)
  })

  it('renders transparent ParkingRecommendationCard explanations and records helpful feedback', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ feedback: { id: 'fb-1', listingId: 'l-1', feedbackKind: 'HELPFUL' } }, 201),
    )

    const store = createTestStore('CUSTOMER')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ParkingRecommendationCard
            item={{
              listing: {
                id: '22222222-2222-4222-8222-222222222222',
                title: 'Gachibowli Covered Hub',
                slug: 'gachibowli-covered-hub',
                description: 'Covered hub',
                category: 'COVERED_GARAGE',
                addressLine1: '100 Main Rd',
                addressLine2: null,
                landmark: null,
                city: 'Hyderabad',
                state: 'Telangana',
                country: 'India',
                postalCode: '500032',
                latitude: 17.44,
                longitude: 78.35,
                entranceLatitude: 17.44,
                entranceLongitude: 78.35,
                entranceInstructions: null,
                rules: null,
                currency: 'INR',
                paymentPolicy: 'BOTH',
                acceptingBookings: true,
                bufferMinutes: 15,
                gracePeriodMinutes: 15,
                overtimeMultiplier: 1.5,
                freeCancellationMinutes: 60,
                publishedAt: null,
                distanceMeters: 420,
                capacityNotice: 'OWNER_CONFIGURED_CAPACITY',
                totalCapacity: 25,
                startingHourlyRate: 50,
                primaryImageUrl: null,
                operator: { businessName: 'Gachibowli Ops', verifiedOwner: true },
                capacities: [],
                images: [],
                amenities: [],
                operatingHours: [],
                pricing: [],
              },
              rankPosition: 1,
              score: 91,
              scoreBreakdown: {
                totalScore: 91,
                distanceScore: 21,
                priceScore: 17,
                availabilityScore: 20,
                amenityScore: 12,
                vehicleCompatibilityScore: 8,
                operatingHoursScore: 8,
                qualityScore: 5,
                preferenceBonus: 0,
              },
              explanations: ['Closest suitable parking (420 m)', 'Covered parking with CCTV'],
              availabilityChecked: true,
              available: true,
              estimatedTotalPaise: 15000,
              estimatedTotalFormatted: '₹150.00',
              personalizationApplied: false,
            }}
          />
        </MemoryRouter>
      </Provider>,
    )

    expect(screen.getByText('Match Score 91/100')).toBeInTheDocument()
    expect(screen.getByText('Closest suitable parking (420 m)')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Mark recommendation helpful'))
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled()
    })
  })

  it('sends a message in ParkingAssistant and displays verified policy grounding sources', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/ai/status')) {
        return jsonResponse({
          aiEnabled: false,
          providerConfigured: false,
          providerName: 'disabled',
          personalizationEnabled: true,
          enabledFeatures: {},
          maxInputChars: 2000,
        })
      }
      if (url.includes('/ai/assistant/conversations')) {
        return jsonResponse({ conversations: [] })
      }
      if (url.includes('/ai/assistant/message')) {
        return jsonResponse({
          conversationId: '33333333-3333-4333-8333-333333333333',
          messageId: '44444444-4444-4444-8444-444444444444',
          reply: 'You can cancel eligible CONFIRMED bookings from My Bookings before check-in.',
          groundingRefs: [
            { type: 'POLICY', id: 'POLICY-CANCELLATION-REFUND', label: 'Cancellation Policy' },
          ],
          suggestedFollowUps: [],
          recommendedListings: [],
          escalationRecommended: true,
          escalationReason: 'Human support available',
          aiEnhanced: false,
          fallbackUsed: true,
          providerUsed: 'deterministic-fallback',
          disclaimer: 'Advisory only.',
        })
      }
      return jsonResponse({})
    })

    const store = createTestStore('CUSTOMER')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ParkingAssistant contextType="PARKING_ASSISTANT" />
        </MemoryRouter>
      </Provider>,
    )

    fireEvent.change(screen.getByTestId('assistant-message-input'), {
      target: { value: 'Can I cancel my booking?' },
    })
    fireEvent.click(screen.getByTestId('assistant-send-button'))

    await waitFor(() => {
      expect(
        screen.getByText(/You can cancel eligible CONFIRMED bookings/i),
      ).toBeInTheDocument()
    })
    expect(screen.getByText(/POLICY: Cancellation Policy/i)).toBeInTheDocument()
  })

  it('generates and applies editable owner listing copy in ListingAIWriter', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({
        draft: {
          titleSuggestions: ['Covered Garage in Hyderabad'],
          description: 'Clean covered garage in Hyderabad with 20 configured bays.',
          highlights: ['Covered Garage in Hyderabad'],
          shortSummary: 'Covered garage with 20 bays.',
          aiEnhanced: false,
          fallbackUsed: true,
          providerUsed: 'deterministic-fallback',
          groundingVerified: true,
          disclaimer: 'Review and edit before saving.',
        },
      }),
    )

    const onApplyDesc = vi.fn()
    const store = createTestStore('OWNER')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <ListingAIWriter
            title=""
            category="COVERED_GARAGE"
            city="Hyderabad"
            addressLine1="10 Road"
            landmark=""
            capacities={[{ vehicleType: 'SEDAN', totalCapacity: 20 }]}
            amenityCodes={['COVERED_PARKING']}
            operatingHoursSummary="Open 24/7"
            currency="INR"
            paymentPolicy="BOTH"
            rules=""
            entranceInstructions=""
            existingDescription=""
            onApplyTitle={vi.fn()}
            onApplyDescription={onApplyDesc}
          />
        </MemoryRouter>
      </Provider>,
    )

    fireEvent.click(screen.getByTestId('ai-writer-generate-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('listing-ai-writer-result')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByTestId('ai-writer-apply-desc-btn'))
    expect(onApplyDesc).toHaveBeenCalledWith(
      'Clean covered garage in Hyderabad with 20 configured bays.',
    )
  })

  it('renders OwnerInsightsDashboard with cold-start forecast notice and advisory pricing card', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/owners/insights/demand')) {
        return jsonResponse({
          forecast: {
            insufficientData: true,
            reason: 'At least 14 days of span required.',
            periodStart: '2026-12-15T00:00:00.000Z',
            periodEnd: '2026-12-22T00:00:00.000Z',
            horizonDays: 7,
            generatedAt: '2026-12-14T12:00:00.000Z',
            confidenceLevel: 'INSUFFICIENT',
            backtestMae: null,
            historicalStats: { observedSpanDays: 2, totalBookings: 2, nonCancelledBookings: 2 },
            dailyForecast: [],
            vehicleTypeDemand: [],
            disclaimer: 'Advisory only.',
          },
        })
      }
      if (url.includes('/owners/insights/pricing-recommendations')) {
        return jsonResponse({
          recommendations: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              listingId: '66666666-6666-4666-8666-666666666666',
              listingTitle: 'Hitech Plaza',
              city: 'Hyderabad',
              listingStatus: 'APPROVED',
              vehicleType: null,
              currency: 'INR',
              currentHourlyRatePaise: 8000,
              currentHourlyRateFormatted: '₹80.00',
              suggestedMinHourlyPaise: 7500,
              suggestedMaxHourlyPaise: 9500,
              suggestedTargetHourlyPaise: 8500,
              suggestedRangeFormatted: '₹75.00 – ₹95.00/hr',
              comparableCount: 2,
              comparableMedianPaise: 8500,
              historicalBookings30d: 12,
              estimatedOccupancy30dPct: 45,
              confidenceLevel: 'MEDIUM',
              factors: ['Comparable median is ₹85.00/hr'],
              considerations: ['Owner-set prices remain authoritative.'],
              status: 'SUGGESTED',
              expiresAt: '2026-12-21T00:00:00.000Z',
            },
          ],
          pricingHistory: [],
          disclaimer: 'Advisory only.',
        })
      }
      return jsonResponse({
        windowDays: 30,
        insufficientData: false,
        insufficientDataMessage: null,
        listingsCount: 1,
        listings: [{ id: '66666666-6666-4666-8666-666666666666', title: 'Hitech Plaza', city: 'Hyderabad', status: 'APPROVED' }],
        metrics: {
          totalBookings: 12,
          completedBookings: 10,
          activeOrConfirmedBookings: 1,
          cancelledBookings: 1,
          noShowBookings: 0,
          cancellationRatePct: 8.3,
          noShowRatePct: 0,
          averageDurationMinutes: 120,
          totalConfiguredBays: 20,
          bookedBayHours: 24,
          occupancyRatePct: 12.5,
          revenue: {
            currency: 'INR',
            grossCapturedPaise: 160000,
            grossCapturedFormatted: '₹1600.00',
            netEarningsPaise: 150000,
            netEarningsFormatted: '₹1500.00',
            commissionPaise: 10000,
            refundDeductionsPaise: 0,
            pendingUncollectedObligationsPaise: 12000,
            pendingUncollectedFormatted: '₹120.00',
            sourceOfTruth: 'Phase 5 OwnerEarningsLedger',
          },
          vehicleTypes: [],
          bookingsByDayOfWeek: [],
          peakHours: [],
          paymentPolicyDistribution: [],
        },
        summary: 'Verified owner summary.',
        insights: ['Real booked occupancy is 12.5%.'],
        aiEnhanced: false,
        providerUsed: 'deterministic',
      })
    })

    const store = createTestStore('OWNER')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <OwnerInsightsDashboard />
        </MemoryRouter>
      </Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText('₹1500.00')).toBeInTheDocument()
    })
    expect(screen.getByTestId('demand-forecast-insufficient')).toBeInTheDocument()
    expect(screen.getByTestId('pricing-recommendation-card')).toBeInTheDocument()
  })

  it('renders AdminAIInsightsDashboard with aggregated summary, anomaly scan button, and AI settings form', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
      if (url.includes('/admin/ai-usage')) {
        return jsonResponse({
          windowDays: 14,
          settings: {
            aiEnabled: false,
            provider: 'disabled',
            model: 'none',
            lightweightModel: 'none',
            enabledFeatures: {
              NL_SEARCH: true,
              RECOMMENDATIONS: true,
              PARKING_ASSISTANT: true,
              SUPPORT_ASSISTANT: true,
              LISTING_WRITER: true,
              OWNER_INSIGHTS: true,
              DEMAND_FORECAST: true,
              PRICING_RECOMMENDATION: true,
              ADMIN_INSIGHTS: true,
              ANOMALY_DETECTION: true,
            },
            dailyGlobalRequestLimit: 1000,
            dailyPerUserRequestLimit: 30,
            maxInputChars: 2000,
            maxOutputTokens: 1500,
            requestTimeoutMs: 15000,
            maxRetries: 1,
            cacheEnabled: true,
            cacheTtlSeconds: 300,
            personalizationEnabled: true,
            conversationRetentionDays: 30,
            apiKeyConfigured: false,
          },
          totals: {
            totalRequests: 12,
            providerCalls: 0,
            todayProviderCalls: 0,
            dailyGlobalLimit: 1000,
            cachedHits: 2,
            cacheHitRatePct: 17,
            fallbackCount: 10,
            failedCount: 0,
            successRatePct: 100,
            totalPromptTokens: 0,
            totalCompletionTokens: 0,
            totalTokens: 0,
            estimatedCostUsd: 0,
            averageDurationMs: 4,
          },
          byFeature: [],
          byProvider: [],
          recentEvents: [],
        })
      }
      if (url.includes('/admin/anomalies/scan')) {
        return jsonResponse({
          windowDays: 30,
          flagsDetectedOrUpdated: 1,
          detectedFlags: [
            {
              id: 'flag-1',
              flagKey: 'LISTING:PRICE:1',
              entityType: 'LISTING',
              signalType: 'UNUSUAL_PRICE_CHANGE',
              severity: 'HIGH',
              score: 82,
              summary: 'Sudden 400% price jump detected.',
              layer: 'LAYER_1_DETERMINISTIC_RULES',
            },
          ],
          aiPrioritization: [],
          aiEnhanced: false,
          advisoryNotice: 'Advisory only — never auto-suspends accounts.',
        })
      }
      return jsonResponse({
        id: 'ins-1',
        period: { from: '2026-11-14T00:00:00.000Z', to: '2026-12-14T00:00:00.000Z' },
        category: 'ALL',
        metrics: {
          bookings: { total: 20, completed: 18, cancelled: 2, noShow: 0, cancellationRatePct: 10 },
          payments: { totalAttempts: 18, captured: 17, failed: 1, failureRatePct: 5.5, refundsInitiated: 1, reconciliationExceptions: 0 },
          marketplaceQueues: { pendingOwnerVerifications: 2, ownerInfoRequested: 0, pendingListingReviews: 1, suspendedListings: 0 },
          supportAndTrust: { openSupportTickets: 3, openDisputes: 1, openAbuseReports: 0, activeRiskFlags: 1, topSupportCategories: [], topReportCategories: [], riskSignalsInPeriod: [] },
        },
        summary: 'Aggregated platform summary across 20 bookings.',
        highlights: ['Moderation backlog: 2 owner verifications awaiting human review.'],
        aiEnhanced: false,
        fallbackUsed: true,
        providerUsed: 'deterministic-fallback',
        relatedQueues: [{ label: 'Owner Verification Queue', path: '/admin/owners/verification', count: 2 }],
        disclaimer: 'Strictly advisory.',
        generatedAt: '2026-12-14T12:00:00.000Z',
      })
    })

    const store = createTestStore('ADMIN')
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminAIInsightsDashboard />
        </MemoryRouter>
      </Provider>,
    )

    await waitFor(() => {
      expect(screen.getByText(/Aggregated platform summary across 20 bookings/i)).toBeInTheDocument()
    })
    expect(screen.getByTestId('admin-ai-settings-form')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('run-anomaly-scan-btn'))
    await waitFor(() => {
      expect(screen.getByTestId('anomaly-scan-results')).toBeInTheDocument()
    })
    expect(screen.getByText(/Sudden 400% price jump detected/i)).toBeInTheDocument()
  })
})
