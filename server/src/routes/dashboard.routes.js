import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { analyticsQuerySchema } from '../validators/analytics.validators.js'
import { getDashboardOverview } from '../controllers/dashboard.controller.js'

const router = Router()

router.get('/overview', authenticate, requirePermissions('dashboard:read'), validateRequest(analyticsQuerySchema, 'query'), getDashboardOverview)

export default router
