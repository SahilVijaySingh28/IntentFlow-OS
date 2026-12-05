import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { getDashboardOverview } from '../src/services/dashboard.service.js'

const config = loadConfig({ requireMongoUri: true, requireAuthSecret: true })
await connectDatabase({ config })
try {
  const data = await getDashboardOverview(
    { range: 'all_time' },
    { userId: 'verification', role: 'admin', permissions: ['dashboard:read','analytics:read','orders:read','inventory:read','customers:read','customers:read_sensitive'] },
  )
  const last30 = await getDashboardOverview(
    { range: 'last_30_days' },
    { userId: 'verification', role: 'admin', permissions: ['dashboard:read','analytics:read','orders:read','inventory:read','customers:read','customers:read_sensitive'] },
  )
  console.log(JSON.stringify({
    allTime: {
      summary: data.summary,
      failureAnalysis: data.failureAnalysis,
      topProducts: data.topProducts,
    },
    last30: {
      summary: last30.summary,
      failureAnalysis: last30.failureAnalysis,
      topProducts: last30.topProducts,
    },
  }, null, 2))
} catch (error) {
  console.error(error?.stack || error)
  process.exitCode = 1
} finally {
  await disconnectDatabase()
}
