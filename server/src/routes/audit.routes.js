import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validate.js'
import { auditQuerySchema } from '../validators/audit.validators.js'
import { getAuditHistory } from '../controllers/audit.controller.js'

const router = Router()
router.get('/', authenticate, validateRequest(auditQuerySchema, 'query'), getAuditHistory)
export default router
