import mongoose from 'mongoose'
import { pathToFileURL } from 'node:url'
import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'

async function main() {
  try {
    const config = loadConfig({ requireMongoUri: true })
    await connectDatabase({ config })

    const db = mongoose.connection.db
    const summary = {
      users: await db.collection('users').countDocuments(),
      products: await db.collection('products').countDocuments(),
      customers: await db.collection('customers').countDocuments(),
      orders: await db.collection('orders').countDocuments(),
      workflows: await db.collection('workflows').countDocuments(),
      actionLogs: await db.collection('action_logs').countDocuments(),
      reports: await db.collection('reports').countDocuments(),
      orderStatuses: await db.collection('orders').aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
      paymentStatuses: await db.collection('orders').aggregate([{ $group: { _id: '$paymentStatus', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
      failureCodes: await db.collection('orders').aggregate([{ $match: { failureCode: { $exists: true } } }, { $group: { _id: '$failureCode', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]).toArray(),
      lowStockProducts: await db.collection('products').aggregate([{ $match: { $expr: { $lte: ['$stock', '$reorderLevel'] } } }, { $count: 'count' }]).toArray(),
      activeLowStockProducts: await db.collection('products').countDocuments({ status: 'active', stock: { $gt: 0 }, $expr: { $lte: ['$stock', '$reorderLevel'] } }),
      activeOutOfStockProducts: await db.collection('products').countDocuments({ status: 'active', stock: 0 }),
      activeHealthyStockProducts: await db.collection('products').countDocuments({ status: 'active', $expr: { $gt: ['$stock', '$reorderLevel'] } }),
      activeProductCount: await db.collection('products').countDocuments({ status: 'active' }),
      outOfStockProducts: await db.collection('products').countDocuments({ stock: 0 }),
      orderDateRange: await db.collection('orders').aggregate([{ $group: { _id: null, earliest: { $min: '$orderDate' }, latest: { $max: '$orderDate' } } }]).toArray(),
      latestCompletedAt: await db.collection('orders').aggregate([{ $match: { completedAt: { $exists: true } } }, { $group: { _id: null, latest: { $max: '$completedAt' } } }]).toArray(),
      latestCancelledAt: await db.collection('orders').aggregate([{ $match: { cancelledAt: { $exists: true } } }, { $group: { _id: null, latest: { $max: '$cancelledAt' } } }]).toArray(),
      futureOrderDates: await db.collection('orders').countDocuments({ orderDate: { $gt: new Date() } }),
      futureCompletedAt: await db.collection('orders').countDocuments({ completedAt: { $gt: new Date() } }),
      futureCancelledAt: await db.collection('orders').countDocuments({ cancelledAt: { $gt: new Date() } }),
      orphanCustomers: await db.collection('orders').aggregate([{ $lookup: { from: 'customers', localField: 'customerId', foreignField: '_id', as: 'customer' } }, { $match: { customer: { $size: 0 } } }, { $count: 'count' }]).toArray(),
      orphanProducts: await db.collection('orders').aggregate([{ $unwind: '$items' }, { $lookup: { from: 'products', localField: 'items.productId', foreignField: '_id', as: 'product' } }, { $match: { product: { $size: 0 } } }, { $count: 'count' }]).toArray(),
    }

    summary.lowStockProducts = summary.lowStockProducts[0]?.count || 0
    summary.orderDateRange = summary.orderDateRange[0] || null
    summary.latestCompletedAt = summary.latestCompletedAt[0]?.latest || null
    summary.latestCancelledAt = summary.latestCancelledAt[0]?.latest || null
    summary.orphanCustomers = summary.orphanCustomers[0]?.count || 0
    summary.orphanProducts = summary.orphanProducts[0]?.count || 0
    summary.indexes = {}
    for (const collectionName of ['users', 'products', 'customers', 'orders', 'workflows', 'action_logs', 'reports']) {
      summary.indexes[collectionName] = await db.collection(collectionName).indexes()
    }

    console.log(JSON.stringify(summary, null, 2))
  } catch (error) {
    console.error(`Database inspection failed: ${error?.message || 'unknown inspection error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

export { main }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
