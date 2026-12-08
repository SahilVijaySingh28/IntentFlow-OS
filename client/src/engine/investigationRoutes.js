import { isRecordId, queryKey } from './workspaceRoutes.js'

export const types = {
  order_failure_impact: 'Order failure investigation',
  inventory_related_failures: 'Inventory impact',
  customer_failures: 'Customer failure investigation',
  product_performance: 'Product performance',
  customer_segments: 'Customer segmentation',
  business_period_comparison: 'Business period comparison',
  cross_module_investigation: 'Cross-module investigation',
}
export const reportTypes = {
  order_failure_impact: 'order_failure_analysis', inventory_related_failures: 'inventory_failure_impact',
  customer_failures: 'customer_failure_analysis', product_performance: 'product_performance',
  customer_segments: 'customer_segments', business_period_comparison: 'business_period_comparison',
  cross_module_investigation: 'cross_module_investigation',
}
export const failureCodes = ['PAYMENT_TIMEOUT', 'PAYMENT_DECLINED', 'INSUFFICIENT_STOCK', 'INVALID_ADDRESS', 'SERVICE_UNAVAILABLE', 'UNKNOWN_ERROR']
export const segments = {
  newCustomers: 'New customers', returningCustomers: 'Returning customers', highValueCustomers: 'High value',
  inactivePurchasers: 'Inactive purchasing', failedOrderHistory: 'Failed-order history', noRecordedOrders: 'No recorded orders',
}
export const rank = { merchandiseSalesPaise: 'Merchandise sales', unitsSold: 'Units sold', realizedOrders: 'Order frequency' }
export const periods = {
  last_30_days: 'Last 30 days', last_7_days: 'Last 7 days', last_90_days: 'Last 90 days',
  today: 'Today', yesterday: 'Yesterday', this_month: 'This month', last_month: 'Last month', all_time: 'All time', custom: 'Custom dates',
}
export const stockStates = { reorder_needed: 'Reorder needed', low_stock: 'Low stock', out_of_stock: 'Out of stock', healthy: 'Healthy' }
const customerData = ['customers:read', 'customers:orders:read', 'customers:activity:read']
const customerTypes = ['customer_failures', 'customer_segments', 'cross_module_investigation']
const inventoryTypes = ['inventory_related_failures', 'product_performance', 'customer_failures', 'cross_module_investigation', 'business_period_comparison']
const periodFields = ['range', 'startDate', 'endDate', 'asOf']
const productFields = ['productId', 'category', 'productStatus']
const customerFields = ['customerId', 'city', 'state', 'customerStatus']
const orderFields = ['status', 'paymentStatus', 'paymentMethod', 'minAmountPaise', 'maxAmountPaise', 'failureCode']
const comparisonFields = ['previousRange', 'previousStartDate', 'previousEndDate']

export function canInvestigate(type, permissions, filters = {}) {
  if (!Object.hasOwn(types, type)) return false
  const required = ['analytics:read', 'orders:read']
  if (inventoryTypes.includes(type) || [...productFields, 'stockStatus'].some((field) => filters[field])) required.push('inventory:read')
  if (customerTypes.includes(type) || customerFields.some((field) => filters[field])) required.push(...customerData)
  return required.every((permission) => permissions.includes(permission))
}

export function investigationFields(type, permissions, { forUrl = false } = {}) {
  if (type === 'business_period_comparison') return [...periodFields, ...comparisonFields]
  if (type === 'product_performance') return [...periodFields, ...productFields, 'paymentMethod', 'paymentStatus', 'rankBy', 'stockStatus']
  return [
    ...periodFields, ...orderFields,
    ...(permissions.includes('inventory:read') || forUrl ? productFields : []),
    ...(customerData.every((permission) => permissions.includes(permission)) || forUrl ? customerFields : []),
    ...(['inventory_related_failures', 'cross_module_investigation'].includes(type) ? ['stockStatus'] : []),
    ...(type === 'customer_segments' ? ['segment', 'highValuePaise', 'inactivityDays'] : []),
  ]
}

export function readInvestigationQuery(search) {
  const params = new URLSearchParams(search)
  const investigationType = params.get('type') || 'order_failure_impact'
  const fields = investigationFields(investigationType, [], { forUrl: true })
  const filters = Object.fromEntries(fields.filter((key) => !comparisonFields.includes(key) && params.has(key) && params.get(key) !== '')
    .map((key) => [key, params.get(key)]))
  if (investigationType === 'business_period_comparison' && params.get('previousRange')) {
    filters.previous = {
      range: params.get('previousRange'),
      ...(params.get('previousStartDate') ? { startDate: params.get('previousStartDate') } : {}),
      ...(params.get('previousEndDate') ? { endDate: params.get('previousEndDate') } : {}),
    }
  }
  return { investigationType, filters, ...(params.has('limit') ? { limit: params.get('limit') } : {}) }
}

export function investigationSearch({ investigationType, filters = {}, limit }) {
  const { previous, ...fields } = filters
  return queryKey({
    type: investigationType, ...fields, limit,
    ...(previous ? { previousRange: previous.range, previousStartDate: previous.startDate, previousEndDate: previous.endDate } : {}),
  })
}

export function isInvestigationReference(value) {
  return typeof value === 'string' && /^[a-f\d]{24}:step-[1-9][0-9]?$/.test(value)
}

export function investigationInputError(query) {
  const { filters, investigationType, limit } = query
  if (!Object.hasOwn(types, investigationType)) return 'Choose a supported investigation.'
  if (limit !== undefined && (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 20)) return 'Choose between one and twenty detailed results.'
  if (['customerId', 'productId'].some((key) => filters[key] && !isRecordId(filters[key]))) return 'Enter a valid customer or product ID.'
  if (investigationType === 'business_period_comparison' && filters.range === 'all_time' && !filters.previous) return 'Choose a comparison period for an all-time range.'
  for (const period of [filters, filters.previous].filter(Boolean)) {
    if (period.range && !Object.hasOwn(periods, period.range)) return 'Choose a supported period.'
    if (period.range === 'custom' && (!period.startDate || !period.endDate || period.startDate > period.endDate)) return 'Enter a valid start and end date.'
    if (period.range !== 'custom' && (period.startDate || period.endDate)) return 'Choose custom dates to use a start and end date.'
  }
  if (filters.minAmountPaise !== undefined && filters.maxAmountPaise !== undefined && Number(filters.minAmountPaise) > Number(filters.maxAmountPaise)) return 'The maximum amount must be at least the minimum.'
  return null
}
