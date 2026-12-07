import { loadConfig } from './config/env.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { createShutdownHandler } from './shutdown.js'

async function start() {
  let config
  let server

  try {
    config = loadConfig({ requireMongoUri: true, requireAuthSecret: true })
    await connectDatabase({ config })

    const { default: app } = await import('./app.js')

    await new Promise((resolve, reject) => {
      server = app.listen(config.port, '0.0.0.0', resolve)
      server.on('error', reject)
    })

    const shutdown = createShutdownHandler({ server, config })
    process.once('SIGINT', () => shutdown('SIGINT'))
    process.once('SIGTERM', () => shutdown('SIGTERM'))

    console.log(`IntentFlow OS API listening on http://localhost:${config.port}`)
    console.log(`Health endpoint: http://localhost:${config.port}/api/health`)
    console.log(`Readiness endpoint: http://localhost:${config.port}/api/ready`)
  } catch (error) {
    if (server) {
      await new Promise((resolve) => server.close(resolve))
      await disconnectDatabase().catch(() => {})
    }
    console.error(`Startup failed: ${error?.message || 'unknown startup error'}`)
    process.exit(1)
  }
}

await start()
