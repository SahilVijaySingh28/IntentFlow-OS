import { getAction } from './actionRegistry.js'
import { logicalFilterSchema } from './logicalFilters.js'
import { getInvestigationSnapshot } from '../services/investigation.service.js'
import { selectRankedProducts } from './resultSelection.js'
import { stableSerialize } from './factStore.js'
import { buildDateRange, businessDateLabel } from '../utils/dateRange.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'

const same = (first, second) => stableSerialize(first) === stableSerialize(second)
function logicMatches(module, raw, row) {
  const logic = logicalFilterSchema(module).parse(raw)
  const clause = ({ field, operator, value }) => ({ eq: () => row[field] === value, neq: () => row[field] !== value,
    lt: () => row[field] < value, lte: () => row[field] <= value, gt: () => row[field] > value, gte: () => row[field] >= value })[operator]()
  return (!logic.all || logic.all.every(clause)) && (!logic.any || logic.any.some(clause)) && (!logic.not || !clause(logic.not))
}

function requireMatch(condition) {
  if (!condition) throw new Error('The action output did not match the requested state.')
}

function productSummary({ id, sku, name, stock, status, expectedVersion, category, stockClassification, pricePaise }) {
  return { id, sku, name, stock, status, expectedVersion, category, stockClassification, pricePaise }
}

function verifyPage(result, rows, parameters) {
  const { page, limit, totalRecords, totalPages } = result.pagination
  requireMatch(page === parameters.page && limit === parameters.limit && same(result.filters, parameters))
  requireMatch(totalPages === Math.ceil(totalRecords / limit) && rows.length <= limit && rows.length <= totalRecords)
}

export async function verifyActionResult(actionId, parameters, output, auth, preview) {
  const action = getAction(actionId)
  if (!action?.outputSchema) throw new Error('Missing action output schema.')
  const result = action.outputSchema.safeParse(output)
  if (!result.success) throw new Error('The registered action returned an invalid output contract.')
  const value = result.data
  const readBack = action.verify ? await action.verify(parameters, auth, value) : null
  let summary
  let stored
  if (action.provides.includes('analytical_investigation')) {
    const scope = buildDateRange(parameters.filters, auth.workflowReferenceTime).range
    requireMatch(same(parameters, value.query) && same(value.scope, scope) && value.reference.startsWith(auth.workflowId + ':'))
    for (const { rows, total, key } of value.tables) {
      const identity = rows.length && ['orderId', 'customerId', 'productId'].find((field) => Object.hasOwn(rows[0], field))
      requireMatch(rows.length <= total && rows.length <= 20 && (!identity || new Set(rows.map((row) => row[identity])).size === rows.length))
      requireMatch(!rows.some((row) => 'email' in row || 'phone' in row || 'costPricePaise' in row || 'unitCostPaise' in row))
      if (key === 'failedOrders') requireMatch(total === value.summary.failedOrders)
      if (key === 'associatedProducts') requireMatch(total === value.summary.associatedProducts && rows.every((row) =>
        row.failedOrders <= value.summary.failedOrders && row.failedItemQuantity >= row.failedOrders))
      if (key === 'affectedCustomers') requireMatch(total === value.summary.affectedCustomers)
      if (key === 'failureDistribution') requireMatch(rows.reduce((sum, row) => sum + row.count, 0) === value.summary.failedOrders)
    }
    if (Object.hasOwn(value.summary, 'failureRatePercent')) {
      const { failedOrders, totalOrders, failureRatePercent } = value.summary
      requireMatch(failedOrders <= totalOrders && failureRatePercent === (totalOrders ? failedOrders / totalOrders * 100 : null))
    }
    return { result: value, verification: { verified: true, summary: value.summary } }
  }

  switch (action.verificationKey) {
    case 'customers.list': {
      const { page, limit, totalRecords, totalPages } = value.pagination
      requireMatch(page === parameters.page && limit === parameters.limit && totalPages === Math.ceil(totalRecords / limit) &&
        value.customers.length <= limit && value.summary.totalMatchingCustomers === totalRecords &&
        totalRecords === value.summary.activeCustomers + value.summary.inactiveCustomers)
      for (const item of value.customers) {
        if (parameters.cityIn) requireMatch(parameters.cityIn.split(',').some((city) => city.toLowerCase() === item.city.toLowerCase()))
        if (parameters.status) requireMatch(parameters.status === item.status)
        if (parameters.search) requireMatch([item.name, item.customerCode, item.city, item.state].some((field) =>
          field.toLowerCase().includes(parameters.search.toLowerCase())))
        const since = businessDateLabel(item.customerSince)
        if (parameters.customerSinceFrom) requireMatch(since >= parameters.customerSinceFrom)
        if (parameters.customerSinceTo) requireMatch(since <= parameters.customerSinceTo)
        for (const field of ['city', 'state']) {
          if (parameters[field]) requireMatch(parameters[field].toLowerCase() === item[field].toLowerCase())
        }
      }
      summary = value.summary
      stored = { pagination: value.pagination, customers: value.customers.slice(0, 20), summary }
      break
    }
    case 'customers.get':
      requireMatch(parameters.customerId ? parameters.customerId === value.id : parameters.customerCode === value.customerCode)
      summary = value
      break
    case 'customers.getOrders': {
      verifyPage(value, value.orders, parameters)
      const window = parameters.range ? buildDateRange(parameters, auth.workflowReferenceTime).range : null
      requireMatch(parameters.customerId === value.customer.id && value.orders.every((item) =>
        item.customer?.id === value.customer.id && (!parameters.status || item.status === parameters.status) &&
        (!parameters.paymentStatus || item.paymentStatus === parameters.paymentStatus) &&
        (!window || (new Date(item.orderDate) >= new Date(window.start) && new Date(item.orderDate) < new Date(window.end)))))
      summary = { id: value.customer.id, totalMatchingOrders: value.pagination.totalRecords }
      stored = { ...summary, customer: value.customer, pagination: value.pagination,
        orders: value.orders.slice(0, 20).map(({ id, orderNumber, orderDate, status, paymentStatus, totalAmountPaise }) =>
          ({ id, orderNumber, orderDate, status, paymentStatus, totalAmountPaise })) }
      break
    }
    case 'customers.analyzeActivity': {
      const { customerId, ...period } = parameters
      requireMatch(value.customer.id === customerId &&
        same(value.range, buildDateRange({ range: 'all_time', ...period }, auth.workflowReferenceTime).range) &&
        Object.values(value.statusDistribution).reduce((sum, count) => sum + count, 0) === value.totalOrders &&
        value.deliveredOrders === value.statusDistribution.delivered && value.failedOrders === value.statusDistribution.failed &&
        value.cancelledOrders === value.statusDistribution.cancelled &&
        value.averageRealizedOrderValuePaise === (value.realizedOrders ? Math.round(value.realizedSalesPaise / value.realizedOrders) : null))
      summary = { id: value.customer.id, totalOrders: value.totalOrders, realizedSalesPaise: value.realizedSalesPaise }
      stored = { activity: value, id: value.customer.id }
      break
    }
    case 'customers.compare': {
      const { customerIds, ...period } = parameters
      requireMatch(same(value.customerIds, customerIds) && same(value.customers.map((row) => row.customer.id), customerIds) &&
        same(value.range, buildDateRange({ range: 'all_time', ...period }, auth.workflowReferenceTime).range))
      for (const field of ['totalOrders', 'deliveredOrders', 'failedOrders', 'realizedSalesPaise', 'averageRealizedOrderValuePaise']) {
        const leader = Math.max(...value.customers.map((row) => row[field]).filter((item) => item !== null))
        requireMatch(same(value.leaders[field], value.customers.filter((row) => row[field] === leader).map((row) => row.customer.id)))
      }
      summary = { recordCount: value.customerIds.length }
      stored = value
      break
    }
    case 'customers.create':
    case 'customers.update':
    case 'customers.updateStatus': {
      const creating = actionId === 'customers.create'
      const expectedVersion = creating ? 0 : parameters.expectedVersion + 1
      const changedFields = ['name', 'email', 'phone', 'city', 'state', 'country', 'status'].filter((field) => Object.hasOwn(parameters, field))
      requireMatch(readBack?.id === value.id && readBack.expectedVersion === expectedVersion && value.expectedVersion === expectedVersion &&
        (creating ? value.status === 'active' && readBack.customerCode === parameters.customerCode : value.id === parameters.customerId))
      requireMatch(changedFields.every((field) => (readBack[field] ?? null) === parameters[field]))
      summary = { id: value.id, customerId: value.id, customerCode: value.customerCode, expectedVersion, recordVersion: expectedVersion,
        status: value.status, updatedStatus: value.status, changedFields,
        ...(preview.before?.status ? { previousStatus: preview.before.status } : {}) }
      break
    }
    case 'orders.list': {
      verifyPage(value, value.orders, parameters)
      requireMatch(value.pagination.totalRecords === value.summary.totalMatchingOrders &&
        value.summary.matchingFailedOrders <= value.pagination.totalRecords)
      if (parameters.status === 'failed') requireMatch(value.summary.matchingFailedOrders === value.pagination.totalRecords)
      const window = parameters.range ? buildDateRange(parameters, auth.workflowReferenceTime).range : null
      for (const row of value.orders) {
        if (parameters.logic) requireMatch(logicMatches('orders', parameters.logic, row))
        requireMatch(!parameters.excludeStatus || row.status !== parameters.excludeStatus)
        requireMatch(!parameters.excludeFailureCode || row.failureCode !== parameters.excludeFailureCode)
        for (const filter of ['status', 'failureCode', 'paymentStatus', 'paymentMethod']) {
          if (parameters[filter]) requireMatch(row[filter] === parameters[filter])
        }
        if (window) requireMatch(new Date(row.orderDate) >= new Date(window.start) && new Date(row.orderDate) < new Date(window.end))
      }
      summary = { totalMatchingOrders: value.pagination.totalRecords, matchingFailedOrders: value.summary.matchingFailedOrders }
      stored = { pagination: value.pagination, filters: value.filters, orders: value.orders.slice(0, 20).map(({ id, orderNumber, status, orderDate, failureCode }) => ({ id, orderNumber, status, orderDate, failureCode })) }
      break
    }
    case 'inventory.list':
      verifyPage(value, value.products, parameters)
      for (const item of value.products) {
        if (parameters.logic) requireMatch(logicMatches('inventory', parameters.logic, item))
        requireMatch(!parameters.excludeStatus || item.status !== parameters.excludeStatus)
        if (parameters.category) requireMatch(item.category === parameters.category)
        if (parameters.status) requireMatch(item.status === parameters.status)
        if (parameters.stockStatus) requireMatch(parameters.stockStatus === 'reorder_needed' ? item.stock <= item.reorderLevel : item.stockClassification === parameters.stockStatus)
      }
      summary = { totalMatchingProducts: value.pagination.totalRecords }
      stored = { pagination: value.pagination, products: value.products.slice(0, 10).map(productSummary) }
      break
    case 'analytics.selectProducts':
      requireMatch(same(value, selectRankedProducts(await getInvestigationSnapshot(parameters.reference, auth), parameters.count)))
      summary = value
      break
    case 'inventory.get':
      requireMatch(parameters.productId ? parameters.productId === value.id : parameters.sku === value.sku)
      summary = productSummary(value)
      break
    case 'orders.get':
      requireMatch(parameters.orderId ? parameters.orderId === value.id : parameters.orderNumber === value.orderNumber)
      summary = { id: value.id, orderNumber: value.orderNumber, status: value.status, expectedVersion: value.expectedVersion, failureCode: value.failureCode || null }
      break
    case 'orders.analyzeFailures': {
      const expectedRange = buildDateRange(parameters, auth.workflowReferenceTime).range
      requireMatch(same(expectedRange, value.range) && (parameters.failureCode ?? null) === value.failureCode)
      requireMatch(value.totalFailed <= value.totalOrders && value.codes.reduce((sum, code) => sum + code.count, 0) === value.totalFailed)
      requireMatch(!parameters.failureCode || value.codes.every((entry) => entry.code === parameters.failureCode))
      summary = { totalFailed: value.totalFailed, totalOrders: value.totalOrders, failedOrderRatePercent: value.failedOrderRatePercent }
      stored = { analysis: value }
      break
    }
    case 'inventory.compare': {
      requireMatch(same(value.products.map((item) => item.id), parameters.productIds))
      const lowestPrice = Math.min(...value.products.map((item) => item.pricePaise))
      const highestStock = Math.max(...value.products.map((item) => item.stock))
      requireMatch(value.summary.lowestPricePaise === lowestPrice && value.summary.highestStock === highestStock &&
        same(value.summary.lowestPriceProductIds, value.products.filter((item) => item.pricePaise === lowestPrice).map((item) => item.id)) &&
        same(value.summary.highestStockProductIds, value.products.filter((item) => item.stock === highestStock).map((item) => item.id)))
      summary = { productCount: value.products.length, ...value.summary }
      stored = { products: value.products.map(productSummary), productIds: value.products.map((item) => item.id), summary: value.summary }
      break
    }
    case 'inventory.updateStock':
      requireMatch(value.product.id === parameters.productId && value.previousStock === preview.currentStock &&
        value.updatedStock === preview.proposedStock && value.product.stock === value.updatedStock &&
        value.updatedRecordVersion === parameters.expectedVersion + 1 && readBack?.id === parameters.productId &&
        readBack.stock === value.updatedStock && readBack.expectedVersion === value.updatedRecordVersion)
      summary = { productId: value.product.id, sku: value.product.sku, productName: value.product.name, operation: parameters.operation,
        quantity: parameters.quantity, previousStock: value.previousStock, updatedStock: value.updatedStock, recordVersion: value.updatedRecordVersion }
      break
    case 'orders.cancel':
    case 'orders.updateStatus': {
      const status = actionId === 'orders.cancel' ? 'cancelled' : parameters.status
      requireMatch(value.id === parameters.orderId && value.status === status && value.expectedVersion === parameters.expectedVersion + 1 &&
        readBack?.id === value.id && readBack.status === status && readBack.expectedVersion === value.expectedVersion &&
        readBack.paymentStatus === preview.paymentStatus && readBack.totalAmountPaise === value.totalAmountPaise)
      if (status === 'cancelled') requireMatch(readBack.cancelledAt && readBack.cancellationReason === parameters.reason)
      if (status === 'delivered') requireMatch(readBack.completedAt && readBack.paymentStatus === 'paid')
      summary = { orderId: value.id, status, recordVersion: value.expectedVersion }
      break
    }
    case 'reports.generate':
      requireMatch(readBack?.id === value.id && readBack.workflowId === auth.workflowId && readBack.reportNumber === value.reportNumber &&
        readBack.reportType === parameters.reportType && readBack.format === parameters.format &&
        readBack.status === 'completed' && readBack.recordCount === value.recordCount && same(readBack.filters, parameters.filters) &&
        same(readBack.summary, value.summary))
      if (parameters.analysis) requireMatch(readBack.recordCount === parameters.analysis.totalFailed)
      if (Object.hasOwn(advancedReportTypes, parameters.reportType)) {
        const snapshot = readBack.summary
        requireMatch(snapshot.provenance?.sourceReference === parameters.filters.snapshotRef &&
          snapshot.investigation?.investigationType === advancedReportTypes[parameters.reportType] &&
          (!parameters.filters.investigation || same(snapshot.investigation, parameters.filters.investigation)) &&
          snapshot.tables.reduce((sum, table) => sum + table.rows.length, 0) === readBack.recordCount)
      }
      if (parameters.reportType === 'customer_activity') {
        requireMatch(readBack.summary.customer.id === parameters.filters.customerId &&
          readBack.recordCount === parameters.customerActivity?.totalOrders &&
          readBack.summary.realizedSalesPaise === parameters.customerActivity?.realizedSalesPaise)
      }
      if (['failed_orders', 'sales', 'customer_activity'].includes(parameters.reportType)) {
        requireMatch(same(buildDateRange(parameters.filters, auth.workflowReferenceTime).range, readBack.summary.range))
      }
      summary = { id: value.id, reportId: value.id, reportNumber: value.reportNumber, recordCount: value.recordCount,
        format: value.format, reportType: readBack.reportType, generatedAt: readBack.generatedAt, range: readBack.summary.range?.label || null }
      break
    case 'reports.get':
      requireMatch(value.id === parameters.reportId)
      summary = { id: value.id, reportNumber: value.reportNumber, recordCount: value.recordCount }
      break
    case 'analytics.salesSummary':
      requireMatch(same(value.range, buildDateRange(parameters, auth.workflowReferenceTime).range))
      summary = { range: value.range, realizedSalesPaise: value.realizedSalesPaise, deliveredPaidOrderCount: value.deliveredPaidOrderCount }
      break
    case 'analytics.compareSales':
      requireMatch(value.current.range.preset === parameters.currentRange && value.previous.range.preset === parameters.previousRange)
      summary = { current: value.current, previous: value.previous }
      break
    case 'analytics.orderSummary':
      requireMatch(Object.values(value.statuses).reduce((sum, count) => sum + count, 0) === value.total)
      summary = value
      break
    case 'analytics.inventorySummary':
      requireMatch(value.activeProductCount === value.healthyStockCount + value.lowStockCount + value.outOfStockCount)
      summary = { activeProductCount: value.activeProductCount, lowStockCount: value.lowStockCount, outOfStockCount: value.outOfStockCount }
      break
    case 'inventory.lowStock':
      requireMatch(value.every((item) => item.stock <= item.reorderLevel && (!parameters.category || item.category === parameters.category) &&
        (parameters.stockStatus === 'reorder_needed' || item.stockClassification === parameters.stockStatus)))
      summary = { productCount: value.length }
      stored = { products: value.slice(0, 10).map(productSummary) }
      break
    default:
      throw new Error('Missing action verification strategy.')
  }
  return { result: stored || summary, verification: { verified: true, summary } }
}
