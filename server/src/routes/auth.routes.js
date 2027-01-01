import { Router } from 'express'
import { register, login, me } from '../controllers/auth.controller.js'
import { validateRequest } from '../middleware/validate.js'
import { authenticate } from '../middleware/authenticate.js'
import rateLimit from 'express-rate-limit'
import { createAuthRateLimiter, loginRateLimiter, registerRateLimiter } from '../middleware/authRateLimiter.js'
import {
  registerSchema,
  loginSchema,
  profileSchema,
  passwordSchema,
  sessionParams,
  forgotSchema,
  resetSchema,
} from '../validators/auth.validators.js'
import { config } from '../config/env.js'
import {
  changePassword,
  endOtherSessions,
  endSession,
  listSessions,
  updateDisplayName,
} from '../services/session.service.js'
import { acceptInvitation } from '../validators/user.validators.js'
import { activateInvitation } from '../services/user.service.js'
import { sendRecovery, resetPassword } from '../services/recovery.service.js'
import AppError from '../utils/AppError.js'

const router = Router()
const passwordLimit = rateLimit({
  windowMs: config.authRateLimitWindowMs,
  limit: 5,
  keyGenerator: (request) => request.auth.userId,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: 'Too many password attempts. Try again later.',
  },
})

router.post('/register', registerRateLimiter, validateRequest(registerSchema), register)
router.post('/login', loginRateLimiter, validateRequest(loginSchema), login)
router.post(
  '/forgot-password',
  createAuthRateLimiter({ limit: 5 }),
  validateRequest(forgotSchema),
  (request, response) => {
    const mailer = request.app.locals.accountMailer
    if (!mailer.enabled)
      throw new AppError(503, 'EMAIL_DISABLED', 'Email recovery is unavailable. Contact your workspace admin.')
    // Respond before lookup and delivery so both response and timing are independent of account status.
    response
      .status(202)
      .json({ success: true, message: 'If the account is eligible, a reset link will arrive by email.' })
    void sendRecovery(request.body.email, mailer).catch(() =>
      console.warn('Password recovery email was not confirmed.'),
    )
  },
)
router.post(
  '/reset-password',
  createAuthRateLimiter({ limit: 10 }),
  validateRequest(resetSchema),
  async (request, response) => {
    await resetPassword(request.body, request.app.locals.accountMailer)
    response.json({ success: true })
  },
)
router.post(
  '/accept-invite',
  registerRateLimiter,
  validateRequest(acceptInvitation),
  async (request, response) => {
    await activateInvitation(request.body)
    response.json({ success: true })
  },
)
router.get('/me', authenticate, me)
router.patch('/me', authenticate, validateRequest(profileSchema), async (request, response, next) => {
  await updateDisplayName(request.auth, request.body.name)
  return me(request, response, next)
})
router.post(
  '/change-password',
  authenticate,
  passwordLimit,
  validateRequest(passwordSchema),
  async (request, response) => {
    await changePassword(request.auth, request.body, config)
    response.json({ success: true })
  },
)
router.get('/sessions', authenticate, async (request, response) => {
  response.json({ success: true, data: { sessions: await listSessions(request.auth) } })
})
router.delete('/sessions/others', authenticate, async (request, response) => {
  await endOtherSessions(request.auth)
  response.json({ success: true })
})
router.delete(
  '/sessions/:id',
  authenticate,
  validateRequest(sessionParams, 'params'),
  async (request, response) => {
    await endSession(request.auth, request.validatedParams.id)
    response.json({ success: true })
  },
)
router.post('/logout', authenticate, async (request, response) => {
  await endSession(request.auth, request.auth.sessionId)
  response.json({ success: true })
})

export default router
