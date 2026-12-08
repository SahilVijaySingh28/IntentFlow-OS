import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { z } from 'zod'
import { investigationSchema, investigationFilterSchemas, investigationLimit, snapshotReferenceSchema } from '../validators/investigation.validators.js'
import { runInvestigation, getInvestigationSnapshot } from '../services/investigation.service.js'

const router = Router()
router.use(authenticate, requirePermissions('analytics:read', 'orders:read'))

router.post('/investigate', validateRequest(investigationSchema), async (request, response) => {
  response.json({ success: true, data: await runInvestigation(request.body, request.auth) })
})
router.get('/results/:reference', validateRequest(z.strictObject({ reference: snapshotReferenceSchema }), 'params'), async (request, response) => {
  response.json({ success: true, data: await getInvestigationSnapshot(request.validatedParams.reference, request.auth) })
})

for (const [path, type] of [['product-performance', 'product_performance'], ['customer-segments', 'customer_segments'], ['period-comparison', 'business_period_comparison']]) {
  const { shape } = investigationFilterSchemas[type]
  const query = z.strictObject({ ...shape, limit: investigationLimit })
  router.get('/' + path, validateRequest(query, 'query'), async (request, response) => {
    const { limit, ...filters } = request.validatedQuery
    response.json({ success: true, data: await runInvestigation({ investigationType: type, limit, filters }, request.auth) })
  })
}

export default router
