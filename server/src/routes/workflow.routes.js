import { Router } from 'express'
import { authenticate } from '../middleware/authenticate.js'
import { requirePermissions } from '../middleware/authorize.js'
import { validateRequest } from '../middleware/validate.js'
import { workflowPlanSchema,workflowConfirmSchema,workflowExecuteSchema,workflowListQuerySchema,browserStepPath,browserClaimSchema,browserAcknowledgmentSchema, workflowStartSchema, workflowClarifySchema, workflowResumeSchema } from '../validators/workflow.validators.js'
import { planWorkflow,confirmWorkflow,executeWorkflow,getWorkflow,listWorkflow,cancelWorkflow,claimBrowserStep,acknowledgeBrowserStep, startWorkflow, clarifyWorkflow, resumeWorkflow, reconcileWorkflow } from '../controllers/workflow.controller.js'
import { streamWorkflowProgress } from '../services/workflowProgress.service.js'

const router=Router()
router.post('/plan',authenticate,requirePermissions('intents:execute'),validateRequest(workflowPlanSchema),planWorkflow)
router.post('/start', authenticate, requirePermissions('intents:execute'), validateRequest(workflowStartSchema), startWorkflow)
router.post('/:id/clarify', authenticate, validateRequest(workflowClarifySchema), clarifyWorkflow)
router.post('/:id/resume', authenticate, validateRequest(workflowResumeSchema), resumeWorkflow)
router.get('/:id/reconciliation', authenticate, reconcileWorkflow)
router.get('/:id/events', authenticate, streamWorkflowProgress)
router.get('/',authenticate,validateRequest(workflowListQuerySchema,'query'),listWorkflow)
router.get('/:id',authenticate,getWorkflow)
router.post('/:id/confirm',authenticate,validateRequest(workflowConfirmSchema),confirmWorkflow)
router.post('/:id/execute',authenticate,validateRequest(workflowExecuteSchema),executeWorkflow)
router.post('/:id/cancel',authenticate,cancelWorkflow)
router.post('/:id/steps/:stepId/claim', authenticate, validateRequest(browserStepPath, 'params'), validateRequest(browserClaimSchema), claimBrowserStep)
router.post('/:id/steps/:stepId/acknowledge', authenticate, validateRequest(browserStepPath, 'params'), validateRequest(browserAcknowledgmentSchema), acknowledgeBrowserStep)
export default router
