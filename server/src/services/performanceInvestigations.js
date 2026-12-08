import Order from '../models/Order.js'
import { buildDateRange, percentageChange } from '../utils/dateRange.js'
import { getOrderSummary, getSalesSummary } from './analytics.service.js'
import { bounds, realized, productScope, runAggregate, withStock, stockFilter, productDisplay, table } from './investigationAggregations.js'

export async function analyzeProductPerformance({ filters, limit }, scope) {
  const range = bounds(scope)
  const [result = {}] = await runAggregate(Order, [
    { $match: { ...(filters.paymentStatus ? { paymentStatus: filters.paymentStatus } : {}),
      ...(filters.paymentMethod ? { paymentMethod: filters.paymentMethod } : {}),
      $or: [realized(scope), { status: 'failed', orderDate: range }] } },
    ...productScope(filters),
    { $set: { scopedItems: { $ifNull: ['$scopedItems', '$items'] } } },
    { $unwind: '$scopedItems' },
    { $group: {
      _id: { product: '$scopedItems.productId', order: '$_id' },
      units: { $sum: '$scopedItems.quantity' }, merchandise: { $sum: '$scopedItems.lineTotalPaise' },
      status: { $first: '$status' }, productName: { $min: '$scopedItems.productName' }, sku: { $min: '$scopedItems.sku' },
    } },
    { $group: {
      _id: '$_id.product', productName: { $min: '$productName' }, sku: { $min: '$sku' },
      realizedOrders: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] } },
      failedOrders: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
      unitsSold: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, '$units', 0] } },
      merchandiseSalesPaise: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, '$merchandise', 0] } },
    } },
    ...withStock, ...stockFilter(filters.stockStatus),
    { $project: {
      ...productDisplay, _id: 1, realizedOrders: 1, failedOrders: 1, unitsSold: 1, merchandiseSalesPaise: 1,
      averageHistoricalUnitPricePaise: { $cond: [
        { $gt: ['$unitsSold', 0] }, { $round: [{ $divide: ['$merchandiseSalesPaise', '$unitsSold'] }, 0] }, null,
      ] },
    } },
    { $facet: {
      summary: [{ $group: { _id: null, total: { $sum: 1 }, unitsSold: { $sum: '$unitsSold' }, merchandiseSalesPaise: { $sum: '$merchandiseSalesPaise' } } }],
      rows: [{ $sort: { [filters.rankBy]: filters.rankDirection === 'asc' ? 1 : -1, sku: 1, _id: 1 } }, { $limit: limit }, { $unset: '_id' }],
    } },
  ])
  const { total = 0, unitsSold = 0, merchandiseSalesPaise = 0 } = result.summary?.[0] || {}
  return {
    summary: { matchingProducts: total, unitsSold, merchandiseSalesPaise },
    tables: [table('productPerformance', { total, rows: result.rows })],
    limitations: [
      'Merchandise sales use stored item totals in delivered and paid orders recognized at completion.',
      'Stock and reorder levels reflect the current product records. Cost and margin data are excluded.',
    ],
  }
}

export async function compareBusinessPeriods({ filters, limit }, scope, auth, referenceTime) {
  const previous = filters.previous ? buildDateRange(filters.previous, referenceTime).range : buildDateRange(filters, referenceTime).comparisonRange
  async function metrics(range) {
    const [sales, orders, [population = {}], [performance = {}]] = await Promise.all([
      getSalesSummary(range, null, auth), getOrderSummary(range, null, auth),
      runAggregate(Order, [
        { $match: realized(range) },
        { $group: { _id: '$customerId', units: { $sum: { $sum: '$items.quantity' } } } },
        { $group: { _id: null, purchasingCustomers: { $sum: 1 }, unitsSold: { $sum: '$units' } } },
      ]),
      runAggregate(Order, [
        { $match: realized(range) }, { $unwind: '$items' },
        { $group: { _id: '$items.productId', merchandiseSalesPaise: { $sum: '$items.lineTotalPaise' },
          unitsSold: { $sum: '$items.quantity' }, productName: { $min: '$items.productName' }, sku: { $min: '$items.sku' } } },
        { $facet: { count: [{ $count: 'total' }], rows: [
          { $sort: { merchandiseSalesPaise: -1, _id: 1 } }, { $limit: limit },
          { $project: { _id: 0, productId: { $toString: '$_id' }, productName: 1, sku: 1, merchandiseSalesPaise: 1, unitsSold: 1 } },
        ] } },
      ]),
    ])
    return { values: {
      realizedSalesPaise: sales.realizedSalesPaise, totalOrders: orders.total, deliveredOrders: orders.statuses.delivered,
      failedOrders: orders.statuses.failed, failureRatePercent: orders.failedOrderRatePercent,
      unitsSold: population.unitsSold ?? 0, purchasingCustomers: population.purchasingCustomers ?? 0,
    }, performance, reported: Boolean(orders.total || sales.deliveredPaidOrderCount) }
  }
  const [current, baseline] = await Promise.all([metrics(scope), metrics(previous)])
  const comparisons = Object.keys(current.values).map((metric) => {
    const a = current.values[metric], b = baseline.values[metric]
    const available = current.reported && baseline.reported && a !== null && b !== null
    return {
      metric, current: a, previous: b, change: available ? a - b : null,
      changeUnit: metric === 'failureRatePercent' ? 'percentagePoints' : 'metricUnits',
      percentageChange: available && metric !== 'failureRatePercent' ? percentageChange(a, b) : null,
    }
  })
  return {
    summary: { ...current.values, currentHasOrdersOrSales: Number(current.reported), previousHasOrdersOrSales: Number(baseline.reported) },
    tables: [
      table('periods', { total: 2, rows: [{ period: 'current', label: scope.label, start: scope.start, endExclusive: scope.end },
        { period: 'previous', label: previous.label, start: previous.start, endExclusive: previous.end }] }),
      table('periodComparison', { total: comparisons.length, rows: comparisons }),
      table('currentPeriodProducts', { total: current.performance.count?.[0]?.total, rows: current.performance.rows }),
      table('previousPeriodProducts', { total: baseline.performance.count?.[0]?.total, rows: baseline.performance.rows }),
    ],
    limitations: [
      'Order volume and failure rates use order attempts. Sales and units use delivered and paid orders at completion.',
      'The failure rate change uses percentage points. Differences are unavailable when either period has no recorded orders or completions.',
      'Period metrics use separate reads and may reflect concurrent changes.',
    ],
  }
}
