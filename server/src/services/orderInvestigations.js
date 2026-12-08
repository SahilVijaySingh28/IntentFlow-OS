import Order from '../models/Order.js'
import { BUSINESS_TIMEZONE } from '../utils/dateRange.js'
import { hasAllPermissions } from '../constants/permissions.js'
import { customerActivityRead } from '../policies/customer.policy.js'
import {
  bounds, orderCriteria, productScope, customerScope, withStock, stockFilter, productDisplay, runAggregate, table,
} from './investigationAggregations.js'

function groupedRows(limit, sortBy, display, summary = {}) {
  return { $group: { _id: null, total: { $sum: 1 }, ...summary, rows: { $topN: { n: limit, sortBy, output: display } } } }
}

const groupCounts = (field, key, limit) => [
  { $group: { _id: field, count: { $sum: 1 } } },
  groupedRows(limit, { count: -1, _id: 1 }, { [key]: '$_id', count: '$count' }),
]

function associatedProducts(filters, limit) {
  return [
    { $unwind: '$scopedItems' },
    { $group: {
      _id: { order: '$_id', product: '$scopedItems.productId' }, quantity: { $sum: '$scopedItems.quantity' },
      productName: { $min: '$scopedItems.productName' }, sku: { $min: '$scopedItems.sku' },
    } },
    { $group: {
      _id: '$_id.product', quantity: { $sum: '$quantity' }, failedOrders: { $sum: 1 },
      productName: { $min: '$productName' }, sku: { $min: '$sku' },
    } },
    ...withStock, ...stockFilter(filters.stockStatus),
    groupedRows(limit, { failedOrders: -1, sku: 1, _id: 1 }, {
      ...Object.fromEntries(Object.entries(productDisplay).filter(([key]) => key !== '_id').map(([key, value]) => [key, value === 1 ? '$' + key : value])),
      failedOrders: '$failedOrders', failedItemQuantity: '$quantity',
    }, { reorderNeeded: { $sum: { $cond: [{ $in: ['$stockStatus', ['low_stock', 'out_of_stock']] }, 1, 0] } } }),
  ]
}

export async function analyzeOrderFailures({ investigationType, filters, limit }, scope, auth) {
  const range = bounds(scope)
  const criteria = orderCriteria(filters)
  const failed = { status: 'failed', ...(filters.failureCode ? { failureCode: filters.failureCode } : {}) }
  const productPermission = auth.permissions.includes('inventory:read')
  const customerPermission = hasAllPermissions(auth, customerActivityRead)
  const crossModule = investigationType === 'cross_module_investigation'
  const includeProducts = productPermission && (crossModule || ['inventory_related_failures', 'customer_failures'].includes(investigationType) || filters.productId || filters.category)
  const includeCustomers = customerPermission && (crossModule || investigationType === 'customer_failures' || filters.customerId || filters.city || filters.state || filters.customerStatus)
  const unit = new Date(scope.end) - new Date(scope.start) <= 31 * 86400000 ? 'day' : 'month'
  const failuresOnly = (pipeline) => [{ $match: { ...failed, orderDate: range } }, ...pipeline]
  const [result = {}] = await runAggregate(Order, [
    { $match: { ...criteria, $or: [{ orderDate: range },
      ...(includeCustomers && investigationType !== 'inventory_related_failures' ? [{ status: 'delivered', paymentStatus: 'paid', completedAt: range }] : [])] } },
    ...customerScope(filters), ...productScope(filters),
    { $set: { scopedItems: { $ifNull: ['$scopedItems', '$items'] } } },
    { $facet: {
      base: [{ $match: { orderDate: range } }, { $count: 'count' }],
      amount: failuresOnly([{ $group: { _id: null, count: { $sum: 1 }, attemptedValuePaise: { $sum: '$totalAmountPaise' } } }]),
      failureDistribution: failuresOnly(groupCounts({ $ifNull: ['$failureCode', 'UNKNOWN_ERROR'] }, 'failureCode', 10)),
      paymentMethods: failuresOnly(groupCounts('$paymentMethod', 'paymentMethod', 10)),
      failureTrend: failuresOnly([
        { $group: { _id: { $dateTrunc: { date: '$orderDate', unit, timezone: BUSINESS_TIMEZONE } }, count: { $sum: 1 } } },
        groupedRows(limit, { _id: -1 }, { bucket: { $dateToString: { date: '$_id', format: '%Y-%m-%d', timezone: BUSINESS_TIMEZONE } }, count: '$count' }),
      ]),
      failedOrders: failuresOnly([
        groupedRows(limit, { orderDate: -1, orderNumber: 1 }, {
          orderId: { $toString: '$_id' }, orderNumber: '$orderNumber', orderDate: { $dateToString: { date: '$orderDate' } },
          failureCode: { $ifNull: ['$failureCode', 'UNKNOWN_ERROR'] }, paymentMethod: '$paymentMethod', attemptedValuePaise: '$totalAmountPaise',
        }),
      ]),
      ...(includeProducts ? { associatedProducts: failuresOnly(associatedProducts(filters, limit)) } : {}),
      ...(includeCustomers ? { affectedCustomers: failuresOnly([
        { $group: { _id: '$customerId', failedOrders: { $sum: 1 }, attemptedValuePaise: { $sum: '$totalAmountPaise' } } },
        { $lookup: { from: 'customers', localField: '_id', foreignField: '_id',
          pipeline: [{ $project: { name: 1, city: 1, state: 1, customerCode: 1 } }], as: 'profile' } },
        { $set: { profile: { $first: '$profile' } } }, { $match: { 'profile._id': { $exists: true } } },
        groupedRows(limit, { failedOrders: -1, 'profile.customerCode': 1, _id: 1 }, {
          customerId: { $toString: '$_id' }, name: '$profile.name', customerCode: '$profile.customerCode',
          city: '$profile.city', state: '$profile.state', failedOrders: '$failedOrders', attemptedValuePaise: '$attemptedValuePaise',
        }),
      ]) } : {}),
      ...(includeCustomers && investigationType !== 'inventory_related_failures' ? { sales: [
        { $match: { status: 'delivered', paymentStatus: 'paid', completedAt: range } },
        { $group: { _id: null, realizedSalesPaise: { $sum: '$totalAmountPaise' }, realizedOrders: { $sum: 1 } } },
      ] } : {}),
    } },
  ])
  const totalOrders = result.base?.[0]?.count ?? 0
  const failedOrders = result.amount?.[0]?.count ?? 0
  return {
    summary: {
      totalOrders, failedOrders, failureRatePercent: totalOrders ? failedOrders / totalOrders * 100 : null,
      attemptedValuePaise: result.amount?.[0]?.attemptedValuePaise ?? 0,
      ...(includeProducts ? { associatedProducts: result.associatedProducts[0]?.total ?? 0, productsRequiringRestocking: result.associatedProducts[0]?.reorderNeeded ?? 0 } : {}),
      ...(includeCustomers ? { affectedCustomers: result.affectedCustomers[0]?.total ?? 0 } : {}),
      ...(result.sales ? { realizedSalesPaise: result.sales[0]?.realizedSalesPaise ?? 0, realizedOrders: result.sales[0]?.realizedOrders ?? 0 } : {}),
    },
    tables: ['failureDistribution', 'paymentMethods', 'failureTrend', 'failedOrders', 'associatedProducts', 'affectedCustomers']
      .filter((key) => result[key]).map((key) => table(key, result[key][0])),
    limitations: [
      'Failure rates use matching order attempts. A selected failure code narrows the numerator.',
      'Recorded failure codes and associated products describe observed order history.',
      ...(includeProducts ? ['Products may share an order. Recorded item quantities describe association, and current stock describes inventory at analysis time.'] : []),
      ...(result.sales ? ['Realized sales use qualifying completions for the same entity scope, independent of the selected failure code.'] : []),
    ],
  }
}
