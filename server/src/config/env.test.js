import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadConfig, resetConfigForTests } from './env.js'

const originalEnv = { ...process.env }

beforeEach(() => {
  resetConfigForTests()
  vi.stubEnv('PORT', '5000')
  vi.stubEnv('NODE_ENV', 'test')
  vi.stubEnv('CLIENT_URL', 'http://localhost:5173')
  vi.stubEnv('MONGODB_URI', '')
  vi.stubEnv('MONGODB_DB_NAME', 'intentflow_os')
  vi.stubEnv('DB_SERVER_SELECTION_TIMEOUT_MS', '10000')
  vi.stubEnv('DB_MAX_POOL_SIZE', '10')
  vi.stubEnv('DB_MIN_POOL_SIZE', '0')
  vi.stubEnv('SHUTDOWN_TIMEOUT_MS', '10000')
})

afterEach(() => {
  process.env = { ...originalEnv }
  vi.unstubAllEnvs()
})

describe('centralized environment configuration', () => {
  it('loads valid configuration', () => {
    vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017/intentflow_os')
    const config = loadConfig({ requireMongoUri: false })

    expect(config.port).toBe(5000)
    expect(config.mongodbDbName).toBe('intentflow_os')
  })

  it('rejects an invalid server port', () => {
    vi.stubEnv('PORT', '70000')
    expect(() => loadConfig()).toThrow('PORT')
  })

  it('rejects an invalid MongoDB URI', () => {
    vi.stubEnv('MONGODB_URI', 'postgres://localhost/database')
    expect(() => loadConfig()).toThrow('mongodb:// or mongodb+srv://')
  })

  it('requires a MongoDB URI for actual startup', () => {
    vi.stubEnv('MONGODB_URI', '')
    expect(() => loadConfig({ requireMongoUri: true })).toThrow('MONGODB_URI is required')
  })

  it('requires an exact HTTPS frontend origin in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect(() => loadConfig()).toThrow('CLIENT_URL')
    vi.stubEnv('CLIENT_URL', 'https://demo.example/orders')
    expect(() => loadConfig()).toThrow('CLIENT_URL')
    vi.stubEnv('CLIENT_URL', 'https://demo.example/')
    expect(loadConfig().clientUrl).toBe('https://demo.example')
  })

  it('accepts only a bounded reverse-proxy hop count', () => {
    vi.stubEnv('TRUST_PROXY_HOPS', 'true')
    expect(() => loadConfig()).toThrow('TRUST_PROXY_HOPS')
    vi.stubEnv('TRUST_PROXY_HOPS', '2')
    expect(loadConfig().trustProxyHops).toBe(2)
  })

  it('rejects invalid database timeout or pool size', () => {
    vi.stubEnv('DB_SERVER_SELECTION_TIMEOUT_MS', '10')
    expect(() => loadConfig()).toThrow('DB_SERVER_SELECTION_TIMEOUT_MS')

    resetConfigForTests()
    vi.stubEnv('DB_SERVER_SELECTION_TIMEOUT_MS', '10000')
    vi.stubEnv('DB_MIN_POOL_SIZE', '20')
    vi.stubEnv('DB_MAX_POOL_SIZE', '10')
    expect(() => loadConfig()).toThrow('DB_MIN_POOL_SIZE')
  })
})
