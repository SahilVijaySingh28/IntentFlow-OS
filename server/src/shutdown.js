import { disconnectDatabase } from './config/database.js'

export function createShutdownHandler({ server, config, logger = console }) {
  let shuttingDown = false

  return async function shutdown(signal = 'shutdown') {
    if (shuttingDown) return
    shuttingDown = true

    let forceTimer
    const forceExit = new Promise((resolve) => {
      forceTimer = setTimeout(() => {
        logger.error(`Shutdown exceeded ${config.shutdownTimeoutMs}ms`)
        process.exit(1)
        resolve()
      }, config.shutdownTimeoutMs)
    })

    try {
      await Promise.race([
        (async () => {
          await new Promise((resolve) => {
            if (!server.listening) return resolve()
            server.close(resolve)
          })
          await disconnectDatabase()
        })(),
        forceExit,
      ])
      clearTimeout(forceTimer)
      if (process.exitCode === undefined) process.exitCode = 0
    } catch (error) {
      clearTimeout(forceTimer)
      logger.error(`Shutdown failed: ${error?.message || 'unknown error'}`)
      process.exit(1)
    }
  }
}
