import mongoose from 'mongoose'
import { logicalMongoFilter } from '../engine/logicalFilters.js'
import { stockOperationIdentity, stockRequestHash } from '../engine/operationIdentity.js'
import Product from '../models/Product.js'
import ActionLog from '../models/ActionLog.js'
import { recordWorkflowAudit } from './audit.service.js'
import AppError from '../utils/AppError.js'
import { hasPermission } from '../constants/permissions.js'
import { requireProductPermission, requireProductRead, requireProductUpdate } from '../policies/product.policy.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function getStockClassification(product) {
  if (product.stock === 0) return 'out_of_stock'
  if (product.stock <= product.reorderLevel) return 'low_stock'
  return 'healthy'
}

export function serializeProduct(product) {
  return {
    id: String(product._id),
    name: product.name,
    sku: product.sku,
    category: product.category,
    brand: product.brand || null,
    description: product.description,
    pricePaise: product.pricePaise,
    stock: product.stock,
    reorderLevel: product.reorderLevel,
    stockClassification: getStockClassification(product),
    status: product.status,
    imageUrl: product.imageUrl || null,
    updatedAt: product.updatedAt,
    expectedVersion: product.__v || 0,
  }
}

export function serializeProductDetail(product) {
  return serializeProduct(product)
}

async function catalogResult(product, fields, authContext, actionId) {
  const result = serializeProduct(product)
  await recordWorkflowAudit({
    authContext, actionId, source: 'manual', eventType: 'action_completed', status: 'completed', attempt: 1,
    inputSummary: { productId: result.id, changedFields: Object.keys(fields) },
    outputSummary: { recordVersion: result.expectedVersion, stock: result.stock },
    verificationResult: { verified: Object.entries(fields).every(([field, value]) => product[field] === value) },
  })
  return result
}

export async function createProduct(input, authContext) {
  requireProductRead(authContext)
  requireProductPermission(authContext, 'inventory:manage_catalog')
  try {
    const product = await Product.create(input)
    return catalogResult(product, input, authContext, 'product.create')
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.sku) {
      throw new AppError(409, 'SKU_ALREADY_EXISTS', 'This SKU is already in use. Enter a different SKU.')
    }
    throw error
  }
}

export async function editProduct(productId, input, authContext) {
  requireProductRead(authContext)
  requireProductPermission(authContext, 'inventory:manage_catalog')
  const { expectedVersion, ...changes } = input
  const product = await Product.findOneAndUpdate(
    { _id: productId, __v: expectedVersion },
    { $set: changes, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true },
  )
  if (!product) {
    if (!await Product.exists({ _id: productId })) {
      throw new AppError(404, 'PRODUCT_NOT_FOUND', 'This product no longer exists.')
    }
    throw new AppError(409, 'PRODUCT_STATE_CONFLICT', 'This product changed while you were editing. Reload it before saving.')
  }
  return catalogResult(product, changes, authContext, 'product.update')
}

export async function getInventoryHealth(authContext, { includeAttention = false } = {}) {
  requireProductRead(authContext)
  const [snapshot] = await Product.aggregate([
    { $match: { status: 'active' } },
    { $facet: {
      totals: [{ $group: {
        _id: null,
        count: { $sum: 1 },
        out: { $sum: { $cond: [{ $eq: ['$stock', 0] }, 1, 0] } },
        low: { $sum: { $cond: [{ $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$reorderLevel'] }] }, 1, 0] } },
      } }],
      ...(includeAttention ? { attention: [
        { $match: { $expr: { $lte: ['$stock', '$reorderLevel'] } } },
        { $sort: { stock: 1, name: 1, sku: 1 } },
        { $limit: 20 },
        { $project: { name: 1, sku: 1, category: 1, stock: 1, reorderLevel: 1 } },
      ] } : {}),
    } },
  ])
  const { count = 0, out = 0, low = 0 } = snapshot?.totals[0] ?? {}
  return {
    activeProductCount: count,
    healthyStockCount: count - low - out,
    lowStockCount: low,
    outOfStockCount: out,
    reorderNeededCount: low + out,
    ...(includeAttention ? { products: (snapshot?.attention ?? []).map(({ _id, ...product }) => ({
      id: String(_id), ...product, classification: getStockClassification(product),
    })) } : {}),
    snapshot: true,
  }
}

export async function listProducts(filters, authContext) {
  requireProductRead(authContext)
  const filter = {}
  if (filters.search) {
    const regex = new RegExp(escapeRegex(filters.search), 'i')
    filter.$or = [{ name: regex }, { sku: regex }, { category: regex }, { brand: regex }]
  }
  if (filters.category) filter.category = filters.category
  if (filters.status) filter.status = filters.status
  if (filters.excludeStatus) filter.status = { ...(filters.status ? { $eq: filters.status } : {}), $ne: filters.excludeStatus }
  if (filters.minPricePaise !== undefined || filters.maxPricePaise !== undefined) {
    filter.pricePaise = {}
    if (filters.minPricePaise !== undefined) filter.pricePaise.$gte = filters.minPricePaise
    if (filters.maxPricePaise !== undefined) filter.pricePaise.$lte = filters.maxPricePaise
  }
  const stockMatch = {}
  if (filters.stockStatus === 'healthy') {
    stockMatch.$expr = { $gt: ['$stock', '$reorderLevel'] }
  } else if (filters.stockStatus === 'low_stock') {
    stockMatch.$expr = { $and: [{ $gt: ['$stock', 0] }, { $lte: ['$stock', '$reorderLevel'] }] }
  } else if (filters.stockStatus === 'out_of_stock') {
    stockMatch.stock = 0
  } else if (filters.stockStatus === 'reorder_needed') {
    stockMatch.$expr = { $lte: ['$stock', '$reorderLevel'] }
  }

  const pipelineMatch = { ...filter, ...stockMatch, ...(filters.logic ? { $and: [logicalMongoFilter('inventory', filters.logic)] } : {}) }
  const sortDirection = filters.sortOrder === 'asc' ? 1 : -1
  const sort = { [filters.sortBy]: sortDirection }
  if (filters.sortBy !== 'name') sort.name = 1
  if (filters.sortBy !== 'sku') sort.sku = 1
  const [products, totalRecords, health] = await Promise.all([
    Product.find(pipelineMatch).sort(sort).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
    Product.countDocuments(pipelineMatch),
    getInventoryHealth(authContext),
  ])

  return {
    products: products.map(serializeProduct),
    pagination: { page: filters.page, limit: filters.limit, totalRecords, totalPages: totalRecords ? Math.ceil(totalRecords / filters.limit) : 0 },
    filters,
    summary: {
      inventoryHealth: health,
      filteredRecordCount: totalRecords,
    },
  }
}

export async function getProductById(productId, authContext) {
  requireProductRead(authContext)
  if (!mongoose.Types.ObjectId.isValid(productId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product identifier.')
  const product = await Product.findById(productId).lean()
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The requested product does not exist.')
  return serializeProductDetail(product)
}

export async function getProductBySku(sku, authContext) {
  requireProductRead(authContext)
  const normalized = String(sku || '').trim().toUpperCase()
  if (!normalized || normalized.length > 80) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product SKU.')
  const product = await Product.findOne({ sku: normalized }).lean()
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The requested product does not exist.')
  return serializeProductDetail(product)
}

export async function findProductsByName(name, authContext) {
  requireProductRead(authContext)
  const normalized = String(name || '').trim().replace(/\s+/g, ' ')
  if (!normalized || normalized.length > 160) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product name.')
  const exact = new RegExp(`^${escapeRegex(normalized)}$`, 'i')
  let records = await Product.find({ name: exact }).select('name sku category status').sort({ sku: 1 }).limit(6).lean()
  if (!records.length && normalized.length >= 3) {
    records = await Product.find({ name: new RegExp(escapeRegex(normalized), 'i') })
      .select('name sku category status').sort({ sku: 1 }).limit(6).lean()
  }
  return records.map((item) => ({ id: String(item._id), name: item.name, sku: item.sku, category: item.category, status: item.status }))
}

export async function getLowStockProducts(filters = {}, authContext) {
  requireProductRead(authContext)
  const filter = { status: 'active', $expr: { $lte: ['$stock', '$reorderLevel'] } }
  if (filters.category) filter.category = filters.category
  if (filters.stockStatus === 'low_stock') filter.stock = { $gt: 0 }
  if (filters.stockStatus === 'out_of_stock') filter.stock = 0
  const products = await Product.find(filter).sort({ stock: 1, name: 1, sku: 1 }).limit(Number(filters.limit) || 20).lean()
  return products.map((product) => ({
    ...serializeProduct(product),
    additionalUnitsToReorderLevel: Math.max(0, product.reorderLevel - product.stock),
  }))
}

export async function compareProducts(productIds, authContext) {
  requireProductRead(authContext)
  requireProductPermission(authContext, 'inventory:compare')
  if (!Array.isArray(productIds) || productIds.length < 2 || productIds.length > 5) throw new AppError(400, 'VALIDATION_ERROR', 'Select between two and five products.')
  if (new Set(productIds).size !== productIds.length) throw new AppError(400, 'VALIDATION_ERROR', 'Duplicate product identifiers are not allowed.')
  if (productIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product identifier.')

  const products = await Product.find({ _id: { $in: productIds.map((id) => new mongoose.Types.ObjectId(id)) } }).lean()
  const byId = new Map(products.map((product) => [String(product._id), product]))
  const missing = productIds.filter((id) => !byId.has(id))
  if (missing.length) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'One or more requested products do not exist.')
  const ordered = productIds.map((id) => serializeProduct(byId.get(id)))
  const lowestPrice = Math.min(...ordered.map((product) => product.pricePaise))
  const highestStock = Math.max(...ordered.map((product) => product.stock))

  return {
    products: ordered,
    summary: {
      lowestPricePaise: lowestPrice,
      lowestPriceProductIds: ordered.filter((product) => product.pricePaise === lowestPrice).map((product) => product.id),
      highestStock: highestStock,
      highestStockProductIds: ordered.filter((product) => product.stock === highestStock).map((product) => product.id),
      requiresRestockingProductIds: ordered.filter((product) => product.stockClassification !== 'healthy').map((product) => product.id),
    },
  }
}

async function recordStockAudit(authContext, product, input, previousStock, resultingStock, status, errorCode = null) {
  if (authContext.source === 'intent') return
  try {
    await ActionLog.create({
      userId: new mongoose.Types.ObjectId(authContext.userId),
      actionId: 'product.stock.update',
      eventType: 'action_completed',
      source: authContext.source === 'intent' ? 'intent' : 'manual',
      status,
      attempt: 1,
      workflowId: authContext.workflowId && mongoose.Types.ObjectId.isValid(authContext.workflowId) ? authContext.workflowId : undefined,
      inputSummary: { productId: String(product._id), operation: input.operation, quantity: input.quantity, previousStock },
      outputSummary: { resultingStock, recordVersion: product.__v || 0 },
      permissionDecision: { allowed: status !== 'denied' },
      verificationResult: { verified: status === 'completed', resultingStock },
      errorCode: errorCode || undefined,
    })
  } catch (auditError) {
    console.error(`Manual inventory audit write failed: ${auditError?.code || 'AUDIT_WRITE_FAILED'}`)
  }
}

export async function updateProductStock(productId, input, authContext) {
  requireProductUpdate(authContext)
  if (!mongoose.Types.ObjectId.isValid(productId)) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid product identifier.')
  const product = await Product.findById(productId)
  if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', 'The requested product does not exist.')
  const operationId = stockOperationIdentity(authContext, productId)
  const requestHash = operationId ? stockRequestHash(input) : null
  const storedReceipt = product.lastWorkflowStockReceipt
  if (operationId && storedReceipt?.operationId === operationId) {
    if (storedReceipt.requestHash !== requestHash) throw new AppError(409, 'OPERATION_IDENTITY_CONFLICT', 'The workflow operation parameters changed after execution.')
    return storedReceipt.result
  }
  if (product.status === 'discontinued') throw new AppError(400, 'PRODUCT_STOCK_UPDATE_NOT_ALLOWED', 'Discontinued products cannot receive stock updates.')
  if (product.__v !== input.expectedVersion) throw new AppError(409, 'PRODUCT_STATE_CONFLICT', 'The product changed before your request. Refresh and try again.')

  const previousStock = product.stock
  let resultingStock
  if (input.operation === 'increase') resultingStock = previousStock + input.quantity
  if (input.operation === 'decrease') resultingStock = previousStock - input.quantity
  if (input.operation === 'set') resultingStock = input.quantity
  if (!Number.isSafeInteger(resultingStock) || resultingStock < 0) throw new AppError(400, 'INVALID_STOCK_RESULT', 'The resulting stock quantity cannot be negative or unsafe.')
  if (resultingStock > 1000000) throw new AppError(400, 'INVALID_STOCK_RESULT', 'The resulting stock exceeds the supported business limit.')

  const predictedProduct = { ...product.toObject(), stock: resultingStock, __v: input.expectedVersion + 1, updatedAt: new Date() }
  const receipt = operationId ? { operationId, requestHash, committedAt: new Date(),
    result: { previousStock, operation: input.operation, quantity: input.quantity,
      updatedStock: resultingStock, updatedRecordVersion: input.expectedVersion + 1, product: serializeProduct(predictedProduct) } } : null
  const updated = await Product.findOneAndUpdate(
    { _id: product._id, __v: input.expectedVersion, status: { $ne: 'discontinued' } },
    { $set: { stock: resultingStock, ...(receipt ? { lastWorkflowStockReceipt: receipt } : {}) }, $inc: { __v: 1 } },
    { new: true, runValidators: true },
  )
  if (!updated) {
    const committed = operationId && await Product.findOne({ _id: productId, 'lastWorkflowStockReceipt.operationId': operationId }).lean()
    if (committed?.lastWorkflowStockReceipt?.requestHash === requestHash) return committed.lastWorkflowStockReceipt.result
    throw new AppError(409, 'PRODUCT_STATE_CONFLICT', 'The product changed before your request. Refresh and try again.')
  }

  await recordStockAudit(authContext, updated, input, previousStock, resultingStock, 'completed')
  return {
    previousStock,
    operation: input.operation,
    quantity: input.quantity,
    updatedStock: resultingStock,
    updatedRecordVersion: updated.__v,
    product: serializeProduct(updated),
  }
}
