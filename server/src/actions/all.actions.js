import { z } from 'zod'
import { registerAction } from '../engine/actionRegistry.js'
import { rangeParameters } from '../engine/goalResolver.js'
import { outputReference } from '../engine/workflowValidator.js'
import { listOrders, getOrderById, getOrderByNumber, updateOrderStatus, cancelOrder } from '../services/order.service.js'
import { listProducts, getProductById, getProductBySku, getLowStockProducts, compareProducts, updateProductStock } from '../services/product.service.js'
import { generateReport, getReportById } from '../services/report.service.js'
import { getFailureAnalysis, getSalesSummary, getOrderSummary, getInventorySummary } from '../services/analytics.service.js'
import { buildDateRange, isAvailableBusinessDate } from '../utils/dateRange.js'
import { orderListQuerySchema, orderStatusSchema, orderCancelSchema } from '../validators/order.validators.js'
import { productListQuerySchema, productStockSchema, productCompareSchema } from '../validators/product.validators.js'
import { reportGenerateSchema } from '../validators/report.validators.js'
import { FAILURE_CODES } from '../constants/businessStatuses.js'
import { registerCustomerActions, customerActivityReportFact } from './customer.actions.js'
import { registerInvestigationActions } from './investigation.actions.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'
import { customerListSchema } from '../validators/customer.validators.js'

const objectId = z.string().regex(/^[a-f\d]{24}$/i)
const sampleId = '507f1f77bcf86cd799439011'
const range = z.enum(['today', 'yesterday', 'last_7_days', 'last_30_days', 'last_90_days', 'this_month', 'last_month', 'all_time', 'custom'])
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const rangeFields = { range: range.default('all_time'), startDate: date.optional(), endDate: date.optional() }
const rangeSchema = z.strictObject(rangeFields).refine(validRange)
const number = z.number().int().nonnegative()
const versionFields = { id: sampleId, expectedVersion: 0 }
const versioned = z.looseObject({ id: objectId, expectedVersion: number, status: z.string() })
const page = z.looseObject({ totalRecords: number, page: number, limit: number, totalPages: number })
const orderSummary = z.looseObject({ totalMatchingOrders: number, matchingFailedOrders: number })
const product = versioned.extend({ sku: z.string(), stock: number, reorderLevel: number, pricePaise: number, stockClassification: z.string() })
const comparison = z.looseObject({
  products: z.array(product).min(2).max(5),
  summary: z.looseObject({ lowestPricePaise: number, highestStock: number, lowestPriceProductIds: z.array(objectId), highestStockProductIds: z.array(objectId) }),
})
const windowSchema = z.looseObject({ preset: z.string(), start: z.iso.datetime(), end: z.iso.datetime() })
const failure = z.looseObject({
  totalFailed: number, totalOrders: number, attemptedOrderValuePaise: number,
  failedOrderRatePercent: z.number().nullable(), codes: z.array(z.looseObject({ code: z.string(), count: number })).max(10),
  range: windowSchema, failureCode: z.enum(FAILURE_CODES).nullable(),
})
const report = z.looseObject({ id: objectId, reportNumber: z.string(), reportType: z.string(), format: z.enum(['pdf', 'csv']), status: z.literal('completed'), recordCount: number, filters: z.record(z.string(), z.unknown()), summary: z.record(z.string(), z.unknown()) })
const sales = z.looseObject({ range: windowSchema, realizedSalesPaise: number, deliveredPaidOrderCount: number })
const defaultPlan = ({ parameters }) => ({ parameters })
const orders = ['orders:read']
const inventory = ['inventory:read']
const compare = [...inventory, 'inventory:compare']
const salesPermissions = ['analytics:read', ...orders]
const reportRead = ['reports:read_own']
const capabilities = {
  'orders.list': 'orders_listed', 'orders.get': 'order_inspected', 'orders.analyzeFailures': 'order_failures_analyzed',
  'orders.updateStatus': 'order_status_updated', 'orders.cancel': 'order_cancelled', 'inventory.list': 'inventory_listed',
  'inventory.get': 'product_inspected', 'inventory.lowStock': 'restocking_inventory_listed',
  'inventory.compare': 'products_compared', 'inventory.updateStock': 'stock_updated', 'analytics.salesSummary': 'sales_summarized',
  'analytics.compareSales': 'sales_periods_compared', 'analytics.orderSummary': 'orders_summarized', 'analytics.inventorySummary': 'inventory_summarized',
  'reports.generate': 'report_generated', 'reports.get': 'report_retrieved', 'ui.applyFilters': 'filters_applied',
  'ui.openOrderDetails': 'order_details_opened', 'ui.openProductDetails': 'product_details_opened', 'ui.showComparison': 'comparison_shown',
  'ui.openReport': 'report_opened', 'ui.highlightSection': 'section_highlighted',
}

function validRange(filters) {
  if (filters.range !== 'custom') return !filters.startDate && !filters.endDate
  if (!filters.startDate || !filters.endDate) return false
  try {
    buildDateRange(filters)
    return true
  } catch {
    return false
  }
}

function backend(id, name, requiredPermissions, parameterSchema, outputSchema, handler, settings = {}) {
  const module = id.split('.')[0]
  const { fact, requires = [], plan = defaultPlan, estimatedCost = 2, requiresConfirmation = false, mutatesState = requiresConfirmation, referenceFields = {}, verify } = settings
  registerAction({
    id, name, description: name, module, requiredPermissions, parameterSchema, outputSchema,
    outputContract: Object.fromEntries(Object.entries(outputSchema.shape || {}).map(([key, field]) => [key, field.def.type])),
    executionTarget: 'backend', capability: capabilities[id] || fact, requires, provides: [fact], estimatedCost, mutatesState,
    risk: requiresConfirmation ? 'sensitive_mutation' : mutatesState ? 'persistent_creation' : 'read_only',
    requiresConfirmation, retryPolicy: mutatesState ? { automaticRetry: false } : { automaticRetry: true, maxAttempts: 3 },
    handler, plan, referenceFields, verify, verificationKey: id,
    verificationStrategy: mutatesState ? 'Validate the result and read the authoritative record.' : 'Validate the returned result and its scope.',
  })
}

function mutationPlan(type, idKey, alternateKey, extra) {
  return ({ parameters }) => {
    const { [idKey]: id, [alternateKey]: alternate, ...change } = parameters
    return {
      requires: [{ type, parameters: id ? { [idKey]: id } : { [alternateKey]: alternate } }],
      parameters: ([source]) => ({
        ...extra, ...change, [idKey]: outputReference(source, 'id'), expectedVersion: outputReference(source, 'expectedVersion'),
      }),
    }
  }
}
const itemLookup = (idKey, altKey) => z.strictObject({ [idKey]: objectId.optional(), [altKey]: z.string().trim().min(1).max(80).optional() })
  .refine((parameters) => Boolean(parameters[idKey]) !== Boolean(parameters[altKey]))

const routeKeys = {
  '/dashboard': ['range', 'startDate', 'endDate', 'asOf'],
  '/orders': ['status', 'range', 'startDate', 'endDate', 'asOf', 'search', 'failureCode', 'paymentStatus', 'paymentMethod', 'customerId', 'productId', 'sortBy', 'sortOrder', 'page'],
  '/inventory': ['stockStatus', 'category', 'status', 'search', 'sortBy', 'sortOrder', 'minPricePaise', 'maxPricePaise', 'page'],
  '/customers': Object.keys(customerListSchema.shape),
  '/reports': ['reportType', 'status', 'page', 'limit'],
  '/workflows': [], '/action-history': [], '/profile': [],
}
const filterSchema = z.record(z.string(), z.string().max(120))
routeKeys['/orders'].push('excludeStatus', 'excludeFailureCode', 'logic')
routeKeys['/inventory'].push('excludeStatus', 'logic')
function validFilters({ route, filters = {} }) {
  if (Object.keys(filters).some((key) => !routeKeys[route]?.includes(key))) return false
  const { asOf, ...dateFilters } = filters
  if (asOf && (!filters.range || !isAvailableBusinessDate(asOf))) return false
  if (route === '/orders') return orderListQuerySchema.safeParse(filters).success && validRange(filters)
  if (route === '/inventory') return productListQuerySchema.safeParse(filters).success
  if (route === '/customers') return customerListSchema.safeParse(filters).success
  if (route === '/dashboard') return rangeSchema.safeParse(dateFilters).success
  return Object.keys(filters).length === 0
}

function frontend(id, name, permissions, parameterSchema, command, fact, plan, route) {
  registerAction({
    id, name, description: name, module: 'ui', requiredPermissions: permissions, parameterSchema,
    executionTarget: 'frontend', capability: route ? 'workspace_navigated' : capabilities[id] || fact, requires: [], provides: [fact], estimatedCost: 1,
    risk: command === 'downloadReport' ? 'browser_effect' : 'reversible_ui',
    mutatesState: false, requiresConfirmation: false, retryPolicy: { automaticRetry: false },
    outputContract: { frontendCommand: 'object' }, frontendCommand: { command, ...(route ? { route } : {}) },
    verificationStrategy: 'Wait for browser execution and acknowledgment.', plan,
  })
}

function presentation(parameters) {
  return (outcome) => outcome.source ? {
    dependencyIds: [outcome.source],
    parameters: parameters(outcome.parameters, { stepId: outcome.source }),
  } : null
}

export function registerApplicationActions() {
  registerCustomerActions({ backend, frontend, presentation })
  registerInvestigationActions({ backend, frontend, presentation })
  backend('orders.list', 'Retrieve filtered orders', orders,
    orderListQuerySchema.refine(validRange), z.looseObject({ orders: z.array(versioned), pagination: page, summary: orderSummary, filters: z.record(z.string(), z.unknown()) }),
    (p, auth) => listOrders(p, auth, auth.workflowReferenceTime), { fact: 'filtered_orders' })
  backend('orders.get', 'Retrieve order details', orders, itemLookup('orderId', 'orderNumber'), versioned,
    (p, auth) => p.orderId ? getOrderById(p.orderId, auth) : getOrderByNumber(p.orderNumber, auth),
    { fact: 'order_details', referenceFields: versionFields })
  backend('orders.analyzeFailures', 'Analyze order failures', orders,
    z.strictObject({ ...rangeFields, failureCode: z.enum(FAILURE_CODES).optional() }).refine(validRange), failure,
    async (p, auth) => {
      const { range, comparisonRange } = buildDateRange(p, auth.workflowReferenceTime)
      return { ...await getFailureAnalysis(range, comparisonRange, auth, p.failureCode), range, failureCode: p.failureCode ?? null }
    }, { fact: 'failure_analysis', estimatedCost: 3, referenceFields: { analysis: {
      totalFailed: 0, totalOrders: 0, attemptedOrderValuePaise: 0, failedOrderRatePercent: null, codes: [],
      range: { preset: 'all_time', start: '1970-01-01T00:00:00.000Z', end: '2026-01-01T00:00:00.000Z' }, failureCode: null,
    } } })
  backend('orders.updateStatus', 'Update order status', ['orders:update'], orderStatusSchema.extend({ orderId: objectId }), versioned,
    ({ orderId, ...p }, auth) => updateOrderStatus(orderId, p, auth), {
      fact: 'updated_order', requires: ['order_details'], estimatedCost: 5, requiresConfirmation: true,
      referenceFields: { orderId: sampleId, status: 'confirmed', recordVersion: 0 },
      plan: mutationPlan('order_details', 'orderId', 'orderNumber'),
      verify: (p, auth) => getOrderById(p.orderId, auth),
    })
  backend('orders.cancel', 'Cancel order', ['orders:cancel'], orderCancelSchema.extend({ orderId: objectId }), versioned,
    ({ orderId, ...p }, auth) => cancelOrder(orderId, p, auth), {
      fact: 'cancelled_order', requires: ['order_details'], estimatedCost: 5, requiresConfirmation: true,
      referenceFields: { orderId: sampleId, status: 'cancelled', recordVersion: 0 },
      plan: mutationPlan('order_details', 'orderId', 'orderNumber', { reason: 'Intent workflow cancellation' }),
      verify: (p, auth) => getOrderById(p.orderId, auth),
    })

  backend('inventory.list', 'Retrieve inventory', inventory, productListQuerySchema,
    z.looseObject({ products: z.array(product), pagination: page, filters: z.record(z.string(), z.unknown()) }), listProducts,
    { fact: 'inventory_results' })
  backend('inventory.get', 'Retrieve product details', inventory, itemLookup('productId', 'sku'), product,
    (p, auth) => p.productId ? getProductById(p.productId, auth) : getProductBySku(p.sku, auth),
    { fact: 'product_details', referenceFields: versionFields })
  backend('inventory.lowStock', 'Find restocking inventory', inventory,
    z.strictObject({ category: z.string().trim().max(80).optional(), stockStatus: z.enum(['low_stock', 'out_of_stock', 'reorder_needed']).default('reorder_needed') }),
    z.array(product), getLowStockProducts, { fact: 'restocking_products' })
  backend('inventory.compare', 'Compare selected products', compare, productCompareSchema, comparison,
    (p, auth) => compareProducts(p.productIds, auth), { fact: 'product_comparison', referenceFields: { productIds: [sampleId, '507f1f77bcf86cd799439012'] } })
  backend('inventory.updateStock', 'Update product stock', ['inventory:update'], productStockSchema.safeExtend({ productId: objectId }),
    z.looseObject({ previousStock: number, updatedStock: number, updatedRecordVersion: number, product }),
    ({ productId, ...p }, auth) => updateProductStock(productId, p, auth), {
      fact: 'updated_product', requires: ['product_details'], estimatedCost: 5, requiresConfirmation: true,
      referenceFields: { productId: sampleId, updatedStock: 0, recordVersion: 0 },
      plan: mutationPlan('product_details', 'productId', 'sku', { reason: 'Intent-driven inventory update' }),
      verify: (p, auth) => getProductById(p.productId, auth),
    })

  backend('analytics.salesSummary', 'Calculate sales summary', salesPermissions, rangeSchema, sales, async (p, auth) => {
    const { range, comparisonRange } = buildDateRange(p, auth.workflowReferenceTime)
    return { ...await getSalesSummary(range, comparisonRange, auth), range }
  }, { fact: 'sales_summary', estimatedCost: 3 })
  backend('analytics.compareSales', 'Compare sales periods', salesPermissions,
    z.strictObject({ currentRange: range.exclude(['custom']), previousRange: range.exclude(['custom']).default('last_month') }),
    z.looseObject({ current: sales, previous: sales }),
    async (p, auth) => {
      const periods = [p.currentRange, p.previousRange].map((key) => buildDateRange({ range: key }, auth.workflowReferenceTime).range)
      const values = await Promise.all(periods.map(async (range) => ({ ...await getSalesSummary(range, null, auth), range })))
      return { current: values[0], previous: values[1] }
    }, { fact: 'sales_comparison', estimatedCost: 3 })
  backend('analytics.orderSummary', 'Summarize orders', orders, rangeSchema, z.looseObject({ total: number, statuses: z.record(z.string(), number) }),
    (p, auth) => { const { range, comparisonRange } = buildDateRange(p, auth.workflowReferenceTime); return getOrderSummary(range, comparisonRange, auth) },
    { fact: 'order_summary', estimatedCost: 3 })
  backend('analytics.inventorySummary', 'Summarize inventory', inventory, z.strictObject({}), z.looseObject({ activeProductCount: number, healthyStockCount: number, lowStockCount: number, outOfStockCount: number }),
    (_p, auth) => getInventorySummary(auth), { fact: 'inventory_summary', estimatedCost: 3 })

  backend('reports.generate', 'Generate authorized report', ['reports:generate', ...reportRead],
    reportGenerateSchema.safeExtend({ analysis: failure.optional(), customerActivity: customerActivityReportFact.optional() }), report,
    ({ analysis, customerActivity, ...p }, auth) => generateReport(p, auth, auth.workflowReferenceTime, analysis, customerActivity), {
      fact: 'generated_report', requires: ['failure_analysis for failed_orders', 'customer_activity for customer_activity', 'analytical_investigation for an advanced report'],
      estimatedCost: 4, mutatesState: true, referenceFields: { id: sampleId },
      plan: ({ parameters: { reportType, format, ...filters } }) => {
        const base = { reportType, format, filters }
        if (Object.hasOwn(advancedReportTypes, reportType) && !filters.snapshotRef && filters.investigation) {
          return {
            requires: [{ type: 'analytical_investigation', parameters: filters.investigation }],
            parameters: ([source]) => ({ ...base, filters: { ...filters, snapshotRef: outputReference(source, 'reference') } }),
          }
        }
        if (reportType === 'customer_activity') {
          const { customerCode, customerId, range = 'all_time', ...period } = filters
          return {
            requires: [{ type: 'customer_activity', parameters: { ...(customerId ? { customerId } : { customerCode }), range, ...period } }],
            parameters: ([source]) => ({ ...base, filters: { customerId: outputReference(source, 'id'), range, ...period },
              customerActivity: outputReference(source, 'activity') }),
          }
        }
        return reportType === 'failed_orders' ? {
          requires: [{ type: 'failure_analysis', parameters: rangeParameters(filters) }],
          parameters: ([source]) => ({ ...base, analysis: outputReference(source, 'analysis') }),
        } : { parameters: base }
      },
      verify: (_p, auth, result) => getReportById(result.id, auth, { ownerOnly: true }),
    })
  backend('reports.get', 'Retrieve authorized report', reportRead, z.strictObject({ reportId: objectId }), report,
    (p, auth) => getReportById(p.reportId, auth), { fact: 'report_result', referenceFields: { id: sampleId } })

  const routes = [
    ['/dashboard', 'Dashboard', ['dashboard:read']], ['/orders', 'Orders', orders],
    ['/inventory', 'Inventory', inventory], ['/customers', 'Customers', ['customers:read']], ['/reports', 'Reports', reportRead],
    ['/workflows', 'Workflows', ['workflows:read_own']],
    ['/profile', 'Profile', ['dashboard:read']],
    ['/analytics', 'Analytics', ['analytics:read', 'orders:read']],
  ]
  for (const [route, name, permissions] of routes) {
    frontend(`ui.navigate${name}`, `Open ${route.slice(1)} workspace`, permissions,
      z.strictObject({ route: z.literal(route), filters: filterSchema.optional() }).refine(validFilters),
      'navigate', 'navigation_command', (outcome) => outcome.parameters.route === route ? defaultPlan(outcome) : null, route)
  }
  frontend('ui.applyFilters', 'Apply workspace filters', [], z.strictObject({ route: z.enum(['/dashboard', '/orders', '/inventory', '/customers']), filters: filterSchema.default({}) }).refine(validFilters),
    'applyFilters', 'filter_command', presentation(({ route, ...filters }) => ({ route, filters })))
  frontend('ui.openOrderDetails', 'Open order details', orders, z.strictObject({ orderId: objectId, expectedVersion: number.optional(), expectedStatus: z.string().optional() }),
    'openOrderDetails', 'order_detail_command', presentation(({ mutation }, source) => mutation ? ({
      orderId: outputReference(source, 'orderId'), expectedVersion: outputReference(source, 'recordVersion'), expectedStatus: outputReference(source, 'status'),
    }) : { orderId: outputReference(source, 'id') }))
  frontend('ui.openProductDetails', 'Open product details', inventory, z.strictObject({ productId: objectId, expectedVersion: number.optional(), expectedStock: number.optional() }),
    'openProductDetails', 'product_detail_command', presentation(({ mutation }, source) => mutation ? ({
      productId: outputReference(source, 'productId'), expectedVersion: outputReference(source, 'recordVersion'), expectedStock: outputReference(source, 'updatedStock'),
    }) : { productId: outputReference(source, 'id') }))
  frontend('ui.showComparison', 'Show product comparison', compare, productCompareSchema,
    'showComparison', 'comparison_command', presentation(({ productIds }) => ({ productIds })))
  frontend('ui.openReport', 'Open report', reportRead, z.strictObject({ reportId: objectId }),
    'openReport', 'report_detail_command', presentation((_, source) => ({ reportId: outputReference(source, 'id') })))
  frontend('ui.highlightSection', 'Highlight dashboard section', ['dashboard:read'], z.strictObject({
    section: z.enum(['sales', 'orders', 'inventory', 'failures', 'top-products', 'recent-orders']),
    filters: filterSchema.optional(),
  }).refine(({ filters }) => validFilters({ route: '/dashboard', filters })),
  'highlightSection', 'highlight_command', defaultPlan)
  frontend('ui.downloadReport', 'Download report', ['reports:download', ...reportRead], z.strictObject({ reportId: objectId }),
    'downloadReport', 'report_download_requested', presentation((_, source) => ({ reportId: outputReference(source, 'id') })))
}
