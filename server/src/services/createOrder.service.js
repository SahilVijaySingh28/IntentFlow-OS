import { randomBytes } from 'node:crypto'
import ActionLog from '../models/ActionLog.js'
import Customer from '../models/Customer.js'
import Order from '../models/Order.js'
import Product from '../models/Product.js'
import { operationRequestHash } from '../engine/operationIdentity.js'
import { requireOrderPermission } from '../policies/order.policy.js'
import AppError from '../utils/AppError.js'
import { getOrderById } from './order.service.js'
import { withOrderStockTransaction } from './orderStock.js'

function replay(existing, hash) {
  if (existing.creationHash !== hash) {
    throw new AppError(409, 'ORDER_REQUEST_CONFLICT', 'This request has already created a different order.')
  }
  return { id: existing._id, created: false }
}

function calculateOrder(input, products) {
  const byId = new Map(products.map((product) => [String(product._id), product]))
  let subtotalPaise = 0
  const items = input.items.map(({ productId, quantity, expectedVersion }) => {
    const product = byId.get(productId)
    if (!product || product.status !== 'active') {
      throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'A selected product is no longer active.', { productId })
    }
    if (product.stock < quantity) {
      throw new AppError(409, 'INSUFFICIENT_STOCK', `Only ${product.stock} available for ${product.sku}.`, {
        productId,
      })
    }
    if (product.__v !== expectedVersion) {
      throw new AppError(409, 'PRODUCT_STATE_CONFLICT', `${product.sku} changed. Review the latest details.`, {
        productId,
      })
    }
    const lineTotalPaise = product.pricePaise * quantity
    subtotalPaise += lineTotalPaise
    return {
      productId,
      quantity,
      lineTotalPaise,
      productName: product.name,
      sku: product.sku,
      unitPricePaise: product.pricePaise,
      unitCostPaise: product.costPricePaise,
    }
  })
  const { taxPaise, discountPaise, shippingPaise } = input
  const gross = subtotalPaise + taxPaise + shippingPaise
  if (!Number.isSafeInteger(gross)) {
    throw new AppError(400, 'ORDER_AMOUNT_LIMIT', 'The order amount exceeds the supported range.')
  }
  if (discountPaise > subtotalPaise) {
    throw new AppError(400, 'INVALID_DISCOUNT', 'The discount cannot exceed the product subtotal.')
  }
  return { items, subtotalPaise, taxPaise, shippingPaise, discountPaise, totalAmountPaise: gross - discountPaise }
}

export async function createOrder(input, auth) {
  for (const permission of ['orders:create', 'orders:read', 'customers:read', 'inventory:read']) {
    requireOrderPermission(auth, permission)
  }
  const creationKey = auth.userId + ':' + input.idempotencyKey
  const creationHash = operationRequestHash(input)
  let result
  try {
    result = await withOrderStockTransaction(async (session) => {
      const existing = await Order.findOne({ creationKey }).select('creationHash').session(session).lean()
      if (existing) return replay(existing, creationHash)
      if (!(await Customer.exists({ _id: input.customerId, status: 'active' }).session(session))) {
        throw new AppError(409, 'CUSTOMER_UNAVAILABLE', 'Select an active customer before creating this order.')
      }
      const products = await Product.find({ _id: { $in: input.items.map((item) => item.productId) } })
        .select('name sku pricePaise costPricePaise stock status __v')
        .session(session)
        .lean()
      const totals = calculateOrder(input, products)
      const [order] = await Order.create(
        [
          {
            ...totals,
            creationKey,
            creationHash,
            stockDeducted: true,
            customerId: input.customerId,
            orderNumber: 'IFO-' + randomBytes(8).toString('hex').toUpperCase(),
            status: 'pending',
            paymentStatus: 'pending',
            paymentMethod: input.paymentMethod,
            orderDate: new Date(),
          },
        ],
        { session },
      )

      const changes = input.items.map(({ productId, expectedVersion, quantity }) => ({
        updateOne: {
          filter: { _id: productId, __v: expectedVersion, status: 'active', stock: { $gte: quantity } },
          update: { $inc: { stock: -quantity, __v: 1 } },
        },
      }))
      const write = await Product.bulkWrite(changes, { session })
      if (write.matchedCount !== changes.length) {
        throw new AppError(409, 'PRODUCT_STATE_CONFLICT', 'Inventory changed. Review the selected products again.')
      }
      await ActionLog.create(
        [
          {
            userId: auth.userId,
            actionId: 'order.create',
            eventType: 'action_completed',
            status: 'completed',
            source: 'manual',
            attempt: 1,
            inputSummary: { customerId: input.customerId, productCount: totals.items.length },
            outputSummary: { orderId: order.id, status: order.status },
            permissionDecision: { allowed: true },
            verificationResult: { verified: true },
          },
        ],
        { session },
      )
      return { id: order._id, created: true }
    })
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.orderNumber) {
      throw new AppError(409, 'ORDER_NUMBER_CONFLICT', 'Could not assign an order number. Please retry.')
    }
    if (error.code !== 11000 || !error.keyPattern?.creationKey) throw error
    // Two identical submissions can race before either transaction commits.
    const existing = await Order.findOne({ creationKey }).select('creationHash').lean()
    if (!existing) throw new AppError(409, 'ORDER_REQUEST_CONFLICT', 'Check order history before trying again.')
    result = replay(existing, creationHash)
  }
  return { order: await getOrderById(String(result.id), auth), created: result.created }
}
