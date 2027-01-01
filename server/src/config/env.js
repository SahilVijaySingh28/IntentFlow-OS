import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config()

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  NODE_ENV: z.enum(['development', 'test', 'production']),
  CLIENT_URL: z.string().url(),
  GMAIL_CLIENT_ID: z.string().trim().min(1).optional(),
  GMAIL_CLIENT_SECRET: z.string().trim().min(1).optional(),
  GMAIL_REFRESH_TOKEN: z.string().trim().min(1).optional(),
  GMAIL_SENDER: z.string().trim().email().max(254).optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3),
  MONGODB_URI: z.string().optional().transform((value) => value?.trim() || undefined),
  MONGODB_DB_NAME: z.string().trim().min(1).max(63).default('intentflow_os'),
  DB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  DB_MAX_POOL_SIZE: z.coerce.number().int().min(1).max(100),
  DB_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(100),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  JWT_SECRET: z.string().optional().transform((value) => value?.trim() || undefined),
  GEMINI_API_KEY: z.string().optional().transform((value) => value?.trim() || undefined),
  GEMINI_ENABLED: z.enum(['true', 'false']).default('false'),
  GEMINI_MODEL: z.string().trim().min(1).max(120).default('gemini-3.5-flash-lite'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(10000),
  GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(4096).default(1024),
  SEED_DEMO_USERS: z.enum(['true', 'false']).default('false'),
  SEED_ADMIN_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  SEED_MANAGER_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  SEED_EMPLOYEE_PASSWORD: z.string().optional().transform((value) => value?.trim() || undefined),
  ALLOW_PRODUCTION_SEED: z.enum(['true', 'false']).default('false'),
  JWT_EXPIRES_IN: z.string().regex(/^[1-9][0-9]*[smhd]$/),
  JWT_ISSUER: z.string().trim().min(1).max(120),
  JWT_AUDIENCE: z.string().trim().min(1).max(120),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(14),
  ALLOW_PUBLIC_REGISTRATION: z.enum(['true', 'false']).default('false'),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000),
  AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100),
  AUTH_REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100),
})

let cachedConfig

export function loadConfig({ requireMongoUri = false, requireAuthSecret = false } = {}) {

  const source = {
    PORT: process.env.PORT ?? '5000',
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    CLIENT_URL: process.env.CLIENT_URL ?? 'http://localhost:5173',
    GMAIL_CLIENT_ID: process.env.GMAIL_CLIENT_ID?.trim() || undefined,
    GMAIL_CLIENT_SECRET: process.env.GMAIL_CLIENT_SECRET?.trim() || undefined,
    GMAIL_REFRESH_TOKEN: process.env.GMAIL_REFRESH_TOKEN?.trim() || undefined,
    GMAIL_SENDER: process.env.GMAIL_SENDER?.trim() || undefined,
    TRUST_PROXY_HOPS: process.env.TRUST_PROXY_HOPS ?? '0',
    MONGODB_URI: process.env.MONGODB_URI,
    MONGODB_DB_NAME: process.env.MONGODB_DB_NAME ?? 'intentflow_os',
    DB_SERVER_SELECTION_TIMEOUT_MS: process.env.DB_SERVER_SELECTION_TIMEOUT_MS ?? '10000',
    DB_MAX_POOL_SIZE: process.env.DB_MAX_POOL_SIZE ?? '10',
    DB_MIN_POOL_SIZE: process.env.DB_MIN_POOL_SIZE ?? '0',
    SHUTDOWN_TIMEOUT_MS: process.env.SHUTDOWN_TIMEOUT_MS ?? '10000',
    JWT_SECRET: process.env.JWT_SECRET,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_ENABLED: process.env.GEMINI_ENABLED ?? 'false',
    GEMINI_MODEL: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    GEMINI_TIMEOUT_MS: process.env.GEMINI_TIMEOUT_MS ?? '10000',
    GEMINI_MAX_OUTPUT_TOKENS: process.env.GEMINI_MAX_OUTPUT_TOKENS ?? '1024',
    SEED_DEMO_USERS: process.env.SEED_DEMO_USERS ?? 'false',
    SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD,
    SEED_MANAGER_PASSWORD: process.env.SEED_MANAGER_PASSWORD,
    SEED_EMPLOYEE_PASSWORD: process.env.SEED_EMPLOYEE_PASSWORD,
    ALLOW_PRODUCTION_SEED: process.env.ALLOW_PRODUCTION_SEED ?? 'false',
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN ?? '2h',
    JWT_ISSUER: process.env.JWT_ISSUER ?? 'intentflow-os',
    JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'intentflow-os-api',
    BCRYPT_ROUNDS: process.env.BCRYPT_ROUNDS ?? '12',
    ALLOW_PUBLIC_REGISTRATION: process.env.ALLOW_PUBLIC_REGISTRATION ?? 'false',
    AUTH_RATE_LIMIT_WINDOW_MS: process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? '900000',
    AUTH_LOGIN_RATE_LIMIT_MAX: process.env.AUTH_LOGIN_RATE_LIMIT_MAX ?? '15',
    AUTH_REGISTER_RATE_LIMIT_MAX: process.env.AUTH_REGISTER_RATE_LIMIT_MAX ?? '5',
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

  const client = new URL(parsed.data.CLIENT_URL)
  if (!['http:', 'https:'].includes(client.protocol) || client.href !== `${client.origin}/` ||
      (parsed.data.NODE_ENV === 'production' && client.protocol !== 'https:')) {
    throw new Error('CLIENT_URL must be a frontend origin and must use HTTPS in production')
  }

  if (requireAuthSecret) {
    const secret = parsed.data.JWT_SECRET
    const placeholders = ['change-me', 'replace-me', 'jwt-secret', 'supersecret', 'secret']
    if (!secret || Buffer.byteLength(secret, 'utf8') < 32 || placeholders.includes(secret.toLowerCase())) {
      throw new Error('JWT_SECRET must contain at least 32 bytes of secret material and cannot be a known placeholder')
    }
  }

  cachedConfig = {
    port: parsed.data.PORT,
    nodeEnv: parsed.data.NODE_ENV,
    clientUrl: client.origin,
    gmailClientId: parsed.data.GMAIL_CLIENT_ID,
    gmailClientSecret: parsed.data.GMAIL_CLIENT_SECRET,
    gmailRefreshToken: parsed.data.GMAIL_REFRESH_TOKEN,
    gmailSender: parsed.data.GMAIL_SENDER,
    trustProxyHops: parsed.data.TRUST_PROXY_HOPS,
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
    jwtSecret: parsed.data.JWT_SECRET,
    geminiApiKey: parsed.data.GEMINI_API_KEY,
    geminiEnabled: parsed.data.GEMINI_ENABLED === 'true',
    geminiModel: parsed.data.GEMINI_MODEL,
    geminiTimeoutMs: parsed.data.GEMINI_TIMEOUT_MS,
    geminiMaxOutputTokens: parsed.data.GEMINI_MAX_OUTPUT_TOKENS,
    jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
    jwtIssuer: parsed.data.JWT_ISSUER,
    jwtAudience: parsed.data.JWT_AUDIENCE,
    bcryptRounds: parsed.data.BCRYPT_ROUNDS,
    allowPublicRegistration: parsed.data.ALLOW_PUBLIC_REGISTRATION === 'true',
    authRateLimitWindowMs: parsed.data.AUTH_RATE_LIMIT_WINDOW_MS,
    authLoginRateLimitMax: parsed.data.AUTH_LOGIN_RATE_LIMIT_MAX,
    authRegisterRateLimitMax: parsed.data.AUTH_REGISTER_RATE_LIMIT_MAX,
  }

  return cachedConfig
}

export function resetConfigForTests() {
  cachedConfig = undefined
}

export const config = loadConfig({ requireMongoUri: false })
