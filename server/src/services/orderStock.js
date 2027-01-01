import mongoose from 'mongoose'
import Product from '../models/Product.js'
import AppError from '../utils/AppError.js'

// A partial reservation or return would leave the order and stock counts inconsistent.
export async function withOrderStockTransaction(operation) {
  try {
    return await mongoose.connection.transaction(operation, {
      readPreference: 'primary',
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    })
  } catch (error) {
    if (error.code === 20 && /transaction numbers/i.test(error.message)) {
      throw new AppError(
        503,
        'ORDER_TRANSACTIONS_UNAVAILABLE',
        'Order stock changes require a MongoDB replica set.',
      )
    }
    throw error
  }
}

export async function restoreOrderStock(items, session) {
  for (const item of items) {
    const result = await Product.updateOne(
      { _id: item.productId, stock: { $lte: 1000000 - item.quantity } },
      { $inc: { stock: item.quantity, __v: 1 } },
      { session },
    )
    if (!result.matchedCount) {
      throw new AppError(
        409,
        'STOCK_RETURN_CONFLICT',
        `Cannot restore stock for ${item.sku}. Check the product and its stock limit before cancelling.`,
      )
    }
  }
}
