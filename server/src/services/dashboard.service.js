import { buildDateRange } from '../utils/dateRange.js'
import {
  getSalesSummary,
  getSalesTrend,
  getOrderSummary,
  getOrderStatusDistribution,
  getPaymentStatusDistribution,
  getFailureAnalysis,
  getInventorySummary,
  getTopProducts,
  getCustomerSummary,
  getRecentOrders,
} from './analytics.service.js'

export async function getDashboardOverview(query, authContext, referenceTime = new Date()) {
  const { range, comparisonRange } = buildDateRange(query, referenceTime)
  const [sales, trend, orders, statusDistribution, paymentDistribution, failures, inventory, topProducts, customers, recentOrders] = await Promise.all([
    getSalesSummary(range, comparisonRange, authContext),
    getSalesTrend(range, authContext),
    getOrderSummary(range, comparisonRange, authContext),
    getOrderStatusDistribution(range, authContext),
    getPaymentStatusDistribution(range, authContext),
    getFailureAnalysis(range, comparisonRange, authContext),
    getInventorySummary(authContext),
    getTopProducts(range, authContext),
    getCustomerSummary(range, authContext),
    getRecentOrders(range, authContext),
  ])

  const omittedSections = []
  if (!sales) omittedSections.push('sales')
  if (!orders) omittedSections.push('orders')
  if (!inventory) omittedSections.push('inventory')
  if (!customers) omittedSections.push('customers')

  return {
    range,
    comparisonRange,
    generatedAt: referenceTime.toISOString(),
    summary: { sales, orders, customers, inventory: inventory ? { activeProductCount: inventory.activeProductCount, healthyStockCount: inventory.healthyStockCount, lowStockCount: inventory.lowStockCount, outOfStockCount: inventory.outOfStockCount, reorderNeededCount: inventory.reorderNeededCount, snapshot: true } : null },
    salesTrend: trend || [],
    orderStatusDistribution: statusDistribution || [],
    paymentStatusDistribution: paymentDistribution || [],
    failureAnalysis: failures,
    topProducts: topProducts || [],
    inventory,
    lowStockProducts: inventory?.products || [],
    recentOrders: recentOrders || [],
    omittedSections,
  }
}
