import { z } from 'zod'
import { advancedReportFor, investigationSchema } from '../validators/investigation.validators.js'

export const investigationGoalTypes = {
  investigate_order_failures: 'order_failure_impact',
  analyze_inventory_impact: 'inventory_related_failures',
  investigate_customer_failures: 'customer_failures',
  analyze_product_performance: 'product_performance',
  inspect_customer_segments: 'customer_segments',
  compare_business_periods: 'business_period_comparison',
  cross_module_investigation: 'cross_module_investigation',
}
export const investigationGoals = Object.fromEntries(Object.entries(investigationGoalTypes).map(([type, investigationType]) => [
  type, z.strictObject({ query: investigationSchema.refine((query) => query.investigationType === investigationType) }),
]))
const goalFor = Object.fromEntries(Object.entries(investigationGoalTypes).map(([goal, type]) => [type, goal]))
const clarify = (question, field) => ({ schemaVersion: 1, status: 'needs_clarification', goals: [], clarification: { question, missingFields: [field] } })

export function investigationReportGoal(query, { format = 'pdf', download = false, snapshotRef } = {}) {
  return { type: 'generate_report', parameters: { reportType: advancedReportFor[query.investigationType], format, investigation: query, download,
    ...(snapshotRef ? { snapshotRef } : {}) } }
}

export function investigationReferenceGoal(query) {
  return { type: goalFor[query.investigationType], parameters: { query } }
}

export function parseInvestigationObjective(text, period, context) {
  const value = text.toLowerCase().replace(/[\u2018\u2019]/g, "'")
  const report = /\b(?:generate|create|make|prepare|export|download|produce)\b.*\breport\b/.test(value)
  const stockFailure = /\binsufficient[ -]stock\b|\bstock shortages?\b/.test(value)
  const failure = stockFailure || /\b(?:failed orders|order failures|failures|failed because)\b/.test(value)
  const inventory = /\b(?:inventory|restock\w*|stock status|availability|low stock)\b/.test(value)
  const customers = /\b(?:customer|customers)\b/.test(value)
  const singular = /\b(?:this|selected|current) customer\b/.test(value)
  const products = /\bproducts?\b/.test(value)
  const limitWords = { two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20 }
  const size = value.match(/\btop (\d+|two|three|four|five|ten|fifteen|twenty)\b/)?.[1]
  const limit = size ? limitWords[size] || Number(size) : 10
  const customerId = singular && (context.activeCustomerId || (context.selectedCustomerIds?.length === 1 ? context.selectedCustomerIds[0] : null))
  const segment = [
    [/\breturning customers\b/, 'returningCustomers'], [/\bnew customers\b/, 'newCustomers'],
    [/\bhigh[ -]value customers\b/, 'highValueCustomers'], [/\binactive purchas(?:ers|ing customers)\b/, 'inactivePurchasers'],
    [/\bcustomers? (?:with|having) (?:a )?failed[ -]order history\b/, 'failedOrderHistory'],
    [/\bcustomers? with no (?:recorded )?orders\b/, 'noRecordedOrders'],
  ].find(([pattern]) => pattern.test(value))?.[1]
  let type
  let filters = { ...period }
  if (/\bcompare\b/.test(value) && /\b(?:sales|order failures|business periods)\b/.test(value) &&
      (/\b(?:versus|vs\.?|with|previous|preceding)\b/.test(value) || /\bthis month\b.*\blast month\b/.test(value))) {
    type = 'business_period_comparison'
    if (/\bthis month\b/.test(value) && /\blast month\b/.test(value)) filters = { range: 'this_month', previous: { range: 'last_month' } }
    else if (/\blast (?:seven|7) days\b/.test(value)) filters = { range: 'last_7_days' }
    else if (/\blast (?:thirty|30) days\b/.test(value)) filters = { range: 'last_30_days' }
  } else if (segment || /\bcustomer (?:segments|segmentation)\b/.test(value)) {
    type = 'customer_segments'
    if (segment) filters.segment = segment
  } else if (products && /\b(?:by (?:realized )?merchandise sales|units sold|order frequency|high[ -]selling|product performance)\b/.test(value) && !failure) {
    type = 'product_performance'
    if (inventory && /\blow stock\b/.test(value)) filters.stockStatus = 'low_stock'
    filters.rankBy = /units sold|high[ -]selling/.test(value) ? 'unitsSold' : /order frequency/.test(value) ? 'realizedOrders' : 'merchandiseSalesPaise'
    if (/\bthis product\b/.test(value) && context.activeProductId) filters.productId = context.activeProductId
  } else if (failure && customers && (inventory || (stockFailure && products))) {
    type = 'cross_module_investigation'
  } else if (failure && customers && (/\b(?:analy[sz]e|investigate|identify|find)\b/.test(value) || report || /\bcustomers affected by failed orders\b/.test(value))) {
    type = 'customer_failures'
  } else if (stockFailure && (products || inventory || /\binvestigat/.test(value))) {
    type = 'inventory_related_failures'
  } else if (failure && /\b(?:investigat\w*|impact|failure trends?|distribution)\b/.test(value)) {
    type = 'order_failure_impact'
  } else if (/^analy[sz]e (?:all )?failed orders from last month[.!]?$/.test(value)) {
    type = 'order_failure_impact'
  } else return null
  if (singular && !customerId) return clarify('Open or select one customer before requesting this customer investigation.', 'customerReference')
  if (customerId && ['customer_failures', 'customer_segments', 'cross_module_investigation'].includes(type)) filters.customerId = customerId
  if (stockFailure && ['cross_module_investigation', 'order_failure_impact', 'customer_failures'].includes(type)) filters.failureCode = 'INSUFFICIENT_STOCK'
  if (/\bpayment timeouts?\b/.test(value) && ['cross_module_investigation', 'order_failure_impact', 'customer_failures'].includes(type)) filters.failureCode = 'PAYMENT_TIMEOUT'
  if (/\brequir(?:e|es|ing) restocking\b/.test(value) && ['inventory_related_failures', 'cross_module_investigation', 'product_performance'].includes(type)) filters.stockStatus = 'reorder_needed'
  const parsed = investigationSchema.safeParse({ investigationType: type, filters, limit })
  if (!parsed.success) return clarify('Choose a supported analytical period and between one and twenty detailed results.', 'investigationScope')
  const goals = [investigationReferenceGoal(parsed.data)]
  if (report) goals.push(investigationReportGoal(parsed.data, { format: /\bcsv\b/.test(value) ? 'csv' : 'pdf', download: /\b(?:pdf|csv|download|export)\b/.test(value) }))
  return { schemaVersion: 1, status: 'understood', goals }
}
