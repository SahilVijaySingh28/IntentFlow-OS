import mongoose from 'mongoose'
import { logicalMongoFilter } from '../engine/logicalFilters.js'
import { operationRequestHash, workflowOperationIdentity } from '../engine/operationIdentity.js'
import Order from '../models/Order.js'
import Customer from '../models/Customer.js'
import ActionLog from '../models/ActionLog.js'
import AppError from '../utils/AppError.js'
import { buildDateRange } from '../utils/dateRange.js'
import { hasPermission } from '../constants/permissions.js'
import { canAccessSensitiveCustomer, requireOrderPermission } from '../policies/order.policy.js'
import { canTransition, getAvailableTransitions } from '../utils/orderTransitions.js'
import { restoreOrderStock, withOrderStockTransaction } from './orderStock.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function serializeOrder(order, authContext) {
  const sensitive = canAccessSensitiveCustomer(authContext)
  const customer = order.customerId && typeof order.customerId === 'object' ? order.customerId : null
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    orderDate: order.orderDate,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    stockDeducted: Boolean(order.stockDeducted),
    subtotalPaise: order.subtotalPaise,
    taxPaise: order.taxPaise,
    discountPaise: order.discountPaise,
    shippingPaise: order.shippingPaise,
    totalAmountPaise: order.totalAmountPaise,
    failureCode: order.failureCode || null,
    failureReason: order.failureReason || null,
    completedAt: order.completedAt || null,
    cancelledAt: order.cancelledAt || null,
    cancellationReason: order.cancellationReason || null,
    expectedVersion: order.__v || 0,
    customer: customer ? {
      id: String(customer._id), name: customer.name,
      ...(sensitive ? { email: customer.email, phone: customer.phone || null } : {}),
      city: customer.city,
      state: customer.state,
    } : null,
    items: (order.items || []).map((item) => ({
      productId: String(item.productId), productName: item.productName, sku: item.sku,
      quantity: item.quantity, unitPricePaise: item.unitPricePaise, lineTotalPaise: item.lineTotalPaise,
    })),
    availableTransitions: getAvailableTransitions(order.status).filter((status) =>
      (status !== 'cancelled' || hasPermission(authContext, 'orders:cancel')) &&
      (status !== 'delivered' || order.paymentStatus === 'paid')),
  }
}

async function recordManualAudit(authContext, order, actionId, eventType, status, previousStatus, errorCode = null) {
  if (authContext.source === 'intent') return
  try {
    await ActionLog.create({
      userId: new mongoose.Types.ObjectId(authContext.userId), actionId,
      eventType, source: 'manual', status,
      attempt: 1,
      inputSummary: { orderId: String(order._id), previousStatus },
      outputSummary: { resultingStatus: order.status || previousStatus },
      permissionDecision: { allowed: status !== 'denied' },
      verificationResult: { verified: status === 'completed' },
      errorCode: errorCode || undefined,
    })
  } catch (auditError) {
    console.error(`Manual order audit write failed: ${auditError?.code || 'AUDIT_WRITE_FAILED'}`)
  }
}

export async function listOrders(filters, authContext, referenceTime) {
  requireOrderPermission(authContext, 'orders:read')
  const filter = {}
  if (filters.status) filter.status = filters.status
  if (filters.paymentStatus) filter.paymentStatus = filters.paymentStatus
  if (filters.paymentMethod) filter.paymentMethod = filters.paymentMethod
  if (filters.failureCode) filter.failureCode = filters.failureCode
  if (filters.excludeStatus) filter.status = { ...(filters.status ? { $eq: filters.status } : {}), $ne: filters.excludeStatus }
  if (filters.excludeFailureCode) filter.failureCode = { ...(filters.failureCode ? { $eq: filters.failureCode } : {}), $ne: filters.excludeFailureCode }
  if (filters.customerId) filter.customerId = new mongoose.Types.ObjectId(filters.customerId)
  if (filters.productId) filter['items.productId'] = new mongoose.Types.ObjectId(filters.productId)
  if (filters.range && (filters.range !== 'all_time' || referenceTime || filters.asOf)) {
    const { range } = buildDateRange(filters, referenceTime)
    filter.orderDate = { $gte: new Date(range.start), $lt: new Date(range.end) }
  } else if (filters.startDate && filters.endDate) {
    const { range } = buildDateRange(filters, referenceTime)
    filter.orderDate = { $gte: new Date(range.start), $lt: new Date(range.end) }
  }
  if (filters.minAmountPaise !== undefined || filters.maxAmountPaise !== undefined) {
    filter.totalAmountPaise = {}
    if (filters.minAmountPaise !== undefined) filter.totalAmountPaise.$gte = filters.minAmountPaise
    if (filters.maxAmountPaise !== undefined) filter.totalAmountPaise.$lte = filters.maxAmountPaise
  }

  if (filters.search) {
    const search = escapeRegex(filters.search)
    const regex = new RegExp(search, 'i')
    const customerIds = await Customer.find({ name: regex }).select('_id').lean()
    filter.$or = [
      { orderNumber: regex },
      { 'items.productName': regex },
      { 'items.sku': regex },
      ...(customerIds.length ? [{ customerId: { $in: customerIds.map((customer) => customer._id) } }] : []),
    ]
  }
  if (filters.logic) filter.$and = [logicalMongoFilter('orders', filters.logic)]

  const sortDirection = filters.sortOrder === 'asc' ? 1 : -1
  const sort = { [filters.sortBy]: sortDirection }
  if (filters.sortBy !== 'orderNumber') sort.orderNumber = 1
  const page = filters.page
  const limit = filters.limit
  const [orders, summaryRows] = await Promise.all([
    Order.find(filter).populate({ path: 'customerId', select: 'name email phone city state', options: { lean: true } }).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    Order.aggregate([
      { $match: filter },
      { $group: { _id: null, total: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } }, pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } }, matchedValuePaise: { $sum: '$totalAmountPaise' } } },
    ]),
  ])
  const totalRecords = summaryRows[0]?.total ?? 0

  return {
    orders: orders.map((order) => serializeOrder(order, authContext)),
    pagination: { page, limit, totalRecords, totalPages: totalRecords ? Math.ceil(totalRecords / limit) : 0 },
    filters,
    summary: {
      totalMatchingOrders: totalRecords,
      matchingFailedOrders: summaryRows[0]?.failed || 0,
      matchingPendingOrders: summaryRows[0]?.pending || 0,
      matchingOrderValuePaise: summaryRows[0]?.matchedValuePaise || 0,
    },
  }
}

export async function getOrderById(orderId, authContext) {
  requireOrderPermission(authContext, 'orders:read')
  if (!mongoose.Types.ObjectId.isValid(orderId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid order identifier.')
  const order = await Order.findById(orderId).populate({ path: 'customerId', select: 'name email phone city state' }).lean()
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'The requested order does not exist.')
  return serializeOrder(order, authContext)
}

export async function getOrderByNumber(orderNumber, authContext) {
  requireOrderPermission(authContext, 'orders:read')
  const order = await Order.findOne({ orderNumber }).populate({ path: 'customerId', select: 'name email phone city state' }).lean()
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'The requested order does not exist.')
  return serializeOrder(order, authContext)
}

export async function updateOrderStatus(orderId, input, authContext) {
  requireOrderPermission(authContext, 'orders:update')
  if (!mongoose.Types.ObjectId.isValid(orderId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid order identifier.')
  const order = await Order.findById(orderId)
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'The requested order does not exist.')
  const operationId = workflowOperationIdentity(authContext, 'orders.updateStatus', orderId)
  const requestHash = operationId && operationRequestHash(input)
  const replay = await replayOrderReceipt(order, operationId, requestHash, authContext)
  if (replay) return replay
  if (order.__v !== input.expectedVersion) throw new AppError(409, 'ORDER_STATE_CONFLICT', 'The order changed before your request. Refresh and try again.')
  if (!canTransition(order.status, input.status)) throw new AppError(400, 'INVALID_ORDER_TRANSITION', `Status cannot change from ${order.status} to ${input.status}.`)
  if (input.status === 'delivered' && order.paymentStatus !== 'paid') throw new AppError(400, 'INVALID_ORDER_TRANSITION', 'Only paid orders may be marked delivered.')

  const previousStatus = order.status
  const patch = { status: input.status }
  if (input.status === 'delivered') patch.completedAt = new Date()
  if (operationId) patch.lastWorkflowReceipt = { operationId, requestHash, actionId: 'orders.updateStatus',
    recordVersion: input.expectedVersion + 1, status: input.status, committedAt: new Date() }

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, __v: input.expectedVersion, status: previousStatus },
    { $set: patch, $inc: { __v: 1 } },
    { new: true, runValidators: true },
  ).populate({ path: 'customerId', select: 'name email phone city state' })
  if (!updated) {
    const committed = operationId && await Order.findById(orderId)
    const recovered = await replayOrderReceipt(committed, operationId, requestHash, authContext)
    if (recovered) return recovered
    throw new AppError(409, 'ORDER_STATE_CONFLICT', 'The order changed before your request. Refresh and try again.')
  }

  await recordManualAudit(authContext, updated, 'order.status.update', 'action_completed', 'completed', previousStatus)
  return serializeOrder(updated, authContext)
}

export async function cancelOrder(orderId, input, authContext) {
  requireOrderPermission(authContext, 'orders:cancel')
  if (!mongoose.Types.ObjectId.isValid(orderId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid order identifier.')
  const order = await Order.findById(orderId)
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', 'The requested order does not exist.')
  const operationId = workflowOperationIdentity(authContext, 'orders.cancel', orderId)
  const requestHash = operationId && operationRequestHash(input)
  const replay = await replayOrderReceipt(order, operationId, requestHash, authContext)
  if (replay) return replay
  if (order.__v !== input.expectedVersion) throw new AppError(409, 'ORDER_STATE_CONFLICT', 'The order changed before your request. Refresh and try again.')
  if (!['pending', 'confirmed', 'processing'].includes(order.status)) throw new AppError(400, 'ORDER_CANCELLATION_NOT_ALLOWED', 'Only pending or pre-shipment paid/unpaid eligible states may be cancelled.')
  if (order.paymentStatus === 'paid') throw new AppError(400, 'ORDER_CANCELLATION_NOT_ALLOWED', 'Paid orders cannot be cancelled because refunds are not implemented.')

  const previousStatus = order.status
  async function cancel(session) {
    const result = await Order.findOneAndUpdate(
      { _id: order._id, __v: input.expectedVersion, status: previousStatus },
      { $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: input.reason, stockDeducted: false,
        ...(operationId ? { lastWorkflowReceipt: { operationId, requestHash, actionId: 'orders.cancel',
          recordVersion: input.expectedVersion + 1, status: 'cancelled', committedAt: new Date() } } : {}) }, $inc: { __v: 1 } },
      { returnDocument: 'after', runValidators: true, session },
    ).populate({ path: 'customerId', select: 'name email phone city state' })
    if (result && order.stockDeducted) await restoreOrderStock(order.items, session)
    return result
  }
  const updated = order.stockDeducted ? await withOrderStockTransaction(cancel) : await cancel()
  if (!updated) {
    const committed = operationId && await Order.findById(orderId)
    const recovered = await replayOrderReceipt(committed, operationId, requestHash, authContext)
    if (recovered) return recovered
    throw new AppError(409, 'ORDER_STATE_CONFLICT', 'The order changed before your request. Refresh and try again.')
  }

  await recordManualAudit(authContext, updated, 'order.cancel', 'action_completed', 'completed', previousStatus)
  return serializeOrder(updated, authContext)
}

async function replayOrderReceipt(order, operationId, requestHash, auth) {
  if (!operationId || order?.lastWorkflowReceipt?.operationId !== operationId) return null
  const receipt = order.lastWorkflowReceipt
  if (receipt.requestHash !== requestHash) throw new AppError(409, 'OPERATION_IDENTITY_CONFLICT', 'The workflow operation parameters changed after execution.')
  if (order.__v !== receipt.recordVersion || order.status !== receipt.status) throw new AppError(409, 'OPERATION_OUTCOME_CHANGED', 'The committed order changed after this workflow operation.')
  return getOrderById(String(order._id), auth)
}
