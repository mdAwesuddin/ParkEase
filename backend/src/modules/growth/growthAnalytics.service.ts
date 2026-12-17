import {
  BookingStatus,
  FeaturedListingStatus,
  PaymentAttemptStatus,
  PaymentStatus,
  ReferralStatus,
  RefundStatus,
  Role,
  SubscriptionPaymentStatus,
  SubscriptionStatus,
  type Prisma,
  type PrismaClient,
} from '@prisma/client'

export interface GrowthDateFilter {
  dateFrom?: string
  dateTo?: string
  city?: string
}

function buildDateRange(filter: GrowthDateFilter): { gte?: Date; lte?: Date } | undefined {
  if (!filter.dateFrom && !filter.dateTo) return undefined
  return {
    ...(filter.dateFrom ? { gte: new Date(`${filter.dateFrom}T00:00:00.000Z`) } : {}),
    ...(filter.dateTo ? { lte: new Date(`${filter.dateTo}T23:59:59.999Z`) } : {}),
  }
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','))
  }
  return lines.join('\n')
}

export class GrowthAnalyticsService {
  private readonly prisma: PrismaClient

  constructor(deps: { prisma: PrismaClient }) {
    this.prisma = deps.prisma
  }

  async getAdminOverview(filter: GrowthDateFilter) {
    const [acquisition, revenue, referrals, subscriptions, bookings] = await Promise.all([
      this.getAdminAcquisition(filter),
      this.getAdminRevenue(filter),
      this.getAdminReferrals(filter),
      this.getAdminSubscriptions(filter),
      this.getAdminBookingAndOwnerMetrics(filter),
    ])

    return {
      filter: {
        dateFrom: filter.dateFrom ?? null,
        dateTo: filter.dateTo ?? null,
        city: filter.city ?? null,
      },
      generatedAt: new Date().toISOString(),
      financialAccuracyNotice:
        'Revenue figures count strictly CAPTURED Phase 5 booking payments, CAPTURED subscription payments, and verified paid featured placements minus PROCESSED refunds. Pending/failed payments and promotional discounts are tracked separately.',
      acquisition,
      bookings: bookings.bookings,
      owners: bookings.owners,
      revenue,
      referrals,
      subscriptions,
    }
  }

  async getAdminAcquisition(filter: GrowthDateFilter) {
    const range = buildDateRange(filter)
    const createdAtFilter = range ? { createdAt: range } : {}

    const [
      newCustomers,
      newOwners,
      referralSignups,
      sourceGroups,
      customersWithBooking,
      searchEventsCount,
      bookingsCreatedCount,
    ] = await Promise.all([
      this.prisma.user.count({
        where: {
          ...createdAtFilter,
          roles: { some: { role: Role.CUSTOMER } },
        },
      }),
      this.prisma.user.count({
        where: {
          ...createdAtFilter,
          roles: { some: { role: Role.OWNER } },
        },
      }),
      this.prisma.referralTransaction.count({
        where: createdAtFilter,
      }),
      this.prisma.customerAcquisitionEvent.groupBy({
        by: ['source'],
        where: {
          ...createdAtFilter,
          ...(filter.city ? { city: { equals: filter.city, mode: 'insensitive' } } : {}),
        },
        _count: { _all: true },
      }),
      this.prisma.booking.groupBy({
        by: ['customerId'],
        where: {
          ...createdAtFilter,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE, BookingStatus.COMPLETED] },
          ...(filter.city ? { listing: { city: { equals: filter.city, mode: 'insensitive' } } } : {}),
        },
      }),
      this.prisma.customerAcquisitionEvent.count({
        where: {
          ...createdAtFilter,
          eventType: 'PARKING_SEARCH',
          ...(filter.city ? { city: { equals: filter.city, mode: 'insensitive' } } : {}),
        },
      }),
      this.prisma.booking.count({
        where: {
          ...createdAtFilter,
          ...(filter.city ? { listing: { city: { equals: filter.city, mode: 'insensitive' } } } : {}),
        },
      }),
    ])

    const firstBookingConversionRate =
      newCustomers > 0
        ? Number(((Math.min(customersWithBooking.length, newCustomers) / newCustomers) * 100).toFixed(2))
        : 0

    const searchToBookingConversionRate =
      searchEventsCount > 0
        ? Number(((Math.min(bookingsCreatedCount, searchEventsCount) / searchEventsCount) * 100).toFixed(2))
        : null

    return {
      newCustomerRegistrations: newCustomers,
      newOwnerRegistrations: newOwners,
      referralRegistrations: referralSignups,
      convertingCustomersCount: customersWithBooking.length,
      firstBookingConversionRatePercent: firstBookingConversionRate,
      trackedSearchEvents: searchEventsCount,
      searchToBookingConversionRatePercent: searchToBookingConversionRate,
      acquisitionBySource: sourceGroups.map((g) => ({
        source: g.source,
        count: g._count._all,
      })),
    }
  }

  private async getAdminBookingAndOwnerMetrics(filter: GrowthDateFilter) {
    const range = buildDateRange(filter)
    const bookingWhere: Prisma.BookingWhereInput = {
      ...(range ? { createdAt: range } : {}),
      ...(filter.city ? { listing: { city: { equals: filter.city, mode: 'insensitive' } } } : {}),
    }

    const [
      totalBookings,
      completedBookings,
      cancelledBookings,
      confirmedOrDoneAgg,
      bookingsPerCustomer,
      activeOwnersCount,
      totalPromotionsUsed,
      ownersByPlanRaw,
    ] = await Promise.all([
      this.prisma.booking.count({ where: bookingWhere }),
      this.prisma.booking.count({ where: { ...bookingWhere, status: BookingStatus.COMPLETED } }),
      this.prisma.booking.count({ where: { ...bookingWhere, status: BookingStatus.CANCELLED } }),
      this.prisma.booking.aggregate({
        where: {
          ...bookingWhere,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE, BookingStatus.COMPLETED] },
        },
        _avg: { totalAmountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.booking.groupBy({
        by: ['customerId'],
        where: {
          ...bookingWhere,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.ACTIVE, BookingStatus.COMPLETED] },
        },
        _count: { _all: true },
      }),
      this.prisma.user.count({
        where: {
          accountStatus: 'ACTIVE',
          roles: { some: { role: Role.OWNER } },
        },
      }),
      this.prisma.promotionRedemption.count({
        where: range ? { createdAt: range } : {},
      }),
      this.prisma.ownerSubscription.groupBy({
        by: ['planId'],
        where: { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
        _count: { _all: true },
      }),
    ])

    const uniqueBookers = bookingsPerCustomer.length
    const repeatBookers = bookingsPerCustomer.filter((c) => c._count._all > 1).length
    const repeatBookingRatePercent =
      uniqueBookers > 0 ? Number(((repeatBookers / uniqueBookers) * 100).toFixed(2)) : 0
    const bookingFrequencyPerCustomer =
      uniqueBookers > 0
        ? Number((confirmedOrDoneAgg._count._all / uniqueBookers).toFixed(2))
        : 0
    const cancellationRatePercent =
      totalBookings > 0 ? Number(((cancelledBookings / totalBookings) * 100).toFixed(2)) : 0
    const completionRatePercent =
      totalBookings > 0 ? Number(((completedBookings / totalBookings) * 100).toFixed(2)) : 0

    const planIds = ownersByPlanRaw.map((r) => r.planId)
    const plans = planIds.length
      ? await this.prisma.subscriptionPlan.findMany({
          where: { id: { in: planIds } },
          select: { id: true, code: true, name: true },
        })
      : []
    const planMap = new Map(plans.map((p) => [p.id, p]))

    return {
      bookings: {
        totalBookings,
        completedBookings,
        cancelledBookings,
        cancellationRatePercent,
        completionRatePercent,
        repeatBookingRatePercent,
        averageBookingValuePaise: Math.round(confirmedOrDoneAgg._avg.totalAmountPaise ?? 0),
        bookingFrequencyPerCustomer,
      },
      owners: {
        activeOwners: activeOwnersCount,
        averageBookingsPerOwner:
          activeOwnersCount > 0 ? Number((totalBookings / activeOwnersCount).toFixed(2)) : 0,
        promotionRedemptionsCount: totalPromotionsUsed,
        ownersByPlan: ownersByPlanRaw.map((row) => ({
          planId: row.planId,
          planCode: planMap.get(row.planId)?.code ?? 'UNKNOWN',
          planName: planMap.get(row.planId)?.name ?? 'Unknown Plan',
          activeOwnersCount: row._count._all,
        })),
      },
    }
  }

  /**
   * Authoritative revenue breakdown grounded strictly in Phase 5 financial tables
   * plus Phase 8 verified subscription & featured listing payments.
   */
  async getAdminRevenue(filter: GrowthDateFilter) {
    const range = buildDateRange(filter)
    const cityBookingFilter: Prisma.BookingWhereInput | undefined = filter.city
      ? { listing: { city: { equals: filter.city, mode: 'insensitive' } } }
      : undefined

    const [
      capturedPaymentsAgg,
      processedRefundsAgg,
      earningsAgg,
      pendingObligationsAgg,
      subscriptionRevAgg,
      featuredRevAgg,
      couponDiscountsAgg,
      ownerPromoDiscountsAgg,
    ] = await Promise.all([
      this.prisma.paymentRecord.aggregate({
        where: {
          attemptStatus: PaymentAttemptStatus.CAPTURED,
          ...(range ? { capturedAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.paymentRefund.aggregate({
        where: {
          status: RefundStatus.PROCESSED,
          ...(range ? { processedAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.ownerEarningsLedger.aggregate({
        where: {
          ...(range ? { createdAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: {
          commissionAmountPaise: true,
          netEarningsPaise: true,
          refundDeductionPaise: true,
        },
      }),
      this.prisma.paymentObligation.aggregate({
        where: {
          status: PaymentStatus.PAYMENT_DUE,
          ...(range ? { createdAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: { dueAmountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.subscriptionPayment.aggregate({
        where: {
          status: SubscriptionPaymentStatus.CAPTURED,
          ...(range ? { paidAt: range } : {}),
        },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.featuredListing.aggregate({
        where: {
          fundedBySubscriptionEntitlement: false,
          amountPaise: { gt: 0 },
          razorpayPaymentId: { not: null },
          status: {
            in: [
              FeaturedListingStatus.ACTIVE,
              FeaturedListingStatus.EXPIRED,
              FeaturedListingStatus.PAUSED,
              FeaturedListingStatus.TERMINATED,
            ],
          },
          ...(range ? { createdAt: range } : {}),
          ...(filter.city
            ? { listing: { city: { equals: filter.city, mode: 'insensitive' } } }
            : {}),
        },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.couponRedemption.aggregate({
        where: {
          status: { in: ['APPLIED', 'CONSUMED'] },
          ...(range ? { createdAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: { discountAppliedPaise: true },
        _count: { _all: true },
      }),
      this.prisma.promotionRedemption.aggregate({
        where: {
          status: 'APPLIED',
          ...(range ? { createdAt: range } : {}),
          ...(cityBookingFilter ? { booking: cityBookingFilter } : {}),
        },
        _sum: { discountAppliedPaise: true },
        _count: { _all: true },
      }),
    ])

    const capturedCustomerPaymentsPaise = capturedPaymentsAgg._sum.amountPaise ?? 0
    const processedRefundsPaise = processedRefundsAgg._sum.amountPaise ?? 0
    const refundAdjustedBookingVolumePaise = Math.max(
      0,
      capturedCustomerPaymentsPaise - processedRefundsPaise,
    )
    const platformCommissionRevenuePaise = earningsAgg._sum.commissionAmountPaise ?? 0
    const subscriptionRevenuePaise = subscriptionRevAgg._sum.amountPaise ?? 0
    const promotionFeaturedRevenuePaise = featuredRevAgg._sum.amountPaise ?? 0
    const totalPlatformRevenuePaise =
      platformCommissionRevenuePaise + subscriptionRevenuePaise + promotionFeaturedRevenuePaise

    return {
      capturedCustomerPaymentsPaise,
      capturedPaymentsCount: capturedPaymentsAgg._count._all,
      processedRefundsPaise,
      processedRefundsCount: processedRefundsAgg._count._all,
      refundAdjustedBookingVolumePaise,
      platformCommissionRevenuePaise,
      subscriptionRevenuePaise,
      subscriptionPaymentsCount: subscriptionRevAgg._count._all,
      promotionFeaturedRevenuePaise,
      paidFeaturedListingsCount: featuredRevAgg._count._all,
      totalPlatformRevenuePaise,
      ownerNetEarningsPaise: earningsAgg._sum.netEarningsPaise ?? 0,
      pendingPaymentObligationsPaise: pendingObligationsAgg._sum.dueAmountPaise ?? 0,
      pendingPaymentObligationsCount: pendingObligationsAgg._count._all,
      promotionalDiscountsGrantedPaise:
        (couponDiscountsAgg._sum.discountAppliedPaise ?? 0) +
        (ownerPromoDiscountsAgg._sum.discountAppliedPaise ?? 0),
      couponRedemptionsCount: couponDiscountsAgg._count._all,
      ownerPromotionRedemptionsCount: ownerPromoDiscountsAgg._count._all,
    }
  }

  async getAdminReferrals(filter: GrowthDateFilter) {
    const range = buildDateRange(filter)
    const where: Prisma.ReferralTransactionWhereInput = range ? { createdAt: range } : {}

    const [
      totalCodes,
      totalRegistrations,
      qualifiedCount,
      rewardedAgg,
      fraudFlaggedCount,
      reversedCount,
    ] = await Promise.all([
      this.prisma.referralCode.count(),
      this.prisma.referralTransaction.count({ where }),
      this.prisma.referralTransaction.count({
        where: { ...where, status: { in: [ReferralStatus.QUALIFIED, ReferralStatus.REWARDED] } },
      }),
      this.prisma.referralTransaction.aggregate({
        where: { ...where, status: ReferralStatus.REWARDED },
        _sum: { referrerRewardValue: true, referredRewardValue: true },
        _count: { _all: true },
      }),
      this.prisma.referralTransaction.count({
        where: { ...where, status: ReferralStatus.REJECTED_FRAUD },
      }),
      this.prisma.referralTransaction.count({
        where: { ...where, status: ReferralStatus.REVERSED },
      }),
    ])

    const conversionRatePercent =
      totalRegistrations > 0
        ? Number(((qualifiedCount / totalRegistrations) * 100).toFixed(2))
        : 0

    return {
      referralCodesIssued: totalCodes,
      referralRegistrations: totalRegistrations,
      qualifiedReferrals: qualifiedCount,
      rewardedReferrals: rewardedAgg._count._all,
      totalPointsIssued:
        (rewardedAgg._sum.referrerRewardValue ?? 0) +
        (rewardedAgg._sum.referredRewardValue ?? 0),
      referralConversionRatePercent: conversionRatePercent,
      fraudFlagsCount: fraudFlaggedCount,
      reversedReferralsCount: reversedCount,
    }
  }

  async getAdminSubscriptions(filter: GrowthDateFilter) {
    const range = buildDateRange(filter)

    const [
      activeCount,
      trialingCount,
      pastDueCount,
      cancelledInPeriod,
      newInPeriod,
      capturedPaymentsAgg,
      failedPaymentsCount,
      planGroups,
    ] = await Promise.all([
      this.prisma.ownerSubscription.count({ where: { status: SubscriptionStatus.ACTIVE } }),
      this.prisma.ownerSubscription.count({ where: { status: SubscriptionStatus.TRIALING } }),
      this.prisma.ownerSubscription.count({ where: { status: SubscriptionStatus.PAST_DUE } }),
      this.prisma.ownerSubscription.count({
        where: {
          status: SubscriptionStatus.CANCELLED,
          ...(range ? { cancelledAt: range } : {}),
        },
      }),
      this.prisma.ownerSubscription.count({
        where: range ? { createdAt: range } : {},
      }),
      this.prisma.subscriptionPayment.aggregate({
        where: {
          status: SubscriptionPaymentStatus.CAPTURED,
          ...(range ? { paidAt: range } : {}),
        },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      this.prisma.subscriptionPayment.count({
        where: {
          status: SubscriptionPaymentStatus.FAILED,
          ...(range ? { createdAt: range } : {}),
        },
      }),
      this.prisma.ownerSubscription.groupBy({
        by: ['planId'],
        where: { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING] } },
        _count: { _all: true },
      }),
    ])

    const planIds = planGroups.map((g) => g.planId)
    const plans = planIds.length
      ? await this.prisma.subscriptionPlan.findMany({
          where: { id: { in: planIds } },
          select: { id: true, code: true, name: true },
        })
      : []
    const planMap = new Map(plans.map((p) => [p.id, p]))

    return {
      activeSubscriptions: activeCount,
      trialingSubscriptions: trialingCount,
      pastDueSubscriptions: pastDueCount,
      newSubscriptions: newInPeriod,
      cancellations: cancelledInPeriod,
      successfulChargesCount: capturedPaymentsAgg._count._all,
      failedRenewalsCount: failedPaymentsCount,
      subscriptionRevenuePaise: capturedPaymentsAgg._sum.amountPaise ?? 0,
      planDistribution: planGroups.map((g) => ({
        planId: g.planId,
        planCode: planMap.get(g.planId)?.code ?? 'UNKNOWN',
        planName: planMap.get(g.planId)?.name ?? 'Unknown Plan',
        count: g._count._all,
      })),
    }
  }

  async getOwnerGrowthOverview(ownerId: string, filter: GrowthDateFilter) {
    const range = buildDateRange(filter)
    const [
      promotions,
      featuredListings,
      promoRedemptionsAgg,
      activeSub,
      ownerEarningsAgg,
    ] = await Promise.all([
      this.prisma.promotionCampaign.findMany({
        where: { ownerId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.featuredListing.findMany({
        where: { ownerId },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.promotionRedemption.aggregate({
        where: {
          campaign: { ownerId },
          status: 'APPLIED',
          ...(range ? { createdAt: range } : {}),
        },
        _sum: { discountAppliedPaise: true },
        _count: { _all: true },
      }),
      this.prisma.ownerSubscription.findFirst({
        where: {
          ownerId,
          status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIALING, SubscriptionStatus.PAST_DUE] },
        },
        include: { plan: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.ownerEarningsLedger.aggregate({
        where: {
          ownerId,
          ...(range ? { createdAt: range } : {}),
        },
        _sum: {
          grossAmountPaise: true,
          commissionAmountPaise: true,
          netEarningsPaise: true,
          refundDeductionPaise: true,
        },
      }),
    ])

    const totalImpressions = featuredListings.reduce((sum, fl) => sum + fl.impressionsCount, 0)
    const totalClicks = featuredListings.reduce((sum, fl) => sum + fl.clicksCount, 0)

    return {
      generatedAt: new Date().toISOString(),
      subscription: activeSub
        ? {
            planName: activeSub.plan.name,
            planCode: activeSub.plan.code,
            status: activeSub.status,
            currentPeriodEnd: activeSub.currentPeriodEnd.toISOString(),
          }
        : null,
      promotions: {
        totalCampaigns: promotions.length,
        activeCampaigns: promotions.filter((p) => p.status === 'ACTIVE').length,
        totalRedemptions: promoRedemptionsAgg._count._all,
        totalDiscountSponsoredPaise: promoRedemptionsAgg._sum.discountAppliedPaise ?? 0,
      },
      featuredListings: {
        totalPlacements: featuredListings.length,
        activePlacements: featuredListings.filter(
          (f) => f.status === FeaturedListingStatus.ACTIVE && f.endsAt > new Date(),
        ).length,
        totalImpressions,
        totalClicks,
        ctrPercent:
          totalImpressions > 0 ? Number(((totalClicks / totalImpressions) * 100).toFixed(2)) : 0,
      },
      financials: {
        grossCapturedPaise: ownerEarningsAgg._sum.grossAmountPaise ?? 0,
        commissionPaise: ownerEarningsAgg._sum.commissionAmountPaise ?? 0,
        refundDeductionsPaise: ownerEarningsAgg._sum.refundDeductionPaise ?? 0,
        netEarningsPaise: ownerEarningsAgg._sum.netEarningsPaise ?? 0,
      },
    }
  }
}
