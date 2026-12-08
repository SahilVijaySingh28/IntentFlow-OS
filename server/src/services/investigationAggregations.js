import mongoose from 'mongoose'

export const objectId = (value) => new mongoose.Types.ObjectId(value)
export const bounds = ({ start, end }) => ({ $gte: new Date(start), $lt: new Date(end) })
export const realized = ({ start, end }) => ({ status: 'delivered', paymentStatus: 'paid', completedAt: bounds({ start, end }) })
export const runAggregate = (model, pipeline) => model.aggregate(pipeline).option({ maxTimeMS: 12000, allowDiskUse: true })
const exact = (value) => new RegExp('^' + value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i')

export function orderCriteria(filters) {
  return Object.fromEntries([
    ['status', filters.status], ['paymentStatus', filters.paymentStatus], ['paymentMethod', filters.paymentMethod],
    ['customerId', filters.customerId && objectId(filters.customerId)],
    ['items.productId', filters.productId && objectId(filters.productId)],
    ['totalAmountPaise', filters.minAmountPaise !== undefined || filters.maxAmountPaise !== undefined ? {
      ...(filters.minAmountPaise !== undefined ? { $gte: filters.minAmountPaise } : {}),
      ...(filters.maxAmountPaise !== undefined ? { $lte: filters.maxAmountPaise } : {}),
    } : undefined],
  ].filter(([, value]) => value !== undefined))
}

export function customerCriteria(filters) {
  return {
    ...(filters.customerId ? { _id: objectId(filters.customerId) } : {}),
    ...(filters.city ? { city: exact(filters.city) } : {}), ...(filters.state ? { state: exact(filters.state) } : {}),
    ...(filters.customerStatus ? { status: filters.customerStatus } : {}),
  }
}

export function productCriteria(filters) {
  return {
    ...(filters.productId ? { _id: objectId(filters.productId) } : {}),
    ...(filters.category ? { category: exact(filters.category) } : {}),
    ...(filters.productStatus ? { status: filters.productStatus } : {}),
  }
}

export function productScope(filters) {
  if (!filters.category && !filters.productStatus && !filters.productId) return []
  return [
    { $lookup: { from: 'products', localField: 'items.productId', foreignField: '_id',
      pipeline: [{ $match: productCriteria(filters) }, { $project: { _id: 1 } }], as: 'matchingProducts' } },
    { $match: { 'matchingProducts.0': { $exists: true } } },
    { $set: { scopedItems: { $filter: { input: '$items', cond: { $in: ['$$this.productId', '$matchingProducts._id'] } } } } },
  ]
}

export function customerScope(filters) {
  if (!filters.city && !filters.state && !filters.customerStatus) return []
  return [
    { $lookup: { from: 'customers', localField: 'customerId', foreignField: '_id',
      pipeline: [{ $match: customerCriteria(filters) }, { $project: { _id: 1 } }], as: 'matchingCustomer' } },
    { $match: { 'matchingCustomer.0': { $exists: true } } },
  ]
}

export const withStock = [
  { $lookup: { from: 'products', localField: '_id', foreignField: '_id', pipeline: [
    { $project: { name: 1, sku: 1, stock: 1, reorderLevel: 1, category: 1, status: 1 } },
  ], as: 'profile' } },
  { $set: { profile: { $first: '$profile' } } },
  { $set: {
    stock: { $ifNull: ['$profile.stock', null] }, reorderLevel: { $ifNull: ['$profile.reorderLevel', null] },
    stockStatus: { $switch: { branches: [
      { case: { $eq: [{ $ifNull: ['$profile.stock', null] }, null] }, then: 'unavailable' },
      { case: { $eq: ['$profile.stock', 0] }, then: 'out_of_stock' },
      { case: { $lte: ['$profile.stock', '$profile.reorderLevel'] }, then: 'low_stock' },
    ], default: 'healthy' } },
  } },
]

export const restockStatuses = ['low_stock', 'out_of_stock']
export const stockFilter = (status) => status ? [{ $match: { stockStatus: status === 'reorder_needed' ? { $in: restockStatuses } : status } }] : []
const difference = (increment) => ({
  $cond: [{ $eq: ['$stock', null] }, null, { $max: [0, { $subtract: [{ $add: ['$reorderLevel', increment] }, '$stock'] }] }],
})
export const productDisplay = {
  _id: 0, productId: { $toString: '$_id' },
  productName: { $ifNull: ['$profile.name', '$productName'] }, sku: { $ifNull: ['$profile.sku', '$sku'] },
  category: '$profile.category', stock: 1, reorderLevel: 1, stockStatus: 1,
  unitsToThreshold: difference(0), unitsAboveThreshold: difference(1),
}

export function table(key, group = {}) {
  return { key, total: group.total || 0, rows: group.rows || [] }
}
