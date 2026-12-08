import crypto from 'node:crypto'
import mongoose from 'mongoose'
import Report from '../models/Report.js'
import Order from '../models/Order.js'
import AppError from '../utils/AppError.js'
import { buildDateRange } from '../utils/dateRange.js'
import { getSalesSummary, getTopProducts, getFailureAnalysis } from './analytics.service.js'
import { getInventoryHealth, getLowStockProducts, compareProducts } from './product.service.js'
import { requireReportGenerate, requireReportPermission, requireReportAccess, canReadCustomerActivityReport, canRetrieveReport } from '../policies/report.policy.js'
import { advancedReportTypes } from '../validators/investigation.validators.js'
import { investigationPermissions } from '../policies/investigation.policy.js'
import { hasAllPermissions } from '../constants/permissions.js'
import { buildAdvancedReport } from './advancedReport.service.js'
import { requireCustomerPermissions, customerActivityRead } from '../policies/customer.policy.js'
import { getCustomerActivity } from './customer.service.js'
import { workflowOperationIdentity, operationRequestHash } from '../engine/operationIdentity.js'

function reportNumber() {
  return `IFR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

function snapshotSize(summary) {
  return Buffer.byteLength(JSON.stringify(summary), 'utf8')
}

export async function generateReport(input, authContext, referenceTime = new Date(), verifiedFailure, verifiedCustomerActivity) {
  requireReportGenerate(authContext)
  const operationId = workflowOperationIdentity(authContext, 'reports.generate', 'report')
  const requestHash = operationId && operationRequestHash({ input, referenceTime: new Date(referenceTime).toISOString() })
  if (operationId) {
    const existing = await Report.findOne({ 'workflowReceipt.operationId': operationId })
    if (existing) return replayReport(existing, requestHash, authContext)
  }
  const generatedAt = new Date()
  const filters = input.filters || {}
  let summary
  let recordCount = 0

  if (Object.hasOwn(advancedReportTypes, input.reportType)) {
    summary = await buildAdvancedReport(input.reportType, filters, authContext, referenceTime)
    recordCount = summary.tables.reduce((sum, table) => sum + table.rows.length, 0)
  } else if (input.reportType === 'sales' || input.reportType === 'failed_orders') {
    const { range, comparisonRange } = buildDateRange(filters, referenceTime)
    if (input.reportType === 'sales') {
      if (!authContext.permissions?.includes('analytics:read') || !authContext.permissions?.includes('orders:read')) {
        throw new AppError(403, 'FORBIDDEN', 'The underlying sales data permission is unavailable.')
      }
      const sales = await getSalesSummary(range, comparisonRange, authContext)
      const topProducts = await getTopProducts(range, authContext)
      summary = { range, comparisonRange, sales, topProducts, syntheticData: true }
      recordCount = sales?.deliveredPaidOrderCount || 0
    } else {
      if (!authContext.permissions?.includes('orders:read')) {
        throw new AppError(403, 'FORBIDDEN', 'The underlying order data permission is unavailable.')
      }
      const matchesScope = verifiedFailure?.failureCode === null && verifiedFailure.range.start === range.start && verifiedFailure.range.end === range.end
      const failure = matchesScope ? verifiedFailure : await getFailureAnalysis(range, comparisonRange, authContext)
      const failedOrders = await Order.find({ status: 'failed', orderDate: { $gte: new Date(range.start), $lt: new Date(range.end) } })
        .select('orderNumber orderDate failureCode failureReason totalAmountPaise')
        .sort({ orderDate: -1, orderNumber: 1 })
        .limit(100)
        .lean()
      summary = {
        range,
        comparisonRange,
        totalMatchingOrders: failure?.totalOrders || 0,
        failedOrderCount: failure?.totalFailed || 0,
        failedOrderRatePercent: failure?.failedOrderRatePercent ?? null,
        failureCodeDistribution: failure?.codes || [],
        recordedFailureExplanations: failedOrders.slice(0, 50).map((order) => ({
          orderNumber: order.orderNumber,
          failureCode: order.failureCode || 'UNKNOWN_ERROR',
          failureReason: order.failureReason || null,
          attemptedOrderValuePaise: order.totalAmountPaise,
        })),
        attemptedOrderValuePaise: failure?.attemptedOrderValuePaise || 0,
        syntheticData: true,
      }
      recordCount = failure?.totalFailed || 0
    }
  } else if (input.reportType === 'customer_activity') {
    requireCustomerPermissions(authContext, customerActivityRead)
    const { customerId, ...period } = filters
    const { range } = buildDateRange(period, referenceTime)
    const reuse = verifiedCustomerActivity?.customer.id === customerId &&
      verifiedCustomerActivity.range.start === range.start && verifiedCustomerActivity.range.end === range.end
    const activity = reuse ? verifiedCustomerActivity : await getCustomerActivity(customerId, period, authContext, referenceTime)
    const { id, customerCode, name, status, customerSince } = activity.customer
    summary = {
      range, customer: { id, customerCode, name, status, customerSince },
      ...Object.fromEntries(['totalOrders', 'deliveredOrders', 'cancelledOrders', 'failedOrders',
        'attemptedValuePaise', 'realizedSalesPaise', 'realizedOrders', 'averageRealizedOrderValuePaise',
        'firstOrderDate', 'lastOrderDate', 'topProducts', 'statusDistribution', 'segments'].map((field) => [field, activity[field]])),
      syntheticData: true,
    }
    recordCount = activity.totalOrders
  } else if (input.reportType === 'inventory' || input.reportType === 'low_stock') {
    const health = await getInventoryHealth(authContext)
    const products = await getLowStockProducts({ category: filters.category, limit: 100 }, authContext)
    summary = {
      generatedAt: generatedAt.toISOString(),
      activeProductCount: health.activeProductCount,
      healthyStockCount: health.healthyStockCount,
      lowStockCount: health.lowStockCount,
      outOfStockCount: health.outOfStockCount,
      reorderNeededCount: health.reorderNeededCount,
      productsRequiringRestocking: input.reportType === 'low_stock' ? products : products,
      syntheticData: true,
      snapshot: true,
    }
    recordCount = input.reportType === 'low_stock' ? products.length : health.activeProductCount
  } else if (input.reportType === 'product_comparison') {
    if (!filters.productIds) throw new AppError(400, 'VALIDATION_ERROR', 'Comparison reports require product identifiers.')
    if (new Set(filters.productIds).size !== filters.productIds.length) throw new AppError(400, 'VALIDATION_ERROR', 'Duplicate product identifiers are not allowed.')
    const comparison = await compareProducts(filters.productIds, authContext)
    summary = { generatedAt: generatedAt.toISOString(), ...comparison, syntheticData: true }
    recordCount = comparison.products.length
  }

  if (!summary || snapshotSize(summary) > 32 * 1024) {
    throw new AppError(400, 'REPORT_SNAPSHOT_TOO_LARGE', 'The report snapshot exceeds the safe storage limit.')
  }

  let report
  try { report = await Report.create({
    reportNumber: reportNumber(),
    userId: new mongoose.Types.ObjectId(authContext.userId),
    workflowId: authContext.workflowId && mongoose.Types.ObjectId.isValid(authContext.workflowId) ? authContext.workflowId : undefined,
    title: { failed_orders: 'Failed Orders Report', sales: 'Sales Report', inventory: 'Inventory Report', low_stock: 'Low Stock Report',
      product_comparison: 'Product Comparison Report', customer_activity: 'Customer Activity Report',
      order_failure_analysis: 'Order Failure Analysis', inventory_failure_impact: 'Inventory Failure Impact', customer_failure_analysis: 'Customer Failure Analysis',
      product_performance: 'Product Performance Report', customer_segments: 'Customer Segmentation Report',
      business_period_comparison: 'Business Period Comparison', cross_module_investigation: 'Cross-Module Investigation Report' }[input.reportType],
    reportType: input.reportType,
    format: input.format,
    filters,
    summary,
    recordCount,
    status: 'completed',
    generatedAt,
    ...(operationId ? { workflowReceipt: { operationId, requestHash, actionId: 'reports.generate', committedAt: generatedAt } } : {}),
  }) } catch (error) {
    if (error?.code === 11000 && operationId) {
      const existing = await Report.findOne({ 'workflowReceipt.operationId': operationId })
      if (existing) return replayReport(existing, requestHash, authContext)
    }
    throw error
  }
  return serializeReport(report, authContext)
}

function replayReport(report, requestHash, authContext) {
  if (report.workflowReceipt?.requestHash !== requestHash) throw new AppError(409, 'OPERATION_IDENTITY_CONFLICT', 'The workflow operation parameters changed after execution.')
  requireReportAccess(authContext, report)
  return serializeReport(report, authContext)
}

export function serializeReport(report, authContext) {
  return {
    id: String(report._id),
    reportNumber: report.reportNumber,
    title: report.title,
    reportType: report.reportType,
    format: report.format,
    status: report.status,
    recordCount: report.recordCount,
    generatedAt: report.generatedAt,
    createdAt: report.createdAt,
    filters: report.filters || {},
    summary: report.summary || {},
    workflowId: report.workflowId ? String(report.workflowId) : null,
  }
}

export async function listReports(filters, authContext) {
  requireReportPermission(authContext, 'reports:read_own')
  const query = {}
  if (!authContext.permissions.includes('reports:read_all')) query.userId = new mongoose.Types.ObjectId(authContext.userId)
  const restricted = Object.entries(advancedReportTypes).filter(([, type]) => !hasAllPermissions(authContext, investigationPermissions(type))).map(([reportType]) => reportType)
  if (!canReadCustomerActivityReport(authContext)) restricted.push('customer_activity')
  if (restricted.includes(filters.reportType)) throw new AppError(403, 'FORBIDDEN', 'The underlying business-data permission is unavailable.')
  if (filters.reportType) query.reportType = filters.reportType
  else if (restricted.length) query.reportType = { $nin: restricted }
  const allowedOptional = [
    ...(!authContext.permissions.includes('inventory:read') ? ['productId', 'category', 'productStatus', 'stockStatus'] : []),
    ...(!canReadCustomerActivityReport(authContext) ? ['customerId', 'city', 'state', 'customerStatus'] : []),
  ]
  for (const key of allowedOptional) query['summary.investigation.filters.' + key] = { $exists: false }
  if (filters.status) query.status = filters.status

  const [reports, totalRecords] = await Promise.all([
    Report.find(query).sort({ createdAt: -1, reportNumber: 1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
    Report.countDocuments(query),
  ])
  return {
    reports: reports.filter((report) => canRetrieveReport(authContext, report)).map((report) => serializeReport(report, authContext)),
    pagination: { page: filters.page, limit: filters.limit, totalRecords, totalPages: totalRecords ? Math.ceil(totalRecords / filters.limit) : 0 },
  }
}

export async function getReportById(reportId, authContext, { ownerOnly = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(reportId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report identifier.')
  const query = ownerOnly ? Report.findOne({ _id: reportId, userId: authContext.userId }) : Report.findById(reportId)
  const report = await query.lean()
  if (!report) throw new AppError(404, 'REPORT_NOT_FOUND', 'The requested report does not exist.')
  requireReportAccess(authContext, report)
  return serializeReport(report, authContext)
}

export async function getReportByNumber(number, authContext) {
  const normalized = String(number || '').trim().toUpperCase()
  if (!/^IFR-[A-Z0-9]+-[A-F0-9]{6}$/.test(normalized) || normalized.length > 40) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report number.')
  }
  const report = await Report.findOne({ reportNumber: normalized,
    ...(!authContext.permissions?.includes('reports:read_all') ? { userId: authContext.userId } : {}) }).lean()
  if (!report) throw new AppError(404, 'REPORT_NOT_FOUND', 'The requested report does not exist.')
  requireReportAccess(authContext, report)
  return serializeReport(report, authContext)
}

export async function findReportsByTitle(title, authContext) {
  requireReportPermission(authContext, 'reports:read_own')
  const value = String(title || '').trim()
  if (value.length < 2 || value.length > 120) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a report title of 2 to 120 characters.')
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const owner = authContext.permissions.includes('reports:read_all') ? {} : { userId: authContext.userId }
  const exact = await Report.find({ ...owner, title: new RegExp('^' + escaped + '$', 'i') }).sort({ generatedAt: -1, reportNumber: 1 }).limit(6).lean()
  const records = exact.length ? exact : await Report.find({ ...owner, title: new RegExp(escaped, 'i') })
    .sort({ generatedAt: -1, reportNumber: 1 }).limit(6).lean()
  return records.filter((report) => canRetrieveReport(authContext, report)).map((report) => ({
    id: String(report._id), reportNumber: report.reportNumber, title: report.title,
    reportType: report.reportType, format: report.format, generatedAt: report.generatedAt,
  }))
}
