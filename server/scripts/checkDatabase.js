import { loadConfig } from '../src/config/env.js'
import { connectDatabase, disconnectDatabase, checkDatabaseConnection } from '../src/config/database.js'

async function main() {
  try {
    const config = loadConfig({ requireMongoUri: true })
    await connectDatabase({ config })

    const pingSucceeded = await checkDatabaseConnection({ timeoutMs: 3000 })
    if (!pingSucceeded) {
      throw new Error('MongoDB ping failed')
    }

    console.log(`MongoDB connection successful: ${config.mongodbDbName}`)
  } catch (error) {
    console.error(`MongoDB verification failed: ${error?.message || 'unknown error'}`)
    process.exitCode = 1
  } finally {
    await disconnectDatabase().catch(() => {})
  }
}

await main()
