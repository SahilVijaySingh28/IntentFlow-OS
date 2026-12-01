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
    const affected = await db.collection('orders').countDocuments({
      seedKey: namespace,
      $or: [
        { orderDate: { $gt: reference } },
        { completedAt: { $gt: reference } },
        { cancelledAt: { $gt: reference } },
      ],
    })
    const latest = await db.collection('orders').aggregate([
      { $match: { seedKey: namespace } },
      { $group: { _id: null, latestOrder: { $max: '$orderDate' }, latestCompleted: { $max: '$completedAt' }, latestCancelled: { $max: '$cancelledAt' } } },
    ]).toArray()
    console.log(JSON.stringify({ correctedReference: reference.toISOString(), affectedSyntheticRecords: affected, latestSyntheticRecords: latest[0] || null }))
  } catch (error) {
    console.error(`Seed date inspection failed: ${error?.message || 'unknown error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

export { main }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
