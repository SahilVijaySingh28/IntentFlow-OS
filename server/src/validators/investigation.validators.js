import { z } from 'zod'
import { ORDER_STATUSES, PAYMENT_STATUSES, PAYMENT_METHODS, FAILURE_CODES, PRODUCT_STATUSES, CUSTOMER_STATUSES } from '../constants/businessStatuses.js'
import { customerId, customerPeriodFields, validCustomerPeriod } from './customer.validators.js'
import { buildDateRange } from '../utils/dateRange.js'

export const investigationTypes = [
  'order_failure_impact', 'inventory_related_failures', 'customer_failures', 'product_performance',
  'customer_segments', 'business_period_comparison', 'cross_module_investigation',
]

export const advancedReportTypes = {
  order_failure_analysis: 'order_failure_impact',
  inventory_failure_impact: 'inventory_related_failures',
  customer_failure_analysis: 'customer_failures',
  product_performance: 'product_performance',
  customer_segments: 'customer_segments',
  business_period_comparison: 'business_period_comparison',
  cross_module_investigation: 'cross_module_investigation',
}
export const advancedReportFor = Object.fromEntries(Object.entries(advancedReportTypes).map(([report, type]) => [type, report]))

export const customerSegments = ['newCustomers', 'returningCustomers', 'highValueCustomers', 'inactivePurchasers', 'failedOrderHistory', 'noRecordedOrders']
const location = z.string().trim().min(1).max(80)
const safePaise = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const periodFields = { ...customerPeriodFields, range: customerPeriodFields.range.default('last_30_days') }
const customerFields = { customerId: customerId.optional(), city: location.optional(), state: location.optional(), customerStatus: z.enum(CUSTOMER_STATUSES).optional() }
const productFields = { productId: customerId.optional(), category: location.optional(), productStatus: z.enum(PRODUCT_STATUSES).optional() }
const paymentFilters = { paymentStatus: z.enum(PAYMENT_STATUSES).optional(), paymentMethod: z.enum(PAYMENT_METHODS).optional() }
const failureCode = z.enum(FAILURE_CODES).optional()
const orderFields = {
  status: z.enum(ORDER_STATUSES).optional(), ...paymentFilters,
  minAmountPaise: safePaise.optional(), maxAmountPaise: safePaise.optional(),
}
const stockStatus = z.enum(['healthy', 'low_stock', 'out_of_stock', 'reorder_needed']).optional()
const failureFields = { ...periodFields, ...orderFields, ...productFields, ...customerFields, failureCode }
const rankBy = z.enum(['unitsSold', 'merchandiseSalesPaise', 'realizedOrders']).default('merchandiseSalesPaise')
const comparisonPeriod = z.strictObject(periodFields).refine(validCustomerPeriod)
export const investigationFilterSchemas = {
  order_failure_impact: z.strictObject(failureFields),
  inventory_related_failures: z.strictObject({ ...failureFields, failureCode: z.literal('INSUFFICIENT_STOCK').default('INSUFFICIENT_STOCK'), stockStatus }),
  customer_failures: z.strictObject(failureFields),
  product_performance: z.strictObject({ ...periodFields, ...productFields, ...paymentFilters, stockStatus, rankBy,
    rankDirection: z.enum(['asc', 'desc']).default('desc') }),
  customer_segments: z.strictObject({ ...periodFields, ...customerFields, ...productFields, ...orderFields, failureCode, segment: z.enum(customerSegments).optional(),
    highValuePaise: safePaise.min(1).default(1_000_000), inactivityDays: z.coerce.number().int().min(7).max(366).default(90),
  }),
  business_period_comparison: z.strictObject({ ...periodFields, previous: comparisonPeriod.optional() }).refine((query) => {
    try { return Boolean(query.previous || buildDateRange(query).comparisonRange) } catch { return false }
  }, 'Provide a comparison period for this range'),
  cross_module_investigation: z.strictObject({ ...failureFields, stockStatus }),
}
export const investigationLimit = z.coerce.number().int().min(1).max(20).default(10)
const variants = investigationTypes.map((investigationType) => z.strictObject({
  investigationType: z.literal(investigationType), limit: investigationLimit,
  filters: investigationFilterSchemas[investigationType].prefault({}),
}))
export const investigationSchema = z.discriminatedUnion('investigationType', variants).superRefine(({ filters }, context) => {
  if (!validCustomerPeriod(filters) || (filters.minAmountPaise !== undefined && filters.maxAmountPaise !== undefined && filters.minAmountPaise > filters.maxAmountPaise)) {
    context.addIssue({ code: 'custom', path: ['filters'], message: 'Choose valid dates and amount bounds' })
  }
})
export const snapshotReferenceSchema = z.string().regex(/^[a-f\d]{24}:step-[1-9][0-9]?$/)
const tableKeys = [
  'failureDistribution', 'paymentMethods', 'failureTrend', 'failedOrders', 'associatedProducts', 'affectedCustomers',
  'productPerformance', 'customerSegments', 'customerPerformance', 'periods', 'periodComparison', 'currentPeriodProducts', 'previousPeriodProducts',
]
const smallText = z.string().max(500)
const cell = z.union([smallText, z.number(), z.boolean(), z.null(), z.array(smallText).max(5),
  z.partialRecord(z.enum(customerSegments), z.boolean())])
export const investigationSnapshotSchema = z.strictObject({
  reference: snapshotReferenceSchema,
  query: investigationSchema,
  scope: z.looseObject({ preset: z.string(), start: z.iso.datetime(), end: z.iso.datetime(), timezone: z.literal('Asia/Kolkata') }),
  generatedAt: z.iso.datetime(),
  definitionVersion: z.literal(1),
  summary: z.record(z.string(), z.union([z.number(), z.null()])),
  tables: z.array(z.strictObject({
    key: z.enum(tableKeys), total: z.number().int().nonnegative(), rows: z.array(z.record(z.string().max(50), cell)).max(20),
  })).max(8).refine((tables) => new Set(tables.map((table) => table.key)).size === tables.length),
  limitations: z.array(z.string()).max(8),
})
