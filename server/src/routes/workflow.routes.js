import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { workflowPlanSchema,workflowConfirmSchema,workflowExecuteSchema,workflowListQuerySchema,browserStepPath,browserClaimSchema,browserAcknowledgmentSchema } from '../validators/workflow.validators.js'
import { planWorkflow,confirmWorkflow,executeWorkflow,getWorkflow,listWorkflow,cancelWorkflow,claimBrowserStep,acknowledgeBrowserStep } from '../controllers/workflow.controller.js'

const router=Router()
router.post('/plan',authenticate,requirePermissions('intents:execute'),validateRequest(workflowPlanSchema),planWorkflow)
router.get('/',authenticate,validateRequest(workflowListQuerySchema,'query'),listWorkflow)
router.get('/:id',authenticate,getWorkflow)
router.post('/:id/confirm',authenticate,validateRequest(workflowConfirmSchema),confirmWorkflow)
router.post('/:id/execute',authenticate,validateRequest(workflowExecuteSchema),executeWorkflow)
router.post('/:id/cancel',authenticate,cancelWorkflow)
router.post('/:id/steps/:stepId/claim', authenticate, validateRequest(browserStepPath, 'params'), validateRequest(browserClaimSchema), claimBrowserStep)
router.post('/:id/steps/:stepId/acknowledge', authenticate, validateRequest(browserStepPath, 'params'), validateRequest(browserAcknowledgmentSchema), acknowledgeBrowserStep)
export default router
