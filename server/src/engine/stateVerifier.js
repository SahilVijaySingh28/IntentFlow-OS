import { getAction } from './actionRegistry.js'
import { stableSerialize } from './factStore.js'
import { buildDateRange } from '../utils/dateRange.js'

const same = (first, second) => stableSerialize(first) === stableSerialize(second)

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

  switch (action.verificationKey) {
    case 'orders.list': {
      verifyPage(value, value.orders, parameters)
      requireMatch(value.pagination.totalRecords === value.summary.totalMatchingOrders &&
        value.summary.matchingFailedOrders <= value.pagination.totalRecords)
      if (parameters.status === 'failed') requireMatch(value.summary.matchingFailedOrders === value.pagination.totalRecords)
      const window = parameters.range ? buildDateRange(parameters, auth.workflowReferenceTime).range : null
      for (const row of value.orders) {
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
        if (parameters.category) requireMatch(item.category === parameters.category)
        if (parameters.status) requireMatch(item.status === parameters.status)
        if (parameters.stockStatus) requireMatch(parameters.stockStatus === 'reorder_needed' ? item.stock <= item.reorderLevel : item.stockClassification === parameters.stockStatus)
      }
      summary = { totalMatchingProducts: value.pagination.totalRecords }
      stored = { pagination: value.pagination, products: value.products.slice(0, 10).map(productSummary) }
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
      stored = { products: value.products.map(productSummary), summary: value.summary }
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
      if (['failed_orders', 'sales'].includes(parameters.reportType)) {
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
