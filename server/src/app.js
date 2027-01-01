import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import morgan from 'morgan'
import { config } from './config/env.js'
import { checkDatabaseConnection, getDatabaseStatus } from './config/database.js'
import authRoutes from './routes/auth.routes.js'
import userRoutes from './routes/user.routes.js'
import { createAccountMailer } from './services/accountMail.service.js'
import dashboardRoutes from './routes/dashboard.routes.js'
import orderRoutes from './routes/order.routes.js'
import productRoutes from './routes/product.routes.js'
import customerRoutes from './routes/customer.routes.js'
import analyticsRoutes from './routes/analytics.routes.js'
import reportRoutes from './routes/report.routes.js'
import intentRoutes from './routes/intent.routes.js'
import auditRoutes from './routes/audit.routes.js'
import workflowRoutes from './routes/workflow.routes.js'
import savedRequestRoutes from './routes/savedRequest.routes.js'
import { registerApplicationActions } from './actions/all.actions.js'
import AppError from './utils/AppError.js'

registerApplicationActions()

const app = express()
app.locals.accountMailer = createAccountMailer(config)
app.locals.geminiConfig=config
if (config.trustProxyHops) app.set('trust proxy', config.trustProxyHops)

app.use(helmet())
app.use(cors({
  origin: (origin, callback) => callback(null, origin === config.clientUrl),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
}))
app.use('/api', (_request, response, next) => {
  response.set('Cache-Control', 'no-store')
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))

if (config.nodeEnv !== 'test') {
  morgan.token('route-template', (request) => request.route ? `${request.baseUrl}${request.route.path}` : '-')
  const safeFormat = ':method :route-template :status :response-time ms'
  const privateRequest = (request) => /^\/api\/(?:customers|users|auth)(?:\/|\?|$)/i.test(request.originalUrl)
  app.use(morgan(safeFormat, { skip: (request) => config.nodeEnv !== 'production' && !privateRequest(request) }))
  if (config.nodeEnv !== 'production') {
    app.use(morgan('dev', { skip: privateRequest }))
  }
}

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  skip: (request) => request.path === '/api/health' || request.path === '/api/ready',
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

app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/dashboard', dashboardRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/products', productRoutes)
app.use('/api/customers', customerRoutes)
app.use('/api/analytics', analyticsRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/intents', intentRoutes)
app.use('/api/workflows', workflowRoutes)
app.use('/api/saved-requests', savedRequestRoutes)
app.use('/api/audit', auditRoutes)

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
  if (error?.status === 404) {
    response.status(404).json({ success: false, error: 'Endpoint not found' })
    return
  }

  if (error?.code === 11000) {
    response.status(409).json({ success: false, code: 'EMAIL_ALREADY_EXISTS', message: 'An account with this email already exists.' })
    return
  }

  if (error?.name === 'ValidationError') {
    response.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'The request contains invalid fields.' })
    return
  }

  if (error instanceof AppError) {
    response.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    })
    return
  }

  response.status(500).json({ success: false, code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected server error occurred.' })
})

export default app
