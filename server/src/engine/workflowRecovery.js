import { getAction } from './actionRegistry.js'
import { planWorkflow } from './workflowPlanner.js'
import { validateWorkflowPlan } from './workflowValidator.js'
import AppError from '../utils/AppError.js'

function refreshBindings(value, previousId, nextId) {
  if (Array.isArray(value)) return value.map((entry) => refreshBindings(entry, previousId, nextId))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
    key, key === 'fromStep' && entry === previousId ? nextId : refreshBindings(entry, previousId, nextId),
  ]))
}

export function buildRecoveryPlan(workflow, auth, refreshConfirmation) {
  const steps = workflow.plan.map((step) => step.toObject())
  const failed = steps.find((step) => step.status === 'failed')
  for (const step of steps) {
    if (!['failed', 'skipped', 'awaiting_confirmation'].includes(step.status)) continue
    Object.assign(step, { status: 'pending', error: undefined, resultSummary: undefined, completedAt: undefined, nextRetryAt: undefined })
  }
  if (!refreshConfirmation) {
    if (failed) {
      const action = getAction(failed.actionId)
      if (action?.risk === 'reversible_ui') failed.browserClaim = undefined
      failed.maxAttempts = Math.max(failed.maxAttempts, failed.attempts + 1)
    }
    validateWorkflowPlan(steps)
    return { steps }
  }
  const mutationId = workflow.confirmation?.preview?.[0]?.stepId || failed?.stepId
  const mutation = steps.find((step) => step.stepId === mutationId && step.requiresConfirmation && step.status === 'pending')
  const sourceId = mutation?.parameters.expectedVersion?.fromStep
  const source = steps.find((step) => step.stepId === sourceId && step.status === 'completed')
  const goalType = { 'inventory.get': 'inspect_product', 'orders.get': 'inspect_order', 'customers.get': 'inspect_customer' }[source?.actionId]
  if (!goalType || steps.length >= 40) throw new AppError(409, 'RECOVERY_NOT_AVAILABLE', 'This workflow cannot refresh its review safely.')
  const goal = { type: goalType, parameters: source.parameters, outputPreference: 'summary' }
  const { plan } = planWorkflow({ goals: [goal] }, workflow.contextSnapshot, auth, workflow.referenceTime)
  if (plan.length !== 1 || plan[0].actionId !== source.actionId) throw new AppError(409, 'RECOVERY_NOT_AVAILABLE', 'The target lookup contract has changed.')
  const newStepId = `step-${Math.max(...steps.map((step) => Number(step.stepId.slice(5)))) + 1}`
  for (const step of steps) {
    if (step.status === 'completed') continue
    step.dependsOn = step.dependsOn.map((id) => id === sourceId ? newStepId : id)
    step.parameters = refreshBindings(step.parameters, sourceId, newStepId)
    if (step.condition) step.condition = refreshBindings(step.condition, sourceId, newStepId)
  }
  steps.splice(steps.indexOf(mutation), 0, { ...plan[0], stepId: newStepId, dependsOn: [sourceId, ...source.dependsOn] })
  validateWorkflowPlan(steps)
  return {
    steps,
    revision: {
      from: workflow.planVersion, to: workflow.planVersion + 1, reason: 'refresh_confirmation',
      invalidatedStepId: sourceId, newStepId, preservedCompleted: workflow.completedSteps,
      estimatedCost: steps.filter((step) => step.status !== 'completed').reduce((sum, step) => sum + step.estimatedCost, 0),
    },
  }
}
