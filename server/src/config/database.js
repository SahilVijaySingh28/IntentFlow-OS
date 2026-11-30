import mongoose from 'mongoose'
import { loadConfig } from './env.js'

let connectionPromise = null
let listenersRegistered = false
let readinessCache = { value: null, expiresAt: 0 }

export function getDatabaseStatus(mongooseInstance = mongoose) {
  const state = mongooseInstance.connection.readyState
  return {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  }[state] || 'unknown'
}

function registerLifecycleListeners(mongooseInstance = mongoose) {
  if (listenersRegistered) return
  listenersRegistered = true

  mongooseInstance.connection.on('connecting', () => {
    readinessCache = { value: null, expiresAt: 0 }
    console.log('MongoDB: connecting')
  })
  mongooseInstance.connection.on('connected', () => {
    readinessCache = { value: null, expiresAt: 0 }
    console.log('MongoDB: connected')
  })
  mongooseInstance.connection.on('disconnected', () => {
    readinessCache = { value: null, expiresAt: 0 }
    console.warn('MongoDB: disconnected; normal driver reconnection remains active')
  })
  mongooseInstance.connection.on('reconnected', () => {
    readinessCache = { value: null, expiresAt: 0 }
    console.log('MongoDB: reconnected')
  })
  mongooseInstance.connection.on('error', () => {
    readinessCache = { value: null, expiresAt: 0 }
    console.error('MongoDB: connection error occurred')
  })
}

export async function connectDatabase(options = {}) {
  const mongooseInstance = options.mongooseInstance || mongoose
  const config = options.config || loadConfig({ requireMongoUri: true })

  registerLifecycleListeners(mongooseInstance)

  if (getDatabaseStatus(mongooseInstance) === 'connected') return mongooseInstance.connection
  if (connectionPromise) return connectionPromise

  mongooseInstance.set('bufferCommands', false)

  connectionPromise = mongooseInstance.connect(config.mongodbUri, {
    dbName: config.mongodbDbName,
    serverSelectionTimeoutMS: config.dbServerSelectionTimeoutMs,
    maxPoolSize: config.dbMaxPoolSize,
    minPoolSize: config.dbMinPoolSize,
  }).then(() => mongooseInstance.connection)

  try {
    return await connectionPromise
  } catch (error) {
    const safeMessage = error?.name === 'MongooseServerSelectionError'
      ? 'initial server selection failed'
      : 'initial connection failed'
    console.error(`MongoDB startup error: ${safeMessage}`)
    console.error('Likely causes: missing credentials, an invalid URI, network restrictions, or an unavailable cluster')
    throw new Error('Unable to establish the initial MongoDB connection')
  } finally {
    connectionPromise = null
  }
}

export async function disconnectDatabase(options = {}) {
  const mongooseInstance = options.mongooseInstance || mongoose
  if (getDatabaseStatus(mongooseInstance) === 'disconnected') return

  try {
    await mongooseInstance.disconnect()
  } finally {
    connectionPromise = null
    readinessCache = { value: null, expiresAt: 0 }
  }
}

export async function checkDatabaseConnection(options = {}) {
  const mongooseInstance = options.mongooseInstance || mongoose
  const timeoutMs = options.timeoutMs || 3000

  if (getDatabaseStatus(mongooseInstance) !== 'connected') {
    return false
  }

  const now = Date.now()
  if (!options.forcePing && readinessCache.value !== null && readinessCache.expiresAt > now) {
    return readinessCache.value
  }

  let timeout
  try {
    await Promise.race([
      mongooseInstance.connection.db.admin().ping(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Database ping timed out')), timeoutMs)
      }),
    ])
    readinessCache = { value: true, expiresAt: now + 1000 }
    return true
  } catch {
    readinessCache = { value: false, expiresAt: now + 1000 }
    return false
  } finally {
    if (timeout) clearTimeout(timeout)
  }
}
