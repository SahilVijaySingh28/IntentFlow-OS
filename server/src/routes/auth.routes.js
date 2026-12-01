import { Router } from 'express'
import { register, login, me } from '../controllers/auth.controller.js'
import { validateRequest } from '../middleware/validate.js'
import { authenticate } from '../middleware/authenticate.js'
import { loginRateLimiter, registerRateLimiter } from '../middleware/authRateLimiter.js'
import { registerSchema, loginSchema } from '../validators/auth.validators.js'

const router = Router()

router.post('/register', registerRateLimiter, validateRequest(registerSchema), register)
router.post('/login', loginRateLimiter, validateRequest(loginSchema), login)
router.get('/me', authenticate, me)

export default router
