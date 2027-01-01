import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { intentInterpretSchema } from '../validators/intent.validators.js'
import { listRequests, saveRequest, removeRequest } from '../services/savedRequest.service.js'

const router = Router()
const objectiveOnly = intentInterpretSchema.pick({ objective: true }).strict()
const requestId = z.strictObject({ id: z.string().regex(/^[a-f\d]{24}$/i) })

router.use(
  (_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  },
  authenticate,
  requirePermissions('intents:execute'),
)

router.get('/', async (request, response) => {
  const data = await listRequests(request.auth.userId)
  response.json({ success: true, data })
})

router.post('/', validateRequest(objectiveOnly), async (request, response) => {
  const data = await saveRequest(request.auth.userId, request.body.objective)
  response.json({ success: true, data })
})

router.delete('/:id', validateRequest(requestId, 'params'), async (request, response) => {
  const data = await removeRequest(request.auth.userId, request.validatedParams.id)
  response.json({ success: true, data })
})

export default router
