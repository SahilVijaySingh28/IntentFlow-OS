import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import morgan from 'morgan'
import { config } from './config/env.js'
import { checkDatabaseConnection, getDatabaseStatus } from './config/database.js'

const app = express()

app.use(helmet())
app.use(cors({
  origin: config.clientUrl,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}))
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))

if (config.nodeEnv !== 'test') {
  app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev'))
}

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
}))

app.get('/', (_request, response) => {
  response.status(200).json({
    success: true,
    message: 'IntentFlow OS API is running',
  })
})

app.get('/api/health', (_request, response) => {
  response.set('Cache-Control', 'no-store')
  response.status(200).json({
    success: true,
    service: 'IntentFlow OS',
    status: 'operational',
    timestamp: new Date().toISOString(),
  })
})

app.get('/api/ready', async (_request, response) => {
  response.set('Cache-Control', 'no-store')

  const databaseStatus = getDatabaseStatus()
  const connected = databaseStatus === 'connected' && await checkDatabaseConnection({ timeoutMs: 3000 })

  if (connected) {
    response.status(200).json({
      success: true,
      service: 'IntentFlow OS',
      status: 'ready',
      database: { status: 'connected' },
      timestamp: new Date().toISOString(),
    })
    return
  }

  response.status(503).json({
    success: false,
    service: 'IntentFlow OS',
    status: 'not_ready',
    database: { status: 'unavailable' },
    timestamp: new Date().toISOString(),
  })
})

app.use((request, _response, next) => {
  const error = new Error(`Route not found: ${request.method} ${request.originalUrl}`)
  error.status = 404
  next(error)
})

app.use((error, _request, response, _next) => {
  const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500
  response.status(status).json({
    success: false,
    error: status === 404 ? 'Endpoint not found' : 'Internal server error',
  })
})

export default app
