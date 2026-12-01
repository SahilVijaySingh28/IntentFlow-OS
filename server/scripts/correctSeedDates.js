import mongoose from 'mongoose'
import { pathToFileURL } from 'node:url'
import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'

async function main() {
  try {
    const config = loadConfig({ requireMongoUri: true })
    await connectDatabase({ config })
    const db = mongoose.connection.db
    const reference = new Date('2026-12-01T18:29:59.000Z')
    const namespace = /^intentflow-os-step4-v1-order-/

    const affected = await db.collection('orders').find({
      seedKey: namespace,
      $or: [
        { orderDate: { $gt: reference } },
        { completedAt: { $gt: reference } },
        { cancelledAt: { $gt: reference } },
      ],
    }, { projection: { _id: 1, orderDate: 1, completedAt: 1, cancelledAt: 1 } }).toArray()

    let corrected = 0
    for (const order of affected) {
      const updates = {}
      if (order.orderDate && order.orderDate > reference) updates.orderDate = reference
      if (order.completedAt && order.completedAt > reference) updates.completedAt = reference
      if (order.cancelledAt && order.cancelledAt > reference) updates.cancelledAt = reference

      if (Object.keys(updates).length > 0) {
        await db.collection('orders').updateOne(
          { _id: order._id, seedKey: namespace },
          { $set: updates },
        )
        corrected += 1
      }
    }

    console.log(JSON.stringify({ correctedSyntheticRecords: corrected, reference: reference.toISOString(), totalsUnchanged: true }))
  } catch (error) {
    console.error(`Seed date correction failed: ${error?.message || 'unknown error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

export { main }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
