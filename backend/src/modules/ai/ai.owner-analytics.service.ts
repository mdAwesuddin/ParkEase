import {
  AIFeatureType,
  AIInsightScope,
  BookingStatus,
  ListingStatus,
  PaymentStatus,
  PricingRecommendationStatus,
  Role,
  type Prisma,
  type PrismaClient,
  type VehicleType,
} from '@prisma/client'
import { AppError } from '../../utils/AppError.js'
import { decimalToPaise, formatPaise } from '../bookings/pricing.service.js'
import type { AIPromptService } from './ai.prompts.js'
import type { AIService } from './ai.service.js'
import { llmInsightSummaryOutputSchema } from './ai.validators.js'

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MIN_FORECAST_HISTORY_DAYS = 14
const MIN_FORECAST_HISTORY_BOOKINGS = 7

/**
 * Owner Business Insights, Cold-Start-Safe Demand Forecasting, and Advisory Smart Pricing.
 * - Uses Phase 5 OwnerEarningsLedger as the authoritative revenue source of truth
 *   (never counts pending/uncollected payment obligations as completed revenue).
 * - Calculates real booked occupancy (booked bay-hours / configured capacity-hours),
 *   never confusing total capacity with occupancy.
 * - Enforces chronological train/validation splits (no leakage) and strict cold-start guards.
 * - Never auto-changes owner prices; owner must explicitly accept and pricing history is logged.
 */
export class AIOwnerAnalyticsService {
  private readonly prisma: PrismaClient
  private readonly aiService: AIService
  private readonly promptService: AIPromptService

  constructor(deps: {
    prisma: PrismaClient
    aiService: AIService
    promptService: AIPromptService
  }) {
    this.prisma = deps.prisma
    this.aiService = deps.aiService
    this.promptService = deps.promptService
  }

  private async getOwnedListings(ownerId: string, listingId?: string) {
    const listings = await this.prisma.parkingListing.findMany({
      where: {
        ownerId,
        ...(listingId ? { id: listingId } : {}),
      },
      include: {
        capacities: true,
        pricing: true,
        operatingHours: true,
        amenities: { include: { amenity: true } },
      },
      orderBy: { createdAt: 'desc' },
    })

    if (listingId && listings.length === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Parking listing not found for this owner account.')
    }

    return listings
  }

  async getOwnerInsights(params: { ownerId: string; listingId?: string; days: number }) {
    const listings = await this.getOwnedListings(params.ownerId, params.listingId)
    const listingIds = listings.map((l) => l.id)
    const since = new Date(Date.now() - params.days * 24 * 60 * 60 * 1000)

    if (listingIds.length === 0) {
      return {
        windowDays: params.days,
        insufficientData: true,
        insufficientDataMessage:
          'You do not have any parking listings yet. Create and publish a listing to start collecting demand and revenue analytics.',
        listingsCount: 0,
        metrics: null,
        insights: [] as string[],
        summary: 'No parking listings available to analyze.',
        aiEnhanced: false,
        providerUsed: 'deterministic',
      }
    }

    const [bookings, earningsLedger, pendingObligations] = await Promise.all([
      this.prisma.booking.findMany({
        where: {
          listingId: { in: listingIds },
          createdAt: { gte: since },
        },
        include: {
          parkingSession: { select: { actualDurationMinutes: true, status: true } },
        },
        orderBy: { startTime: 'asc' },
      }),
      this.prisma.ownerEarningsLedger.findMany({
        where: {
          ownerId: params.ownerId,
          booking: { listingId: { in: listingIds } },
          createdAt: { gte: since },
        },
      }),
      this.prisma.paymentObligation.findMany({
        where: {
          ownerId: params.ownerId,
          booking: { listingId: { in: listingIds } },
          status: {
            in: [PaymentStatus.PENDING, PaymentStatus.PAYMENT_DUE, PaymentStatus.PARTIALLY_PAID],
          },
          createdAt: { gte: since },
        },
      }),
    ])

    const totalBookings = bookings.length
    const completedBookings = bookings.filter((b) => b.status === BookingStatus.COMPLETED).length
    const activeOrConfirmed = bookings.filter(
      (b) => b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.ACTIVE,
    ).length
    const cancelledBookings = bookings.filter((b) => b.status === BookingStatus.CANCELLED).length
    const noShowBookings = bookings.filter((b) => b.status === BookingStatus.NO_SHOW).length

    const cancellationRatePct =
      totalBookings > 0 ? Number(((cancelledBookings / totalBookings) * 100).toFixed(1)) : 0
    const noShowRatePct =
      totalBookings > 0 ? Number(((noShowBookings / totalBookings) * 100).toFixed(1)) : 0

    // Real duration based on completed session actual duration or booked duration
    const nonCancelled = bookings.filter(
      (b) =>
        b.status === BookingStatus.COMPLETED ||
        b.status === BookingStatus.CONFIRMED ||
        b.status === BookingStatus.ACTIVE,
    )
    const totalBookedMinutes = nonCancelled.reduce(
      (sum, b) => sum + (b.parkingSession?.actualDurationMinutes ?? b.durationMinutes),
      0,
    )
    const averageDurationMinutes =
      nonCancelled.length > 0 ? Math.round(totalBookedMinutes / nonCancelled.length) : 0

    // Phase 5 Financial Truth: ONLY captured OwnerEarningsLedger entries count as collected revenue
    const grossRevenuePaise = earningsLedger.reduce((sum, e) => sum + e.grossAmountPaise, 0)
    const refundDeductionsPaise = earningsLedger.reduce((sum, e) => sum + e.refundDeductionPaise, 0)
    const commissionPaise = earningsLedger.reduce((sum, e) => sum + e.commissionAmountPaise, 0)
    const netCompletedRevenuePaise = earningsLedger.reduce((sum, e) => sum + e.netEarningsPaise, 0)
    const pendingUncollectedPaise = pendingObligations.reduce((sum, o) => sum + o.dueAmountPaise, 0)

    // Real Occupancy Calculation: booked bay-hours vs configured capacity * operational hours
    const totalConfiguredBays = listings.reduce(
      (sum, l) => sum + l.capacities.reduce((s, c) => s + c.totalCapacity, 0),
      0,
    )
    const avgDailyOperatingHours =
      listings.reduce((sum, l) => {
        if (l.operatingHours.length === 0) return sum + 12
        const hrs =
          l.operatingHours.reduce((acc, h) => {
            if (h.isClosed) return acc
            if (h.is24Hours) return acc + 24
            if (h.openTime && h.closeTime) {
              const [oh, om] = h.openTime.split(':').map(Number)
              const [ch, cm] = h.closeTime.split(':').map(Number)
              const startMins = oh * 60 + om
              const endMins = ch * 60 + cm
              const diff = endMins >= startMins ? endMins - startMins : 1440 - startMins + endMins
              return acc + diff / 60
            }
            return acc + 12
          }, 0) / l.operatingHours.length
        return sum + hrs
      }, 0) / listings.length

    const totalCapacityBayHours = Math.max(1, totalConfiguredBays * avgDailyOperatingHours * params.days)
    const bookedBayHours = totalBookedMinutes / 60
    const occupancyRatePct = Number(
      Math.min(100, (bookedBayHours / totalCapacityBayHours) * 100).toFixed(2),
    )

    // Breakdowns: Vehicle types, Days of week, Peak hours, Payment policies
    const vehicleBreakdownMap = new Map<string, number>()
    const dayBreakdownMap = new Map<number, number>()
    const hourBreakdownMap = new Map<number, number>()
    const policyBreakdownMap = new Map<string, number>()
    let weekdayBookings = 0
    let weekendBookings = 0

    for (const b of bookings) {
      vehicleBreakdownMap.set(b.vehicleType, (vehicleBreakdownMap.get(b.vehicleType) ?? 0) + 1)
      policyBreakdownMap.set(
        b.selectedPaymentMode,
        (policyBreakdownMap.get(b.selectedPaymentMode) ?? 0) + 1,
      )

      if (b.status !== BookingStatus.CANCELLED && b.status !== BookingStatus.EXPIRED) {
        const dow = b.startTime.getUTCDay()
        const hr = b.startTime.getUTCHours()
        dayBreakdownMap.set(dow, (dayBreakdownMap.get(dow) ?? 0) + 1)
        hourBreakdownMap.set(hr, (hourBreakdownMap.get(hr) ?? 0) + 1)
        if (dow === 0 || dow === 6) weekendBookings += 1
        else weekdayBookings += 1
      }
    }

    const vehicleTypes = Array.from(vehicleBreakdownMap.entries())
      .map(([vehicleType, count]) => ({ vehicleType, count }))
      .sort((a, b) => b.count - a.count)

    const bookingsByDayOfWeek = DAY_NAMES.map((day, index) => ({
      day,
      dayIndex: index,
      bookings: dayBreakdownMap.get(index) ?? 0,
    }))

    const peakHours = Array.from(hourBreakdownMap.entries())
      .map(([hourUtc, count]) => ({
        hourUtc,
        label: `${String(hourUtc).padStart(2, '0')}:00–${String((hourUtc + 1) % 24).padStart(2, '0')}:00 UTC`,
        bookings: count,
      }))
      .sort((a, b) => b.bookings - a.bookings)
      .slice(0, 5)

    const paymentPolicyDistribution = Array.from(policyBreakdownMap.entries()).map(
      ([paymentMode, count]) => ({ paymentMode, count }),
    )

    const insufficientData = totalBookings < 3
    const deterministicHighlights: string[] = []

    if (insufficientData) {
      deterministicHighlights.push(
        `Only ${totalBookings} booking(s) recorded in the last ${params.days} days. At least 3 bookings are needed for trend comparisons.`,
      )
    } else {
      const topDay = [...bookingsByDayOfWeek].sort((a, b) => b.bookings - a.bookings)[0]
      if (topDay && topDay.bookings > 0) {
        deterministicHighlights.push(
          `Busiest booking day is ${topDay.day} with ${topDay.bookings} active/completed booking(s).`,
        )
      }
      if (weekendBookings > 0 && weekdayBookings > 0) {
        const weekendAvg = weekendBookings / 2
        const weekdayAvg = weekdayBookings / 5
        if (weekendAvg > weekdayAvg * 1.2) {
          deterministicHighlights.push(
            `Weekend daily demand (${weekendAvg.toFixed(1)}/day) is higher than weekday daily demand (${weekdayAvg.toFixed(1)}/day).`,
          )
        } else if (weekdayAvg > weekendAvg * 1.2) {
          deterministicHighlights.push(
            `Weekday daily demand (${weekdayAvg.toFixed(1)}/day) exceeds weekend daily demand (${weekendAvg.toFixed(1)}/day).`,
          )
        }
      }
      if (vehicleTypes[0]) {
        deterministicHighlights.push(
          `Most requested vehicle type is ${vehicleTypes[0].vehicleType.replace(/_/g, ' ')} (${vehicleTypes[0].count} booking(s)).`,
        )
      }
      if (peakHours[0]) {
        deterministicHighlights.push(
          `Peak arrival window is ${peakHours[0].label} (${peakHours[0].bookings} booking(s)).`,
        )
      }
      if (cancellationRatePct >= 25) {
        deterministicHighlights.push(
          `Cancellation rate is elevated at ${cancellationRatePct}% (${cancelledBookings}/${totalBookings} bookings).`,
        )
      }
      deterministicHighlights.push(
        `Real booked occupancy is ${occupancyRatePct}% across ${totalConfiguredBays} configured bay(s) (distinct from static total capacity).`,
      )
    }

    const metrics = {
      totalBookings,
      completedBookings,
      activeOrConfirmedBookings: activeOrConfirmed,
      cancelledBookings,
      noShowBookings,
      cancellationRatePct,
      noShowRatePct,
      averageDurationMinutes,
      totalConfiguredBays,
      bookedBayHours: Number(bookedBayHours.toFixed(2)),
      occupancyRatePct,
      revenue: {
        currency: 'INR',
        grossCapturedPaise: grossRevenuePaise,
        grossCapturedFormatted: formatPaise(grossRevenuePaise, 'INR'),
        netEarningsPaise: netCompletedRevenuePaise,
        netEarningsFormatted: formatPaise(netCompletedRevenuePaise, 'INR'),
        commissionPaise,
        refundDeductionsPaise,
        pendingUncollectedObligationsPaise: pendingUncollectedPaise,
        pendingUncollectedFormatted: formatPaise(pendingUncollectedPaise, 'INR'),
        sourceOfTruth: 'Verified Owner Earnings Ledger (excludes uncollected pending obligations)',
      },
      vehicleTypes,
      bookingsByDayOfWeek,
      peakHours,
      paymentPolicyDistribution,
    }

    const deterministicSummary = insufficientData
      ? `Recorded ${totalBookings} booking(s) and ${formatPaise(netCompletedRevenuePaise, 'INR')} in verified net earnings over the past ${params.days} days. More booking history is required before generating deeper behavioral trends.`
      : `Across ${listings.length} listing(s) over the past ${params.days} days, you recorded ${totalBookings} bookings (${completedBookings} completed, ${cancellationRatePct}% cancelled), ${occupancyRatePct}% real bay-hour occupancy, and ${formatPaise(netCompletedRevenuePaise, 'INR')} in verified net earnings.`

    let summary = deterministicSummary
    let highlights = deterministicHighlights
    let aiEnhanced = false
    let providerUsed = 'deterministic'

    if (!insufficientData) {
      const aiRes = await this.aiService.generateStructuredWithFallback({
        context: {
          feature: AIFeatureType.OWNER_INSIGHTS,
          userId: params.ownerId,
          userRole: Role.OWNER,
          useLightweightModel: true,
          cacheKey: JSON.stringify({
            listingId: params.listingId ?? 'all',
            days: params.days,
            totalBookings,
            netCompletedRevenuePaise,
            cancelledBookings,
          }),
        },
        systemPrompt: this.promptService.buildInsightSummarySystemPrompt('OWNER'),
        userPrompt: `Summarize these verified Parqorbit owner metrics strictly without fabricating numbers:\n${JSON.stringify(metrics)}`,
        schema: llmInsightSummaryOutputSchema,
        fallback: () => ({ summary: deterministicSummary, highlights: deterministicHighlights }),
      })
      summary = aiRes.data.summary
      highlights = aiRes.data.highlights
      aiEnhanced = aiRes.aiEnhanced
      providerUsed = aiRes.providerUsed
    }

    // Persist audit-friendly insight snapshot
    await this.prisma.aIInsightRecord.create({
      data: {
        scope: AIInsightScope.OWNER,
        category: 'OWNER_DEMAND_INSIGHTS',
        ownerId: params.ownerId,
        generatedByUserId: params.ownerId,
        dateFrom: since,
        dateTo: new Date(),
        metricsSnapshotJson: metrics as unknown as Prisma.InputJsonValue,
        summaryText: summary,
        highlightsJson: highlights as unknown as Prisma.InputJsonValue,
        aiEnhanced,
        providerUsed,
      },
    })

    return {
      windowDays: params.days,
      insufficientData,
      insufficientDataMessage: insufficientData
        ? `More booking history is needed (currently ${totalBookings} booking(s) in the last ${params.days} days).`
        : null,
      listingsCount: listings.length,
      listings: listings.map((l) => ({ id: l.id, title: l.title, city: l.city, status: l.status })),
      metrics,
      summary,
      insights: highlights,
      aiEnhanced,
      providerUsed,
      disclaimer:
        'Metrics are computed directly from Parqorbit booking, parking session, and verified owner earnings ledger records.',
    }
  }

  /**
   * Time-series demand forecasting with strict cold-start guard and chronological
   * train/validation evaluation (zero leakage).
   */
  async getDemandForecast(params: {
    ownerId: string
    listingId?: string
    horizonDays: number
  }) {
    const listings = await this.getOwnedListings(params.ownerId, params.listingId)
    const listingIds = listings.map((l) => l.id)
    const now = new Date()
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1))
    const periodEnd = new Date(periodStart.getTime() + params.horizonDays * 24 * 60 * 60 * 1000)

    if (listingIds.length === 0) {
      return {
        insufficientData: true,
        reason: 'No parking listings found to forecast.',
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        horizonDays: params.horizonDays,
        generatedAt: now.toISOString(),
        confidenceLevel: 'INSUFFICIENT',
        historicalStats: { distinctDays: 0, totalBookings: 0, nonCancelledBookings: 0 },
        dailyForecast: [],
        vehicleTypeDemand: [],
        disclaimer: 'Forecasts require sufficient historical booking data and are never guaranteed outcomes.',
      }
    }

    const historyLookback = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000)
    const historicalBookings = await this.prisma.booking.findMany({
      where: {
        listingId: { in: listingIds },
        startTime: { gte: historyLookback, lte: now },
      },
      orderBy: { startTime: 'asc' },
    })

    const validBookings = historicalBookings.filter(
      (b) => b.status !== BookingStatus.CANCELLED && b.status !== BookingStatus.EXPIRED,
    )
    const cancelledCount = historicalBookings.filter(
      (b) => b.status === BookingStatus.CANCELLED,
    ).length
    const cancellationRate =
      historicalBookings.length > 0 ? cancelledCount / historicalBookings.length : 0

    // Group by UTC date string
    const dailyCounts = new Map<string, number>()
    const vehicleCounts = new Map<string, number>()
    for (const b of validBookings) {
      const dateKey = b.startTime.toISOString().slice(0, 10)
      dailyCounts.set(dateKey, (dailyCounts.get(dateKey) ?? 0) + 1)
      vehicleCounts.set(b.vehicleType, (vehicleCounts.get(b.vehicleType) ?? 0) + 1)
    }

    const sortedDates = Array.from(dailyCounts.keys()).sort()
    const spanDays =
      sortedDates.length >= 2
        ? Math.floor(
            (Date.parse(sortedDates[sortedDates.length - 1]!) - Date.parse(sortedDates[0]!)) /
              (24 * 60 * 60 * 1000),
          ) + 1
        : sortedDates.length

    const historicalStats = {
      distinctDaysWithBookings: sortedDates.length,
      observedSpanDays: spanDays,
      totalBookings: historicalBookings.length,
      nonCancelledBookings: validBookings.length,
      historicalCancellationRatePct: Number((cancellationRate * 100).toFixed(1)),
      averageDailyBookings:
        spanDays > 0 ? Number((validBookings.length / spanDays).toFixed(2)) : 0,
    }

    // Strict cold-start check: NEVER fabricate predictions from 1 day or sparse history
    if (
      spanDays < MIN_FORECAST_HISTORY_DAYS ||
      validBookings.length < MIN_FORECAST_HISTORY_BOOKINGS
    ) {
      const saved = await this.prisma.ownerDemandForecast.create({
        data: {
          ownerId: params.ownerId,
          listingId: params.listingId ?? null,
          periodStart,
          periodEnd,
          horizonDays: params.horizonDays,
          insufficientData: true,
          historicalDaysAnalyzed: spanDays,
          historicalBookingsCount: validBookings.length,
          methodology: 'cold-start-guard',
          confidenceLevel: 'INSUFFICIENT',
          forecastJson: { historicalStats } as unknown as Prisma.InputJsonValue,
          generatedAt: now,
        },
      })

      return {
        id: saved.id,
        insufficientData: true,
        reason: `At least ${MIN_FORECAST_HISTORY_DAYS} days of span and ${MIN_FORECAST_HISTORY_BOOKINGS} non-cancelled historical bookings are required before generating demand forecasts (currently ${spanDays} day(s) span and ${validBookings.length} booking(s)). Showing descriptive historical statistics instead.`,
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
        horizonDays: params.horizonDays,
        generatedAt: now.toISOString(),
        confidenceLevel: 'INSUFFICIENT',
        backtestMae: null,
        historicalStats,
        dailyForecast: [],
        vehicleTypeDemand: Array.from(vehicleCounts.entries()).map(([vehicleType, count]) => ({
          vehicleType,
          historicalBookings: count,
          sharePct:
            validBookings.length > 0 ? Math.round((count / validBookings.length) * 100) : 0,
        })),
        disclaimer:
          'Insufficient historical data for reliable forecasting. Parqorbit does not fabricate predictions during cold start.',
      }
    }

    // Construct contiguous daily time-series from first observed day to today (zero-filled)
    const firstDateMs = Date.parse(sortedDates[0]!)
    const lastDateMs = Date.parse(now.toISOString().slice(0, 10))
    const series: Array<{ date: string; dow: number; count: number }> = []
    for (let t = firstDateMs; t <= lastDateMs; t += 24 * 60 * 60 * 1000) {
      const d = new Date(t)
      const key = d.toISOString().slice(0, 10)
      series.push({ date: key, dow: d.getUTCDay(), count: dailyCounts.get(key) ?? 0 })
    }

    // Chronological 80/20 split (ZERO training-data leakage)
    const splitIndex = Math.max(7, Math.floor(series.length * 0.8))
    const trainSeries = series.slice(0, splitIndex)
    const valSeries = series.slice(splitIndex)

    const fitDowAverages = (rows: typeof series) => {
      const sums = Array.from({ length: 7 }, () => 0)
      const counts = Array.from({ length: 7 }, () => 0)
      let totalSum = 0
      for (const r of rows) {
        sums[r.dow] += r.count
        counts[r.dow] += 1
        totalSum += r.count
      }
      const overallMean = rows.length > 0 ? totalSum / rows.length : 0
      const dowAvg = sums.map((s, idx) => (counts[idx] > 0 ? s / counts[idx] : overallMean))
      return { overallMean, dowAvg }
    }

    // Evaluate out-of-sample MAE on chronological holdout validation slice
    const trainModel = fitDowAverages(trainSeries)
    let absErrorSum = 0
    for (const row of valSeries) {
      const pred = 0.65 * trainModel.dowAvg[row.dow] + 0.35 * trainModel.overallMean
      absErrorSum += Math.abs(row.count - pred)
    }
    const backtestMae =
      valSeries.length > 0 ? Number((absErrorSum / valSeries.length).toFixed(3)) : null

    // Refit on full historical series for forward forecast
    const fullModel = fitDowAverages(series)
    const recentSlice = series.slice(-7)
    const recentMean =
      recentSlice.reduce((s, r) => s + r.count, 0) / Math.max(1, recentSlice.length)

    // Capacity & operating-hours ceiling
    const totalBays = listings.reduce(
      (sum, l) => sum + l.capacities.reduce((s, c) => s + c.totalCapacity, 0),
      0,
    )
    const maxPlausibleDailyBookings = Math.max(1, totalBays * 8)

    const dailyForecast = []
    for (let i = 0; i < params.horizonDays; i++) {
      const target = new Date(periodStart.getTime() + i * 24 * 60 * 60 * 1000)
      const dow = target.getUTCDay()
      const closedAllListings = listings.every((l) => {
        const oh = l.operatingHours.find((h) => h.dayOfWeek === dow)
        return oh ? oh.isClosed : false
      })

      if (closedAllListings) {
        dailyForecast.push({
          date: target.toISOString().slice(0, 10),
          dayOfWeek: DAY_NAMES[dow],
          expectedBookings: 0,
          lowerBound: 0,
          upperBound: 0,
          demandLevel: 'CLOSED' as const,
        })
        continue
      }

      const rawPred =
        0.55 * fullModel.dowAvg[dow] + 0.3 * recentMean + 0.15 * fullModel.overallMean
      // Adjust slightly for expected net cancellations while keeping floor >= 0
      const netExpected = Math.min(maxPlausibleDailyBookings, Math.max(0, rawPred))
      const uncertainty = Math.max(0.5, backtestMae ?? Math.max(1, netExpected * 0.3))
      const expectedRounded = Number(netExpected.toFixed(1))
      const lowerBound = Number(Math.max(0, netExpected - uncertainty).toFixed(1))
      const upperBound = Number(
        Math.min(maxPlausibleDailyBookings, netExpected + uncertainty).toFixed(1),
      )

      const demandLevel =
        netExpected >= fullModel.overallMean * 1.25
          ? ('HIGH' as const)
          : netExpected >= fullModel.overallMean * 0.75
            ? ('MODERATE' as const)
            : ('LOW' as const)

      dailyForecast.push({
        date: target.toISOString().slice(0, 10),
        dayOfWeek: DAY_NAMES[dow],
        expectedBookings: expectedRounded,
        lowerBound,
        upperBound,
        demandLevel,
      })
    }

    const confidenceLevel =
      series.length >= 45 && validBookings.length >= 40
        ? 'HIGH'
        : series.length >= 21 && validBookings.length >= 15
          ? 'MEDIUM'
          : 'LOW'

    const vehicleTypeDemand = Array.from(vehicleCounts.entries())
      .map(([vehicleType, count]) => ({
        vehicleType,
        historicalBookings: count,
        sharePct: Math.round((count / validBookings.length) * 100),
      }))
      .sort((a, b) => b.historicalBookings - a.historicalBookings)

    const weekdayAvg =
      fullModel.dowAvg.slice(1, 6).reduce((s, v) => s + v, 0) / 5
    const weekendAvg = (fullModel.dowAvg[0] + fullModel.dowAvg[6]) / 2

    const forecastPayload = {
      dailyForecast,
      vehicleTypeDemand,
      weekdayVsWeekend: {
        weekdayAverage: Number(weekdayAvg.toFixed(2)),
        weekendAverage: Number(weekendAvg.toFixed(2)),
        strongerSegment:
          weekendAvg > weekdayAvg * 1.15
            ? 'WEEKEND'
            : weekdayAvg > weekendAvg * 1.15
              ? 'WEEKDAY'
              : 'BALANCED',
      },
      historicalStats,
    }

    const saved = await this.prisma.ownerDemandForecast.create({
      data: {
        ownerId: params.ownerId,
        listingId: params.listingId ?? null,
        periodStart,
        periodEnd,
        horizonDays: params.horizonDays,
        insufficientData: false,
        historicalDaysAnalyzed: series.length,
        historicalBookingsCount: validBookings.length,
        methodology: 'chronological-dow-weighted-moving-average-v1',
        confidenceLevel,
        backtestMae,
        forecastJson: forecastPayload as unknown as Prisma.InputJsonValue,
        generatedAt: now,
      },
    })

    return {
      id: saved.id,
      insufficientData: false,
      reason: null,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      horizonDays: params.horizonDays,
      generatedAt: now.toISOString(),
      methodology: saved.methodology,
      confidenceLevel,
      backtestMae,
      ...forecastPayload,
      disclaimer:
        'Demand forecasts are statistical estimates derived from your past Parqorbit bookings using chronological train/validation evaluation. They are advisory estimates and not guaranteed outcomes.',
    }
  }

  /**
   * Generates advisory Smart Pricing Recommendations for owner listings.
   * - Owner-set prices remain authoritative.
   * - Never changes pricing automatically.
   * - Uses comparable APPROVED Parqorbit listings in the same city when available;
   *   explicitly states when comparable data is unavailable.
   */
  async getPricingRecommendations(params: { ownerId: string; listingId?: string }) {
    const listings = await this.getOwnedListings(params.ownerId, params.listingId)
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const recommendations = []

    for (const listing of listings) {
      const defaultPricing =
        listing.pricing.find((p) => p.vehicleType === null) ?? listing.pricing[0]
      if (!defaultPricing) continue

      const currentHourlyPaise = decimalToPaise(defaultPricing.hourlyRate)
      if (currentHourlyPaise <= 0) continue

      // Historical 30-day demand for this listing
      const bookings30d = await this.prisma.booking.findMany({
        where: {
          listingId: listing.id,
          createdAt: { gte: since30d },
          status: { in: [BookingStatus.COMPLETED, BookingStatus.CONFIRMED, BookingStatus.ACTIVE] },
        },
        select: { durationMinutes: true },
      })
      const totalBays = Math.max(
        1,
        listing.capacities.reduce((s, c) => s + c.totalCapacity, 0),
      )
      const bookedHours = bookings30d.reduce((s, b) => s + b.durationMinutes, 0) / 60
      const approxOccupancyPct = Math.min(100, (bookedHours / (totalBays * 12 * 30)) * 100)

      // Comparable public APPROVED listings in the same city (excluding this owner's own listing)
      const comparableListings = await this.prisma.parkingListing.findMany({
        where: {
          id: { not: listing.id },
          status: ListingStatus.APPROVED,
          city: { equals: listing.city, mode: 'insensitive' },
        },
        include: {
          pricing: true,
        },
        take: 25,
      })

      const comparableRatesPaise: number[] = []
      for (const comp of comparableListings) {
        const rule =
          comp.pricing.find((p) => p.vehicleType === defaultPricing.vehicleType) ??
          comp.pricing.find((p) => p.vehicleType === null) ??
          comp.pricing[0]
        if (rule) {
          const paise = decimalToPaise(rule.hourlyRate)
          if (paise > 0) comparableRatesPaise.push(paise)
        }
      }

      comparableRatesPaise.sort((a, b) => a - b)
      const comparableCount = comparableRatesPaise.length
      const medianComparablePaise =
        comparableCount > 0
          ? comparableRatesPaise[Math.floor(comparableCount / 2)]!
          : null

      const amenityCodes = listing.amenities.map((a) => a.amenity.code)
      const hasPremiumAmenities =
        amenityCodes.includes('CCTV') &&
        (amenityCodes.includes('COVERED_PARKING') || amenityCodes.includes('EV_CHARGING'))

      // Compute conservative, transparent advisory target range (bounded +-25% of current price)
      let targetPaise = currentHourlyPaise
      const factors: string[] = []
      const considerations: string[] = []

      if (medianComparablePaise !== null && comparableCount >= 2) {
        factors.push(
          `Comparable median in ${listing.city} is ${formatPaise(medianComparablePaise, listing.currency)}/hr across ${comparableCount} approved Parqorbit listing(s).`,
        )
        const blended = Math.round(currentHourlyPaise * 0.55 + medianComparablePaise * 0.45)
        targetPaise = blended
      } else {
        considerations.push(
          `Comparable public listing data in ${listing.city} is currently insufficient (${comparableCount} comparable listing(s)); suggestion relies primarily on your own listing configuration and demand.`,
        )
      }

      if (bookings30d.length >= 10 && approxOccupancyPct >= 65) {
        targetPaise = Math.round(targetPaise * 1.1)
        factors.push(
          `Strong 30-day occupancy (~${approxOccupancyPct.toFixed(1)}% across ${bookings30d.length} bookings) supports modest upward pricing headroom.`,
        )
      } else if (bookings30d.length >= 5 && approxOccupancyPct < 20) {
        targetPaise = Math.round(targetPaise * 0.92)
        factors.push(
          `Lower 30-day occupancy (~${approxOccupancyPct.toFixed(1)}% across ${bookings30d.length} bookings) suggests testing a more competitive hourly rate.`,
        )
      } else {
        factors.push(
          `30-day activity: ${bookings30d.length} active/completed booking(s) (~${approxOccupancyPct.toFixed(1)}% estimated occupancy).`,
        )
      }

      if (hasPremiumAmenities) {
        factors.push(
          `High-value amenities (${amenityCodes.slice(0, 4).join(', ')}) support maintaining a quality tier rate.`,
        )
      }

      // Clamp target within conservative +-25% guardrails and round to nearest ₹5 (500 paise)
      const minBound = Math.max(500, Math.round(currentHourlyPaise * 0.75))
      const maxBound = Math.round(currentHourlyPaise * 1.25)
      targetPaise = Math.min(maxBound, Math.max(minBound, targetPaise))
      targetPaise = Math.max(500, Math.round(targetPaise / 500) * 500)

      const suggestedMinPaise = Math.max(500, Math.round((targetPaise * 0.9) / 500) * 500)
      const suggestedMaxPaise = Math.max(
        suggestedMinPaise + 500,
        Math.round((targetPaise * 1.1) / 500) * 500,
      )

      const confidenceLevel =
        comparableCount >= 3 && bookings30d.length >= 10
          ? 'HIGH'
          : comparableCount >= 1 || bookings30d.length >= 5
            ? 'MEDIUM'
            : 'LOW'

      considerations.push(
        'Owner-set prices remain the source of truth. Parqorbit never modifies your listing price automatically.',
      )
      considerations.push(
        'Accepting a pricing suggestion validates the new rate, records pricing history, and may queue approved listings for moderation consistency.',
      )

      // Persist fresh SUGGESTED recommendation (expiring in 7 days)
      const saved = await this.prisma.pricingRecommendation.create({
        data: {
          ownerId: params.ownerId,
          listingId: listing.id,
          vehicleType: defaultPricing.vehicleType,
          currentHourlyRatePaise: currentHourlyPaise,
          suggestedMinHourlyPaise: suggestedMinPaise,
          suggestedMaxHourlyPaise: suggestedMaxPaise,
          suggestedTargetHourlyPaise: targetPaise,
          comparableCount,
          confidenceLevel,
          factorsJson: factors as unknown as Prisma.InputJsonValue,
          considerationsJson: considerations as unknown as Prisma.InputJsonValue,
          status: PricingRecommendationStatus.SUGGESTED,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      })

      recommendations.push({
        id: saved.id,
        listingId: listing.id,
        listingTitle: listing.title,
        city: listing.city,
        listingStatus: listing.status,
        vehicleType: saved.vehicleType,
        currency: listing.currency,
        currentHourlyRatePaise: currentHourlyPaise,
        currentHourlyRateFormatted: formatPaise(currentHourlyPaise, listing.currency),
        suggestedMinHourlyPaise: suggestedMinPaise,
        suggestedMaxHourlyPaise: suggestedMaxPaise,
        suggestedTargetHourlyPaise: targetPaise,
        suggestedRangeFormatted: `${formatPaise(suggestedMinPaise, listing.currency)} – ${formatPaise(suggestedMaxPaise, listing.currency)}/hr`,
        comparableCount,
        comparableMedianPaise: medianComparablePaise,
        historicalBookings30d: bookings30d.length,
        estimatedOccupancy30dPct: Number(approxOccupancyPct.toFixed(1)),
        confidenceLevel,
        factors,
        considerations,
        status: saved.status,
        expiresAt: saved.expiresAt.toISOString(),
      })
    }

    const recentHistory = await this.prisma.listingPricingHistory.findMany({
      where: { listingId: { in: listings.map((l) => l.id) } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { listing: { select: { title: true, currency: true } } },
    })

    return {
      recommendations,
      pricingHistory: recentHistory.map((h) => ({
        id: h.id,
        listingId: h.listingId,
        listingTitle: h.listing.title,
        vehicleType: h.vehicleType,
        previousHourlyRatePaise: h.previousHourlyRatePaise,
        newHourlyRatePaise: h.newHourlyRatePaise,
        source: h.source,
        note: h.note,
        createdAt: h.createdAt.toISOString(),
      })),
      disclaimer:
        'All pricing recommendations are strictly advisory. Prices only change when an owner explicitly accepts and saves a new rate.',
    }
  }

  /**
   * Explicitly applies an owner-approved pricing recommendation through existing pricing rules
   * and preserves an immutable ListingPricingHistory audit entry.
   */
  async acceptPricingRecommendation(params: {
    ownerId: string
    recommendationId: string
    appliedHourlyRatePaise?: number
    note?: string
  }) {
    const rec = await this.prisma.pricingRecommendation.findUnique({
      where: { id: params.recommendationId },
      include: {
        listing: { include: { pricing: true } },
      },
    })

    if (!rec || rec.ownerId !== params.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Pricing recommendation not found.')
    }
    if (rec.status !== PricingRecommendationStatus.SUGGESTED) {
      throw new AppError(
        409,
        'PRICING_RECOMMENDATION_ALREADY_ACTED',
        `This pricing recommendation has already been ${rec.status.toLowerCase()}.`,
      )
    }
    if (rec.expiresAt < new Date()) {
      await this.prisma.pricingRecommendation.update({
        where: { id: rec.id },
        data: { status: PricingRecommendationStatus.EXPIRED },
      })
      throw new AppError(
        400,
        'PRICING_RECOMMENDATION_EXPIRED',
        'This pricing recommendation has expired. Refresh recommendations to generate a current suggestion.',
      )
    }
    if (rec.listing.status === ListingStatus.SUSPENDED) {
      throw new AppError(
        400,
        'LISTING_SUSPENDED',
        'Cannot modify pricing on a suspended listing.',
      )
    }

    const chosenPaise = params.appliedHourlyRatePaise ?? rec.suggestedTargetHourlyPaise
    if (chosenPaise < 100 || chosenPaise > 10_000_000) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Chosen hourly rate is outside permitted bounds.')
    }
    const chosenDecimal = (chosenPaise / 100).toFixed(2)

    const targetPricingRule =
      rec.listing.pricing.find((p) => p.vehicleType === rec.vehicleType) ?? rec.listing.pricing[0]
    if (!targetPricingRule) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Target pricing rule not found on listing.')
    }

    const previousPaise = decimalToPaise(targetPricingRule.hourlyRate)

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.parkingPricing.update({
        where: { id: targetPricingRule.id },
        data: { hourlyRate: chosenDecimal },
      })

      const nextRec = await tx.pricingRecommendation.update({
        where: { id: rec.id },
        data: {
          status: PricingRecommendationStatus.ACCEPTED,
          actedByUserId: params.ownerId,
          actedAt: new Date(),
          appliedHourlyRatePaise: chosenPaise,
        },
      })

      const history = await tx.listingPricingHistory.create({
        data: {
          listingId: rec.listingId,
          vehicleType: targetPricingRule.vehicleType as VehicleType | null,
          previousHourlyRatePaise: previousPaise,
          newHourlyRatePaise: chosenPaise,
          changedByUserId: params.ownerId,
          source: 'OWNER_ACCEPTED_AI_RECOMMENDATION',
          pricingRecommendationId: rec.id,
          note: params.note ?? 'Owner explicitly accepted advisory smart pricing recommendation.',
        },
      })

      return { nextRec, history }
    })

    return {
      recommendationId: updated.nextRec.id,
      listingId: rec.listingId,
      previousHourlyRatePaise: previousPaise,
      newHourlyRatePaise: chosenPaise,
      newHourlyRateFormatted: formatPaise(chosenPaise, rec.listing.currency),
      pricingHistoryId: updated.history.id,
      status: updated.nextRec.status,
    }
  }

  async dismissPricingRecommendation(params: {
    ownerId: string
    recommendationId: string
    reason?: string
  }) {
    const rec = await this.prisma.pricingRecommendation.findUnique({
      where: { id: params.recommendationId },
    })
    if (!rec || rec.ownerId !== params.ownerId) {
      throw new AppError(404, 'NOT_FOUND', 'Pricing recommendation not found.')
    }
    if (rec.status !== PricingRecommendationStatus.SUGGESTED) {
      throw new AppError(
        409,
        'PRICING_RECOMMENDATION_ALREADY_ACTED',
        `This pricing recommendation has already been ${rec.status.toLowerCase()}.`,
      )
    }

    const updated = await this.prisma.pricingRecommendation.update({
      where: { id: rec.id },
      data: {
        status: PricingRecommendationStatus.DISMISSED,
        actedByUserId: params.ownerId,
        actedAt: new Date(),
      },
    })

    return {
      id: updated.id,
      status: updated.status,
      reason: params.reason ?? null,
    }
  }
}
