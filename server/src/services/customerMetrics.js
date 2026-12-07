import mongoose from 'mongoose'
import Order from '../models/Order.js'
import { ORDER_STATUSES } from '../constants/businessStatuses.js'
import { buildDateRange } from '../utils/dateRange.js'

const HIGH_VALUE_PAISE = 1_000_000
const NEW_CUSTOMER_DAYS = 30
const successful = { status: 'delivered', paymentStatus: 'paid', completedAt: { $type: 'date' } }

export async function customerMetrics(customers, filters, referenceTime = new Date()) {
  const { range } = buildDateRange({ range: 'all_time', ...filters }, referenceTime)
  const period = { $gte: new Date(range.start), $lt: new Date(range.end) }
  const lifetimeEnd = new Date(buildDateRange({ range: 'all_time', ...(filters.asOf ? { asOf: filters.asOf } : {}) }, referenceTime).range.end)
  const ids = customers.map(({ id }) => new mongoose.Types.ObjectId(id))
  const topProducts = [
    { $match: { ...successful, completedAt: period } },
    { $unwind: '$items' },
    { $group: {
      _id: { customer: '$customerId', product: '$items.productId' },
      quantity: { $sum: '$items.quantity' }, name: { $min: '$items.productName' }, sku: { $min: '$items.sku' },
    } },
    { $group: {
      _id: '$_id.customer',
      products: { $topN: { n: 5, sortBy: { quantity: -1, sku: 1, '_id.product': 1 }, output: { productId: '$_id.product', name: '$name', sku: '$sku', quantity: '$quantity' } } },
    } },
  ]
  const [summary] = await Order.aggregate([
    { $match: { customerId: { $in: ids } } },
    { $facet: {
      attempts: [
        { $match: { orderDate: period } },
        { $group: {
          _id: { customer: '$customerId', status: '$status' }, count: { $sum: 1 },
          attemptedValuePaise: { $sum: '$totalAmountPaise' },
          first: { $min: '$orderDate' }, last: { $max: '$orderDate' },
        } },
      ],
      sales: [
        { $match: { ...successful, completedAt: period } },
        { $group: { _id: '$customerId', realizedSalesPaise: { $sum: '$totalAmountPaise' }, count: { $sum: 1 } } },
      ],
      history: [
        { $match: { orderDate: { $lt: lifetimeEnd } } },
        { $group: {
          _id: '$customerId', count: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        } },
      ],
      historicalSales: [
        { $match: { ...successful, completedAt: { $type: 'date', $lt: lifetimeEnd } } },
        { $group: { _id: '$customerId', count: { $sum: 1 }, realizedSalesPaise: { $sum: '$totalAmountPaise' } } },
      ],
      products: topProducts,
    } },
  ])
  const indexed = Object.fromEntries(['sales', 'history', 'historicalSales', 'products'].map((key) => [
    key, new Map((summary?.[key] || []).map((row) => [String(row._id), row])),
  ]))
  const ordersByCustomer = Map.groupBy(summary?.attempts || [], (row) => String(row._id.customer))
  const records = customers.map((customer) => {
    const statusDistribution = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]))
    let totalOrders = 0
    let attemptedValuePaise = 0
    let firstOrderDate = null
    let lastOrderDate = null
    for (const row of ordersByCustomer.get(customer.id) || []) {
      statusDistribution[row._id.status] = row.count
      totalOrders += row.count
      attemptedValuePaise += row.attemptedValuePaise
      if (!firstOrderDate || row.first < firstOrderDate) firstOrderDate = row.first
      if (!lastOrderDate || row.last > lastOrderDate) lastOrderDate = row.last
    }
    const sales = indexed.sales.get(customer.id)
    const history = indexed.history.get(customer.id)
    const historicalSales = indexed.historicalSales.get(customer.id)
    const daysSince = (lifetimeEnd - new Date(customer.customerSince)) / 86400000
    return {
      customer, totalOrders, deliveredOrders: statusDistribution.delivered,
      failedOrders: statusDistribution.failed, cancelledOrders: statusDistribution.cancelled,
      firstOrderDate, lastOrderDate, attemptedValuePaise,
      realizedSalesPaise: sales?.realizedSalesPaise ?? 0,
      realizedOrders: sales?.count ?? 0,
      averageRealizedOrderValuePaise: sales?.count ? Math.round(sales.realizedSalesPaise / sales.count) : null,
      topProducts: (indexed.products.get(customer.id)?.products || []).map((product) => ({ ...product, productId: String(product.productId) })),
      statusDistribution,
      segments: {
        newCustomer: daysSince >= 0 && daysSince <= NEW_CUSTOMER_DAYS,
        returningCustomer: (historicalSales?.count ?? 0) >= 2,
        highValueCustomer: (historicalSales?.realizedSalesPaise ?? 0) >= HIGH_VALUE_PAISE,
        inactiveAccount: customer.status === 'inactive',
        failedOrderHistory: Boolean(history?.failed),
        noRecordedOrders: !history?.count,
      },
    }
  })
  return { range, records }
}
