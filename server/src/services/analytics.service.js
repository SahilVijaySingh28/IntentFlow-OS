import Order from '../models/Order.js'
import { getInventoryHealth } from './product.service.js'
import Customer from '../models/Customer.js'
import { ORDER_STATUSES, PAYMENT_STATUSES, FAILURE_CODES } from '../constants/businessStatuses.js'
import { percentageChange, BUSINESS_TIMEZONE } from '../utils/dateRange.js'
import { hasPermission } from '../constants/permissions.js'

const aggregateDeadline = { maxTimeMS: 12000 }

function dateRangeFilter(field, range) {
  return { [field]: { $gte: new Date(range.start), $lt: new Date(range.end) } }
}

function aggregateArray(rows, key = '_id') {
  return rows.reduce((map, row) => ({ ...map, [String(row[key])]: row.count }), {})
}

export function compareValues(current, previous) {
  const absoluteChange = current - previous
  return {
    current,
    previous,
    absoluteChange,
    percentageChange: percentageChange(current, previous),
    comparisonDirection: absoluteChange > 0 ? 'increase' : absoluteChange < 0 ? 'decrease' : 'unchanged',
    availability: 'available',
  }
}

export async function getSalesSummary(range, comparisonRange, authContext) {
  if (!hasPermission(authContext, 'analytics:read') || !hasPermission(authContext, 'orders:read')) return null
  const realizedFilter = { status: 'delivered', paymentStatus: 'paid', ...dateRangeFilter('completedAt', range) }
  const currentPromise = Order.aggregate([
    { $match: realizedFilter },
    { $group: { _id: null, sales: { $sum: '$totalAmountPaise' }, count: { $sum: 1 } } },
  ]).option(aggregateDeadline)
  const previousPromise = comparisonRange ? Order.aggregate([
    { $match: { status: 'delivered', paymentStatus: 'paid', ...dateRangeFilter('completedAt', comparisonRange) } },
    { $group: { _id: null, sales: { $sum: '$totalAmountPaise' }, count: { $sum: 1 } } },
  ]).option(aggregateDeadline) : Promise.resolve([])
  const grossPromise = Order.aggregate([
    { $match: { paymentStatus: 'paid', ...dateRangeFilter('orderDate', range) } },
    { $group: { _id: null, sales: { $sum: '$totalAmountPaise' }, count: { $sum: 1 } } },
  ]).option(aggregateDeadline)
  const [current, previous, gross] = await Promise.all([currentPromise, previousPromise, grossPromise])
  const currentSales = current[0]?.sales || 0
  const currentCount = current[0]?.count || 0
  const previousSales = previous[0]?.sales || 0
  const grossSales = gross[0]?.sales || 0
  const comparison = comparisonRange ? compareValues(currentSales, previousSales) : { current: currentSales, previous: null, absoluteChange: null, percentageChange: null, comparisonDirection: 'unavailable', availability: 'unavailable' }
  return {
    realizedSalesPaise: currentSales,
    deliveredPaidOrderCount: currentCount,
    averageDeliveredPaidOrderValuePaise: currentCount ? Math.round(currentSales / currentCount) : 0,
    grossPaidOrderValuePaise: grossSales,
    grossPaidOrderCount: gross[0]?.count || 0,
    recognitionDateField: 'completedAt',
    includes: 'Delivered + paid orders; totalAmountPaise includes subtotal, tax, shipping minus discount',
    excludes: 'failed, cancelled, refunded, unpaid and undelivered orders',
    comparison,
  }
}

export async function getSalesTrend(range, authContext) {
  if (!hasPermission(authContext, 'analytics:read') || !hasPermission(authContext, 'orders:read')) return null
  const days = (new Date(range.end) - new Date(range.start)) / 86400000
  const unit = days <= 31 ? 'day' : days <= 100 ? 'week' : 'month'
  const rows = await Order.aggregate([
    { $match: { status: 'delivered', paymentStatus: 'paid', ...dateRangeFilter('completedAt', range) } },
    { $group: { _id: { $dateTrunc: { date: '$completedAt', unit, timezone: BUSINESS_TIMEZONE } }, salesPaise: { $sum: '$totalAmountPaise' }, orderCount: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ])
  const result = rows.map((row) => ({ bucketStart: row._id.toISOString(), salesPaise: row.salesPaise, orderCount: row.orderCount }))
  return result
}

export async function getOrderSummary(range, comparisonRange, authContext) {
  if (!hasPermission(authContext, 'orders:read')) return null
  const [currentRows, previousRows] = await Promise.all([
    Order.aggregate([{ $match: dateRangeFilter('orderDate', range) }, { $group: { _id: '$status', count: { $sum: 1 } } }]).option(aggregateDeadline),
    comparisonRange ? Order.aggregate([{ $match: dateRangeFilter('orderDate', comparisonRange) }, { $group: { _id: '$status', count: { $sum: 1 } } }]).option(aggregateDeadline) : Promise.resolve([]),
  ])
  const counts = aggregateArray(currentRows)
  const previousCounts = aggregateArray(previousRows)
  const total = currentRows.reduce((sum, row) => sum + row.count, 0)
  const previousTotal = previousRows.reduce((sum, row) => sum + row.count, 0)
  const statuses = Object.fromEntries(ORDER_STATUSES.map((status) => [status, counts[status] || 0]))
  const failed = statuses.failed
  return {
    total,
    statuses,
    failedOrderRatePercent: total ? (failed / total) * 100 : null,
    comparison: comparisonRange ? compareValues(total, previousTotal) : { availability: 'unavailable', percentageChange: null },
  }
}

export async function getOrderStatusDistribution(range, authContext) {
  if (!hasPermission(authContext, 'orders:read')) return null
  const rows = await Order.aggregate([
    { $match: dateRangeFilter('orderDate', range) },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ])
  const counts = aggregateArray(rows)
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return ORDER_STATUSES.map((status) => ({ status, count: counts[status] || 0, percentage: total ? ((counts[status] || 0) / total) * 100 : 0 }))
}

export async function getPaymentStatusDistribution(range, authContext) {
  if (!hasPermission(authContext, 'orders:read') || !hasPermission(authContext, 'analytics:read')) return null
  const rows = await Order.aggregate([
    { $match: dateRangeFilter('orderDate', range) },
    { $group: { _id: '$paymentStatus', count: { $sum: 1 } } },
  ])
  const counts = aggregateArray(rows)
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return PAYMENT_STATUSES.map((status) => ({ status, count: counts[status] || 0, percentage: total ? ((counts[status] || 0) / total) * 100 : 0 }))
}

export async function getFailureAnalysis(range, comparisonRange, authContext, failureCode) {
  if (!hasPermission(authContext, 'orders:read')) return null
  const failureFilter = failureCode ? { status: 'failed', failureCode } : { status: 'failed' }
  const [rows, previousCountRows, previousTotals, totals] = await Promise.all([
    Order.aggregate([{ $match: { ...failureFilter, ...dateRangeFilter('orderDate', range) } }, { $group: { _id: '$failureCode', count: { $sum: 1 }, attemptedValuePaise: { $sum: '$totalAmountPaise' } } }, { $sort: { count: -1, _id: 1 } }]),
    comparisonRange ? Order.countDocuments({ ...failureFilter, ...dateRangeFilter('orderDate', comparisonRange) }) : Promise.resolve(null),
    comparisonRange ? Order.aggregate([{ $match: dateRangeFilter('orderDate', comparisonRange) }, { $group: { _id: null, total: { $sum: 1 } } }]) : Promise.resolve([]),
    Order.aggregate([{ $match: dateRangeFilter('orderDate', range) }, { $group: { _id: null, total: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } } } }]),
  ])
  const totalFailed = rows.reduce((sum, row) => sum + row.count, 0)
  const totalOrders = totals[0]?.total || 0
  const attemptedValue = rows.reduce((sum, row) => sum + (row.attemptedValuePaise || 0), 0)
  const highest = rows.length ? Math.max(...rows.map((row) => row.count)) : 0
  const codes = rows.map((row) => ({ code: row._id || 'UNKNOWN_ERROR', count: row.count, percentage: totalFailed ? (row.count / totalFailed) * 100 : 0, attemptedValuePaise: row.attemptedValuePaise || 0 }))
  const previousTotalOrders = previousTotals[0]?.total || 0
  const previousFailedRate = previousCountRows !== null && previousTotalOrders ? (previousCountRows / previousTotalOrders) * 100 : null
  return {
    totalFailed,
    totalOrders,
    failedOrderRatePercent: totalOrders ? (totalFailed / totalOrders) * 100 : null,
    previousFailedCount: previousCountRows,
    previousFailedOrderRatePercent: previousFailedRate,
    codes,
    mostFrequent: highest ? rows.filter((row) => row.count === highest).map((row) => row._id || 'UNKNOWN_ERROR') : [],
    attemptedOrderValuePaise: attemptedValue,
  }
}

export async function getInventorySummary(authContext) {
  if (!hasPermission(authContext, 'inventory:read')) return null
  return getInventoryHealth(authContext, { includeAttention: true })
}

export async function getTopProducts(range, authContext) {
  if (!hasPermission(authContext, 'analytics:read') || !hasPermission(authContext, 'orders:read')) return null
  const rows = await Order.aggregate([
    { $match: { status: 'delivered', paymentStatus: 'paid', ...dateRangeFilter('completedAt', range) } },
    { $unwind: '$items' },
    { $group: { _id: '$items.productId', productName: { $first: '$items.productName' }, sku: { $first: '$items.sku' }, unitsSold: { $sum: '$items.quantity' }, merchandiseSalesPaise: { $sum: '$items.lineTotalPaise' } } },
    { $sort: { merchandiseSalesPaise: -1, unitsSold: -1, sku: 1 } },
    { $limit: 10 },
  ])
  return rows.map((row) => ({ productId: String(row._id), productName: row.productName, sku: row.sku, unitsSold: row.unitsSold, merchandiseSalesPaise: row.merchandiseSalesPaise }))
}

export async function getCustomerSummary(range, authContext) {
  if (!hasPermission(authContext, 'customers:read')) return null
  const [population, orderCounts] = await Promise.all([
    Customer.aggregate([{ $facet: {
      active: [{ $match: { status: 'active' } }, { $count: 'count' }],
      new: [{ $match: dateRangeFilter('customerSince', range) }, { $count: 'count' }],
    } }]),
    hasPermission(authContext, 'orders:read') ? Order.aggregate([{ $facet: {
      ordered: [{ $match: dateRangeFilter('orderDate', range) }, { $group: { _id: '$customerId' } }, { $count: 'count' }],
      returning: [
        { $match: { status: 'delivered', paymentStatus: 'paid', ...dateRangeFilter('completedAt', range) } },
        { $group: { _id: '$customerId', orders: { $sum: 1 } } }, { $match: { orders: { $gte: 2 } } }, { $count: 'count' },
      ],
    } }]) : null,
  ])
  return {
    permittedActiveCustomerCount: population[0]?.active[0]?.count ?? 0,
    newCustomers: population[0]?.new[0]?.count ?? 0,
    uniqueCustomersWithOrders: orderCounts ? orderCounts[0]?.ordered[0]?.count ?? 0 : null,
    returningCustomersInPeriod: orderCounts ? orderCounts[0]?.returning[0]?.count ?? 0 : null,
    sensitiveFields: hasPermission(authContext, 'customers:read_sensitive'),
  }
}

export async function getRecentOrders(range, authContext) {
  if (!hasPermission(authContext, 'orders:read')) return null
  const orders = await Order.find(dateRangeFilter('orderDate', range))
    .select('orderNumber customerId orderDate totalAmountPaise status paymentStatus')
    .populate({ path: 'customerId', select: 'name', options: { lean: true } })
    .sort({ orderDate: -1, orderNumber: 1 })
    .limit(8)
    .lean()
  return orders.map((order) => ({
    orderNumber: order.orderNumber,
    customerName: hasPermission(authContext, 'customers:read') ? (order.customerId?.name || null) : null,
    orderDate: order.orderDate,
    totalAmountPaise: order.totalAmountPaise,
    status: order.status,
    paymentStatus: order.paymentStatus,
  }))
}
