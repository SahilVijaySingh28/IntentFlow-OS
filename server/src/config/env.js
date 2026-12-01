import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  NODE_ENV: z.enum(['development', 'test', 'production']),
  CLIENT_URL: z.string().url(),
  MONGODB_URI: z.string().optional().transform((value) => value?.trim() || undefined),
  MONGODB_DB_NAME: z.string().trim().min(1).max(63).default('intentflow_os'),
  DB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  DB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100),
  DB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(100),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  JWT_SECRET: z.string().optional().transform((value) => value?.trim() || undefined),
  GEMINI_API_KEY: z.string().optional().transform((value) => value?.trim() || undefined),
  SEED_DEMO_USERS: z.enum(['true', 'false']).default('false'),
  SEED_ADMIN_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  SEED_MANAGER_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  SEED_EMPLOYEE_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  ALLOW_PRODUCTION_SEED: z.enum(['true', 'false']).default('false'),
})

let cachedConfig

export function loadConfig({ requireMongoUri = false } = {}) {
  if (cachedConfig && (!requireMongoUri || cachedConfig.mongodbUri)) {
    return cachedConfig
  }

  const source = {
    PORT: process.env.PORT ?? '5000',
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    CLIENT_URL: process.env.CLIENT_URL ?? 'http://localhost:5173',
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DB_NAME: process.env.MONGODB_DB_NAME ?? 'intentflow_os',
    DB_SERVER_SELECTION_TIMEOUT_MS: process.env.DB_SERVER_SELECTION_TIMEOUT_MS ?? '10000',
    DB_MAX_POOL_SIZE: process.env.DB_MAX_POOL_SIZE ?? '10',
    DB_MIN_POOL_SIZE: process.env.DB_MIN_POOL_SIZE ?? '0',
    SHUTDOWN_TIMEOUT_MS: process.env.SHUTDOWN_TIMEOUT_MS ?? '10000',
    JWT_SECRET: process.env.JWT_SECRET,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    SEED_DEMO_USERS: process.env.SEED_DEMO_USERS ?? 'false',
    SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD,
    SEED_MANAGER_PASSWORD: process.env.SEED_MANAGER_PASSWORD,
    SEED_EMPLOYEE_PASSWORD: process.env.SEED_EMPLOYEE_PASSWORD,
    ALLOW_PRODUCTION_SEED: process.env.ALLOW_PRODUCTION_SEED ?? 'false',
  }

  const parsed = environmentSchema.safeParse(source)
  if (!parsed.success) {
    throw new Error(`Invalid backend configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`)
  }

  if (parsed.data.DB_MIN_POOL_SIZE > parsed.data.DB_MAX_POOL_SIZE) {
    throw new Error('Invalid backend configuration: DB_MIN_POOL_SIZE must not exceed DB_MAX_POOL_SIZE')
  }

  if (parsed.data.MONGODB_URI) {
    const mongoUri = parsed.data.MONGODB_URI
    if (!/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
      throw new Error('Invalid backend configuration: MONGODB_URI must use mongodb:// or mongodb+srv://')
    }
  }

  if (requireMongoUri && !parsed.data.MONGODB_URI) {
    throw new Error('MONGODB_URI is required to start the application server')
  }

  cachedConfig = {
    port: parsed.data.PORT,
    nodeEnv: parsed.data.NODE_ENV,
    clientUrl: parsed.data.CLIENT_URL,
    mongodbUri: parsed.data.MONGODB_URI,
    mongodbDbName: parsed.data.MONGODB_DB_NAME,
    dbServerSelectionTimeoutMs: parsed.data.DB_SERVER_SELECTION_TIMEOUT_MS,
    dbMaxPoolSize: parsed.data.DB_MAX_POOL_SIZE,
    dbMinPoolSize: parsed.data.DB_MIN_POOL_SIZE,
    shutdownTimeoutMs: parsed.data.SHUTDOWN_TIMEOUT_MS,
    seedDemoUsers: parsed.data.SEED_DEMO_USERS === 'true',
    seedAdminPassword: parsed.data.SEED_ADMIN_PASSWORD,
    seedManagerPassword: parsed.data.SEED_MANAGER_PASSWORD,
    seedEmployeePassword: parsed.data.SEED_EMPLOYEE_PASSWORD,
    allowProductionSeed: parsed.data.ALLOW_PRODUCTION_SEED === 'true',
  }

  return cachedConfig
}

export function resetConfigForTests() {
  cachedConfig = undefined
}

export const config = loadConfig({ requireMongoUri: false })
