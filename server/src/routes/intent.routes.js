import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { intentInterpretSchema } from '../validators/intent.validators.js'
import { interpretIntentRequest, listIntentCapabilities } from '../controllers/intent.controller.js'

const router = Router()

const intentRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})

router.post('/interpret', authenticate, requirePermissions('intents:execute'), intentRateLimiter, validateRequest(intentInterpretSchema), interpretIntentRequest)
router.get('/capabilities', authenticate, requirePermissions('intents:execute'), listIntentCapabilities)

export default router
