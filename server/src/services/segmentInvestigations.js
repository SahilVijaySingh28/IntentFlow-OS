import Customer from '../models/Customer.js'
import { bounds, customerCriteria, orderCriteria, productScope, realized, runAggregate, table } from './investigationAggregations.js'
import { customerSegments } from '../validators/investigation.validators.js'

function historicalCounts(scope, filters) {
  const end = new Date(scope.end)
  const recent = { $gte: new Date(end.getTime() - filters.inactivityDays * 86400000), $lt: end }
  const orderDate = bounds(scope)
  const { status, ...criteria } = orderCriteria(filters)
  const match = { ...criteria, $or: [
    { orderDate: { $lt: end }, ...(status ? { status } : {}) },
    realized(scope),
    { status: 'delivered', paymentStatus: 'paid', completedAt: recent },
  ] }
  return [
    { $match: match }, ...productScope(filters),
    { $facet: {
      attempts: [
        { $match: { orderDate, ...(status ? { status } : {}) } },
        { $group: { _id: null, orders: { $sum: 1 }, deliveredOrders: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] } },
          firstOrderDate: { $min: '$orderDate' }, lastOrderDate: { $max: '$orderDate' } } },
      ],
      failed: [
        { $match: { orderDate, status: 'failed', ...(filters.failureCode ? { failureCode: filters.failureCode } : {}) } },
        ...(status && status !== 'failed' ? [{ $limit: 1 }, { $match: { status } }] : []),
        { $count: 'count' },
      ],
      lifetime: [{ $match: { orderDate: { $lt: end } } }, { $limit: 1 }, { $count: 'count' }],
      sales: [
        { $match: realized(scope) },
        { $group: { _id: null, realizedSalesPaise: { $sum: '$totalAmountPaise' }, realizedOrders: { $sum: 1 } } },
      ],
      recent: [{ $match: { status: 'delivered', paymentStatus: 'paid', completedAt: recent } }, { $limit: 1 }, { $count: 'count' }],
      products: [
        { $match: realized(scope) }, { $set: { scopedItems: { $ifNull: ['$scopedItems', '$items'] } } }, { $unwind: '$scopedItems' },
        { $group: { _id: '$scopedItems.productId', name: { $min: '$scopedItems.productName' }, units: { $sum: '$scopedItems.quantity' } } },
        { $sort: { units: -1, _id: 1 } }, { $limit: 3 }, { $project: { _id: 0, name: 1 } },
      ],
    } },
  ]
}

const metric = (path) => ({ $ifNull: [{ $first: '$activity.' + path }, 0] })
export async function getCustomerSegments({ filters, limit }, scope) {
  const interval = bounds(scope)
  const segmentConditions = {
    newCustomers: { $and: [{ $gte: ['$customerSince', interval.$gte] }, { $lt: ['$customerSince', interval.$lt] }] },
    returningCustomers: { $gte: ['$realizedOrders', 2] },
    highValueCustomers: { $gte: ['$realizedSalesPaise', filters.highValuePaise] },
    inactivePurchasers: { $and: [{ $eq: ['$recentPurchases', 0] }, { $lt: ['$customerSince', interval.$lt] }] },
    failedOrderHistory: { $gt: ['$failedOrders', 0] },
    noRecordedOrders: { $eq: ['$historicalOrders', 0] },
  }
  const [result = {}] = await runAggregate(Customer, [
    { $match: { ...customerCriteria(filters), customerSince: { $lt: interval.$lt } } },
    { $project: { name: 1, customerCode: 1, city: 1, state: 1, customerSince: 1, status: 1 } },
    { $lookup: { from: 'orders', localField: '_id', foreignField: 'customerId', pipeline: historicalCounts(scope, filters), as: 'activity' } },
    { $set: { activity: { $first: '$activity' } } },
    { $set: {
      totalOrders: metric('attempts.orders'), deliveredOrders: metric('attempts.deliveredOrders'), failedOrders: metric('failed.count'),
      historicalOrders: metric('lifetime.count'), realizedOrders: metric('sales.realizedOrders'),
      realizedSalesPaise: metric('sales.realizedSalesPaise'), recentPurchases: metric('recent.count'),
    } },
    { $set: { segments: segmentConditions } },
    { $facet: {
      counts: [{ $group: {
        _id: null, matchingCustomers: { $sum: 1 },
        customersWithOrders: { $sum: { $cond: [{ $gt: ['$totalOrders', 0] }, 1, 0] } },
        ...Object.fromEntries(customerSegments.map((key) => [key, { $sum: { $cond: ['$segments.' + key, 1, 0] } }])),
      } }],
      details: [
        ...(filters.segment ? [{ $match: { ['segments.' + filters.segment]: true } }] : []),
        { $group: { _id: null, total: { $sum: 1 }, rows: { $topN: {
          n: limit, sortBy: { realizedSalesPaise: -1, customerCode: 1, _id: 1 }, output: {
              customerId: { $toString: '$_id' }, name: '$name', customerCode: '$customerCode', city: '$city', state: '$state', accountStatus: '$status',
              totalOrders: '$totalOrders', deliveredOrders: '$deliveredOrders', failedOrders: '$failedOrders', realizedOrders: '$realizedOrders',
              realizedSalesPaise: '$realizedSalesPaise', segments: '$segments',
              averageRealizedOrderValuePaise: { $cond: [{ $gt: ['$realizedOrders', 0] }, { $round: [{ $divide: ['$realizedSalesPaise', '$realizedOrders'] }, 0] }, null] },
              firstOrderDate: { $dateToString: { date: { $first: '$activity.attempts.firstOrderDate' } } },
              lastOrderDate: { $dateToString: { date: { $first: '$activity.attempts.lastOrderDate' } } },
              topProducts: '$activity.products.name',
          },
        } } } },
      ],
    } },
  ])
  const { _id: _group, ...counts } = result.counts?.[0] || {}
  const summary = { matchingCustomers: 0, customersWithOrders: 0, ...Object.fromEntries(customerSegments.map((key) => [key, 0])), ...counts }
  const details = result.details?.[0]
  return {
    summary,
    tables: [table('customerSegments', { total: customerSegments.length, rows: customerSegments.map((segment) => ({ segment, count: summary[segment] })) }),
      table('customerPerformance', details)],
    limitations: [
      'Segments are overlapping. Account status is independent of purchasing activity.',
      'New customers joined during the period. Returning customers have at least two qualifying completions in the period.',
      'High value means at least INR ' + filters.highValuePaise / 100 + ' realized in the period.',
      'Inactive purchasing means no qualifying purchase in the ' + filters.inactivityDays + ' days ending at the period end. No recorded orders means no matching attempts through that end.',
      'Failed-order history counts matching failures in the selected period. Sales use delivered and paid completions independently of order-attempt status and failure-code filters.',
    ],
  }
}
