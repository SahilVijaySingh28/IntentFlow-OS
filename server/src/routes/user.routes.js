import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { accountParams, changeAccess, createAccount, userQuery } from '../validators/user.validators.js'
import { listUsers, createUser, updateUserAccess } from '../services/user.service.js'
import { acceptInvitation } from '../validators/user.validators.js'
import { emailInvitation } from '../services/recovery.service.js'
import { createAuthRateLimiter } from '../middleware/authRateLimiter.js'

const router = Router()
router.use(authenticate, requirePermissions('users:manage'))

router.get('/', validateRequest(userQuery, 'query'), async (request, response) => {
  response.json({ success: true, data: await listUsers(request.validatedQuery) })
})
router.post('/', validateRequest(createAccount), async (request, response) => {
  const data = await createUser(request.auth, request.body)
  if (data.inviteToken) data.emailEnabled = request.app.locals.accountMailer.enabled
  response.status(201).json({ success: true, data })
})
router.post(
  '/:id/invite-email',
  createAuthRateLimiter({ limit: 15 }),
  validateRequest(accountParams, 'params'),
  validateRequest(acceptInvitation.pick({ token: true })),
  async (request, response) => {
    await emailInvitation(
      request.validatedParams.id,
      request.body.token,
      request.auth,
      request.app.locals.accountMailer,
    )
    response.json({ success: true })
  },
)
router.patch(
  '/:id',
  validateRequest(accountParams, 'params'),
  validateRequest(changeAccess),
  async (request, response) => {
    const data = await updateUserAccess(request.auth, request.validatedParams.id, request.body)
    if (data.inviteToken) data.emailEnabled = request.app.locals.accountMailer.enabled
    response.json({ success: true, data })
  },
)

export default router
