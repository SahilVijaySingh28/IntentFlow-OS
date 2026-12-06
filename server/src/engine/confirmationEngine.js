import crypto from 'node:crypto'
import { getAction } from './actionRegistry.js'

export function canonicalConfirmationHash(workflowId, planVersion, approvingUserId, steps, preview = null) {
  const sensitive=steps.filter((step)=>step.requiresConfirmation).map((step)=>({stepId:step.stepId,actionId:step.actionId,parameters:step.parameters}))
  return crypto.createHash('sha256').update(JSON.stringify({workflowId,planVersion,approvingUserId,sensitive,preview:preview||[] })).digest('hex')
}

export function buildConfirmationPreview(plan, resolvedPreviews = {}) {
  return plan.filter((step)=>step.requiresConfirmation).map((step)=>{
    const action=getAction(step.actionId)
    const preview=resolvedPreviews[step.stepId] || null
    return { stepId:step.stepId, actionId:step.actionId, actionName:action?.name || step.actionId, parameters:step.parameters, preview }
  })
}
