import { beforeEach, describe, expect, it, vi } from 'vitest'
import { checkDatabaseConnection, connectDatabase, disconnectDatabase, getDatabaseStatus } from './database.js'

function createMongooseMock({ connectError, pingError } = {}) {
  const listeners = {}
  const connection = {
    readyState: 0,
    db: {
      admin: () => ({
        ping: vi.fn(async () => {
          if (pingError) throw pingError
        }),
      }),
    },
    on: vi.fn((event, handler) => { listeners[event] = handler }),
  }

  const mongooseInstance = {
    connection,
    set: vi.fn(),
    connect: vi.fn(async () => {
      if (connectError) throw connectError
      connection.readyState = 1
      return mongooseInstance
    }),
    disconnect: vi.fn(async () => { connection.readyState = 0 }),
  }

  return mongooseInstance
}

const config = {
  mongodbUri: 'mongodb://localhost:27017/intentflow_os',
  mongodbDbName: 'intentflow_os',
  dbServerSelectionTimeoutMs: 10000,
  dbMaxPoolSize: 10,
  dbMinPoolSize: 0,
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('MongoDB connection module', () => {
  it('connects successfully using mocked Mongoose operations', async () => {
    const mongooseInstance = createMongooseMock()

    await connectDatabase({ mongooseInstance, config })

    expect(mongooseInstance.connect).toHaveBeenCalledWith(config.mongodbUri, expect.objectContaining({ dbName: 'intentflow_os' }))
    expect(getDatabaseStatus(mongooseInstance)).toBe('connected')
  })

  it('reports an initial connection failure safely', async () => {
    const mongooseInstance = createMongooseMock({ connectError: new Error('mongodb://secret-password@host') })

    await expect(connectDatabase({ mongooseInstance, config })).rejects.toThrow('Unable to establish')
  })

  it('prevents duplicate connection attempts', async () => {
    const mongooseInstance = createMongooseMock()
    mongooseInstance.connect.mockImplementation(() => new Promise((resolve) => {
      setTimeout(() => {
        mongooseInstance.connection.readyState = 1
        resolve(mongooseInstance)
      }, 20)
    }))

    const first = connectDatabase({ mongooseInstance, config })
    const second = connectDatabase({ mongooseInstance, config })

    await Promise.all([first, second])
    expect(mongooseInstance.connect).toHaveBeenCalledTimes(1)
  })

  it('retrieves database status', () => {
    const mongooseInstance = createMongooseMock()
    expect(getDatabaseStatus(mongooseInstance)).toBe('disconnected')
    mongooseInstance.connection.readyState = 1
    expect(getDatabaseStatus(mongooseInstance)).toBe('connected')
  })

  it('performs a successful database ping', async () => {
    const mongooseInstance = createMongooseMock()
    mongooseInstance.connection.readyState = 1

    await expect(checkDatabaseConnection({ mongooseInstance, timeoutMs: 100 })).resolves.toBe(true)
  })

  it('reports a failed database ping', async () => {
    const mongooseInstance = createMongooseMock({ pingError: new Error('ping failed') })
    mongooseInstance.connection.readyState = 1

    await expect(checkDatabaseConnection({ mongooseInstance, timeoutMs: 100, forcePing: true })).resolves.toBe(false)
  })

  it('disconnects safely', async () => {
    const mongooseInstance = createMongooseMock()
    mongooseInstance.connection.readyState = 1

    await disconnectDatabase({ mongooseInstance })

    expect(mongooseInstance.disconnect).toHaveBeenCalledTimes(1)
    expect(getDatabaseStatus(mongooseInstance)).toBe('disconnected')
  })
})
