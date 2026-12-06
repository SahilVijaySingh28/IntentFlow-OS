import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { workflowPlanSchema,workflowConfirmSchema,workflowListQuerySchema } from '../validators/workflow.validators.js'
import { planWorkflow,confirmWorkflow,executeWorkflow,getWorkflow,listWorkflow,cancelWorkflow } from '../controllers/workflow.controller.js'

const router=Router()
router.post('/plan',authenticate,requirePermissions('intents:execute'),validateRequest(workflowPlanSchema),planWorkflow)
router.get('/',authenticate,validateRequest(workflowListQuerySchema,'query'),listWorkflow)
router.get('/:id',authenticate,getWorkflow)
router.post('/:id/confirm',authenticate,validateRequest(workflowConfirmSchema),confirmWorkflow)
router.post('/:id/execute',authenticate,executeWorkflow)
router.post('/:id/cancel',authenticate,cancelWorkflow)
export default router
